/**
 * Adapter that wraps the v0.1.0 Speck-native parsing pipeline
 * (`parseAll`, `aggregate`, frontmatter zod schema) and translates
 * the result into canonical artifacts and relations.
 *
 * The native schema, the parser, and the aggregator stay in place.
 * This adapter is a thin translation layer; it adds no new parsing
 * rules. Speck-native errors are mapped to the new `Diagnostic`
 * shape with stable codes derived from the v0.1.0 wording.
 */
import { access, readFile, readdir } from 'node:fs/promises';
import { basename, join } from 'node:path';
import { extractFrontmatter } from '../util/fm.js';
import {
  frontmatterSchema,
  type ParsedDoc,
  type Frontmatter,
  type DocType,
} from '../types.js';
import { aggregate, calculateMilestoneProgress, type MilestoneGroup } from '../aggregator.js';
import {
  parseCanonical,
  error as diagError,
  info as diagInfo,
  type CanonicalArtifact,
  type Relation,
  type Diagnostic,
} from '../canonical/index.js';
import {
  ensureRegistered,
  type ConventionAdapter,
  type LoadResult,
  type AdapterLoadOptions,
  type DetectContext,
} from './contract.js';

/** Detect rule mirrors the v0.1.0 CLI: `pnpm-workspace.yaml` plus at least one tracked dir. */
const TRACKED_DIRS = ['specs', 'adr', 'milestones', 'tasks'] as const;

async function pathExists(p: string): Promise<boolean> {
  try {
    await access(p);
    return true;
  } catch {
    return false;
  }
}

async function tryReadFile(path: string): Promise<string | null> {
  try {
    return await readFile(path, 'utf-8');
  } catch {
    return null;
  }
}

/**
 * Parse one file with our js-yaml-based frontmatter extractor,
 * then validate with the v0.1.0 zod schema. The result is a
 * discriminated union; per-file errors never throw.
 * The two branches are discriminated by the `severity` field, which
 * is mandatory on Diagnostic and absent on ParsedDoc.
 */
type ParseResult =
  | { ok: true; doc: ParsedDoc }
  | { ok: false; diagnostic: Diagnostic };

async function parseOne(filepath: string): Promise<ParseResult> {
  const raw = await tryReadFile(filepath);
  if (raw === null) {
    return {
      ok: false,
      diagnostic: diagError(
        'speck-native',
        'speck-native/read-error',
        `Failed to read ${filepath}`,
      ),
    };
  }
  // Strict v0.1.0 check: must start with the standard YAML fence.
  if (!raw.startsWith('---\n') && !raw.startsWith('---\r\n')) {
    return {
      ok: false,
      diagnostic: diagError(
        'speck-native',
        'speck-native/invalid-frontmatter',
        `Expected standard YAML frontmatter in ${filepath}`,
      ),
    };
  }
  const fm = extractFrontmatter(raw);
  if (Object.keys(fm.data).length === 0 && !fm.body.trimStart().startsWith('#')) {
    // Fence was present but contained empty / unparseable YAML —
    // preserve v0.1.0 behaviour by surfacing invalid-status.
    // (extractFrontmatter swallows YAML parse errors and returns {}; this
    // branch catches the case where the user had a fence but no fields.)
    return {
      ok: false,
      diagnostic: diagError(
        'speck-native',
        'speck-native/invalid-status',
        `Invalid frontmatter in ${filepath}: no fields parsed`,
      ),
    };
  }
  const result = frontmatterSchema.safeParse(fm.data);
  if (!result.success) {
    return {
      ok: false,
      diagnostic: diagError(
        'speck-native',
        'speck-native/invalid-status',
        `Invalid frontmatter in ${filepath}: ${result.error.issues[0]?.message ?? 'unknown error'}`,
      ),
    };
  }
  const doc: ParsedDoc = {
    filepath,
    frontmatter: result.data,
    body: fm.body,
  };
  return { ok: true, doc };
}

function filenameMatches(doc: ParsedDoc): boolean {
  const stem = basename(doc.filepath, '.md');
  const { id, type } = doc.frontmatter;
  if (type === 'spec') return stem.startsWith(`${id.slice('spec-'.length)}-`);
  if (type === 'adr') return stem.startsWith(`${id.slice('adr-'.length)}-`);
  if (type === 'milestone') return stem.startsWith(`${id}-`);
  return stem === id.slice('task-'.length);
}

const docTypeToKind: Record<DocType, CanonicalArtifact['kind']> = {
  spec: 'spec',
  adr: 'adr',
  milestone: 'milestone',
  task: 'task',
};

/** Translate a ParsedDoc into a CanonicalArtifact; throws CanonicalSchemaError on shape mismatch. */
function toArtifact(doc: ParsedDoc): CanonicalArtifact {
  const fm = doc.frontmatter;
  const kind = docTypeToKind[fm.type];
  const candidate: CanonicalArtifact = {
    id: fm.id,
    kind,
    conventionId: 'speck-native',
    title: fm.title,
    status: fm.status,
    derivedCategory: kind === 'spec' || kind === 'adr' || kind === 'milestone' || kind === 'task' ? kind : 'other',
    path: doc.filepath,
    data: fm as unknown as Record<string, unknown>,
    body: doc.body,
    ...(typeof fm.impl_progress === 'number' ? { implProgress: fm.impl_progress } : {}),
  };
  return parseCanonical(candidate);
}

class SpeckNativeAdapter implements ConventionAdapter {
  readonly id = 'speck-native';
  readonly displayName = 'Speck (native v0.1.0)';

  async detect(root: string, _ctx: DetectContext): Promise<boolean> {
    if (!(await pathExists(join(root, 'pnpm-workspace.yaml')))) return false;
    for (const d of TRACKED_DIRS) {
      if (await pathExists(join(root, d))) return true;
    }
    return false;
  }

  async load(root: string, opts: AdapterLoadOptions): Promise<LoadResult> {
    const signal = opts.signal;
    const rootDir = root;
    const docs: ParsedDoc[] = [];
    const fileDiagnostics: Diagnostic[] = [];
    const timedOut = (): Diagnostic => ({
      severity: 'warning',
      code: `${this.id}/timeout`,
      message: `Adapter '${this.id}' timed out while indexing ${rootDir}`,
      adapterId: this.id,
    });

    for (const dir of TRACKED_DIRS) {
      if (signal?.aborted) {
        return { artifacts: [], relations: [], diagnostics: [timedOut()] };
      }
      let entries: import('node:fs').Dirent[] = [];
      try {
        entries = await readdir(join(rootDir, dir), { withFileTypes: true });
      } catch {
        continue;
      }
      for (const f of entries) {
        if (signal?.aborted) {
          return { artifacts: [], relations: [], diagnostics: [timedOut()] };
        }
        if (!f.isFile() || !f.name.endsWith('.md') || f.name.startsWith('_')) continue;
        const fullPath = join(rootDir, dir, f.name);
        const result = await parseOne(fullPath);
        if (result.ok) {
          docs.push(result.doc);
        } else {
          fileDiagnostics.push(result.diagnostic);
        }
      }
    }

    // Cross-file checks mirroring v0.1.0 AggregateError semantics.
    const byId = new Map<string, ParsedDoc>();
    const crossDiagnostics: Diagnostic[] = [];
    for (const doc of docs) {
      const { id } = doc.frontmatter;
      if (byId.has(id)) {
        crossDiagnostics.push(
          diagError(
            'speck-native',
            'speck-native/duplicate-id',
            `Duplicate document id '${id}' (first seen: ${byId.get(id)?.filepath ?? 'unknown'})`,
          ),
        );
      } else {
        byId.set(id, doc);
      }
      if (!filenameMatches(doc)) {
        crossDiagnostics.push(
          diagError(
            'speck-native',
            'speck-native/filename-mismatch',
            `Filename does not match id '${id}': ${doc.filepath}`,
          ),
        );
      }
    }
    for (const doc of docs) {
      const fm = doc.frontmatter;
      if ((fm.type === 'spec' || fm.type === 'task') && byId.get(fm.milestone)?.frontmatter.type !== 'milestone') {
        crossDiagnostics.push(
          diagError(
            'speck-native',
            'speck-native/unknown-milestone',
            `Unknown milestone '${fm.milestone}' in ${doc.filepath}`,
          ),
        );
      }
      for (const relatedId of fm.related) {
        if (!byId.has(relatedId)) {
          crossDiagnostics.push(
            diagError(
              'speck-native',
              'speck-native/unknown-related',
              `Unknown related id '${relatedId}' in ${doc.filepath}`,
            ),
          );
        }
      }
    }

    // Translate to canonical. Re-validate via parseCanonical to surface shape issues.
    const artifacts: CanonicalArtifact[] = [];
    for (const doc of docs) {
      try {
        artifacts.push(toArtifact(doc));
      } catch (e) {
        const err = e instanceof Error ? e : new Error(String(e));
        crossDiagnostics.push(
          diagError(
            'speck-native',
            'speck-native/translate-error',
            `Failed to translate ${doc.filepath} to canonical artifact: ${err.message}`,
          ),
        );
      }
    }

    // Compute relations from aggregation.
    const relations: Relation[] = [];
    try {
      const agg = aggregate(docs);
      for (const [, group] of Object.entries(agg.milestones)) {
        const milestoneId = group.milestone.frontmatter.id;
        for (const spec of group.specs) {
          relations.push({ from: milestoneId, to: spec.frontmatter.id, kind: 'parent-of' });
        }
        for (const task of group.tasks) {
          relations.push({ from: milestoneId, to: task.frontmatter.id, kind: 'parent-of' });
        }
      }
      for (const doc of docs) {
        for (const relatedId of doc.frontmatter.related) {
          if (byId.has(relatedId)) {
            relations.push({
              from: doc.frontmatter.id,
              to: relatedId,
              kind: 'related',
            });
          }
        }
      }
      // Orphans: still emit `related`-to-nothing skipped; cross-diag covers them in v0.1.0
    } catch (e) {
      crossDiagnostics.push(
        diagError(
          'speck-native',
          'speck-native/aggregate-error',
          `Aggregation failed: ${e instanceof Error ? e.message : String(e)}`,
        ),
      );
    }

    // Informational: include the milestone progress for each milestone as `data.progress`
    // so the renderer can show M1 80% etc. without recomputing.
    for (const a of artifacts) {
      if (a.kind === 'milestone') {
        try {
          const group = aggregate(docs).milestones[a.id] as MilestoneGroup | undefined;
          if (group) {
            const data = a.data as { progress?: number };
            data.progress = calculateMilestoneProgress(group);
          }
        } catch {
          /* ignored */
        }
      }
    }

    const info: Diagnostic[] = docs.length === 0
      ? [diagInfo('speck-native', 'speck-native/empty', `No speck-native documents found under ${rootDir}`)]
      : [];

    return {
      artifacts,
      relations,
      diagnostics: [...fileDiagnostics, ...crossDiagnostics, ...info],
    };
  }
}

export const speckNativeAdapter: ConventionAdapter = new SpeckNativeAdapter();
ensureRegistered(speckNativeAdapter);
