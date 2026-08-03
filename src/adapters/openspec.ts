/**
 * Adapter for the OpenSpec convention.
 *
 * Reads `openspec/changes/<name>/` (active) and
 * `openspec/changes/archive/<iso-date>-<name>/` (archived), plus
 * the long-lived `openspec/specs/<capability>/spec.md` set.
 *
 * Each `### Requirement: <name>` block becomes an
 * `openspec-requirement-set` artifact; each `#### Scenario: <name>`
 * inside becomes an `openspec-scenario` artifact with `parent-of`
 * edge. Each change folder emits an `openspec-change` artifact
 * with `proposal.md`, `tasks.md`, and `design.md` represented
 * as additional artifacts/relations.
 *
 * Tasks progress is `(checked / total) * 100` rounded.
 * Archived changes supersede live changes by date+name matching.
 */
import { readdir, readFile, stat } from 'node:fs/promises';
import { join } from 'node:path';
import { load } from 'js-yaml';
import {
  error as diagError,
  warning as diagWarning,
  parseCanonical,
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
import { extractFrontmatter } from '../util/fm.js';

const REQUIREMENT_RE = /^###\s+Requirement:\s*(.+?)\s*$/gm;
const SCENARIO_RE = /^####\s+Scenario:\s*(.+?)\s*$/gm;
const TASK_BOX_RE = /^\s*-\s*\[([ xX])\]\s+\S+/gm;
const PROPOSAL_TITLE_RE = /^#\s+Proposal:\s*(.+?)\s*$/m;
const ARCHIVE_PREFIX_RE = /^(\d{4}-\d{2}-\d{2})-(.+)$/;

/** Walk Requirement / Scenario blocks and yield structured records. */
export function parseOpenSpecRequirement(body: string): Array<{
  name: string;
  body: string;
  scenarios: Array<{ name: string; body: string }>;
}> {
  const reqs: Array<{
    name: string;
    body: string;
    scenarios: Array<{ name: string; body: string }>;
  }> = [];
  const lines = body.split('\n');
  let currentReq: {
    name: string;
    body: string;
    scenarios: Array<{ name: string; body: string }>;
  } | null = null;
  let currentScenario: { name: string; body: string } | null = null;
  let mode: 'none' | 'req' | 'scenario' = 'none';
  for (const line of lines) {
    const reqMatch = REQUIREMENT_RE.exec(line);
    const scenarioMatch = SCENARIO_RE.exec(line);
    if (reqMatch) {
      // Flush pending scenario into the outgoing requirement.
      if (currentReq && currentScenario) {
        currentReq.scenarios.push(currentScenario);
      }
      if (currentReq) reqs.push(currentReq);
      currentScenario = null;
      const name = reqMatch[1] ? reqMatch[1].trim() : '';
      currentReq = { name, body: '', scenarios: [] };
      mode = 'req';
      continue;
    }
    if (scenarioMatch) {
      // Flush pending scenario into the current requirement.
      if (currentReq && currentScenario) {
        currentReq.scenarios.push(currentScenario);
      }
      const name = scenarioMatch[1] ? scenarioMatch[1].trim() : '';
      currentScenario = { name, body: '' };
      mode = 'scenario';
      continue;
    }
    if (mode === 'scenario' && currentScenario) {
      currentScenario.body += `${line}\n`;
    } else if (mode === 'req' && currentReq) {
      currentReq.body += `${line}\n`;
    }
  }
  if (currentReq) {
    if (currentScenario) currentReq.scenarios.push(currentScenario);
    reqs.push(currentReq);
  }
  return reqs;
}

export function parseOpenSpecScenario(body: string): Array<{
  name: string;
  body: string;
}> {
  const out: Array<{ name: string; body: string }> = [];
  const lines = body.split('\n');
  let current: { name: string; body: string } | null = null;
  for (const line of lines) {
    const m = /^####\s+Scenario:\s*(.+?)\s*$/.exec(line);
    if (m) {
      if (current) out.push(current);
      current = { name: m[1] ? m[1].trim() : '', body: '' };
      continue;
    }
    if (current) current.body += `${line}\n`;
  }
  if (current) out.push(current);
  return out;
}

export function computeChangeProgress(tasksMarkdown: string): number {
  let done = 0;
  let total = 0;
  for (const m of tasksMarkdown.matchAll(TASK_BOX_RE)) {
    total += 1;
    if (m[1] && m[1].toLowerCase() === 'x') done += 1;
  }
  if (total === 0) return 0;
  return Math.round((done / total) * 100);
}

async function pathExists(p: string): Promise<boolean> {
  try {
    await stat(p);
    return true;
  } catch {
    return false;
  }
}

async function readOrNull(p: string): Promise<string | null> {
  try {
    return await readFile(p, 'utf-8');
  } catch {
    return null;
  }
}

/** Detect rule: changes/ or specs/ directory exists. */
async function hasOpenSpecLayout(root: string): Promise<boolean> {
  if (await pathExists(join(root, 'openspec/changes'))) return true;
  if (await pathExists(join(root, 'openspec/specs'))) {
    let entries: import('node:fs').Dirent[] = [];
    try {
      entries = await readdir(join(root, 'openspec/specs'), { withFileTypes: true });
    } catch {
      return false;
    }
    return entries.some((e) => e.isDirectory());
  }
  return false;
}

class OpenSpecAdapter implements ConventionAdapter {
  readonly id = 'openspec';
  readonly displayName = 'OpenSpec';

  async detect(root: string, _ctx: DetectContext): Promise<boolean> {
    return hasOpenSpecLayout(root);
  }

  async load(root: string, opts: AdapterLoadOptions): Promise<LoadResult> {
    const signal = opts.signal;
    const diagnostics: Diagnostic[] = [];
    const artifacts: CanonicalArtifact[] = [];
    const relations: Relation[] = [];
    const timedOut = (): Diagnostic => ({
      severity: 'warning',
      code: `${this.id}/timeout`,
      message: `Adapter '${this.id}' timed out while indexing ${root}`,
      adapterId: this.id,
    });
    let contextPresent = false;
    if (signal?.aborted) {
      return { artifacts, relations, diagnostics: [timedOut()] };
    }
    // config.yaml: optional context.
    const cfgRaw = await readOrNull(join(root, 'openspec/config.yaml'));
    if (cfgRaw !== null) {
      try {
        const parsed = load(cfgRaw);
        if (parsed && typeof parsed === 'object') {
          const obj = parsed as { context?: unknown };
          contextPresent = typeof obj.context === 'string';
        }
      } catch {
        diagnostics.push(
          diagWarning(this.id, `${this.id}/invalid-config`, 'openspec/config.yaml is not valid YAML'),
        );
      }
    }

    // Track change ids so archived<->live supersedes edges can be built.
    const liveChangeIds = new Set<string>();

    // Active changes: openspec/changes/<name>/
    const changesDir = join(root, 'openspec/changes');
    if (await pathExists(changesDir)) {
      let dirs: import('node:fs').Dirent[] = [];
      try {
        dirs = await readdir(changesDir, { withFileTypes: true });
      } catch {
        diagnostics.push(diagWarning(this.id, `${this.id}/read-error`, `Failed to read ${changesDir}`));
      }
      for (const d of dirs) {
        if (signal?.aborted) {
          diagnostics.push(timedOut());
          break;
        }
        if (!d.isDirectory()) continue;
        // `archive/` is the special container for archived changes; it
        // is processed below, never as a top-level change.
        if (d.name === 'archive') continue;
        const changeId = `openspec/${d.name}`;
        liveChangeIds.add(changeId);
        const result = await this.loadChangeFolder(join(changesDir, d.name), d.name, 'active', contextPresent);
        for (const a of result.artifacts) artifacts.push(a);
        for (const r of result.relations) relations.push(r);
        for (const d2 of result.diagnostics) diagnostics.push(d2);
      }
    }

    // Archived changes: openspec/changes/archive/<iso-date>-<name>/
    const archiveDir = join(changesDir, 'archive');
    if (await pathExists(archiveDir)) {
      let dirs: import('node:fs').Dirent[] = [];
      try {
        dirs = await readdir(archiveDir, { withFileTypes: true });
      } catch {
        /* ignore */
      }
      for (const d of dirs) {
        if (signal?.aborted) {
          diagnostics.push(timedOut());
          break;
        }
        if (!d.isDirectory()) continue;
        const m = ARCHIVE_PREFIX_RE.exec(d.name);
        const originalName = m?.[2] ? m[2] : d.name;
        // Use the literal archive folder name as the change identifier to
        // avoid collisions with the live `openspec/<originalName>` id.
        const result = await this.loadChangeFolder(
          join(archiveDir, d.name),
          d.name,
          'archived',
          contextPresent,
        );
        for (const a of result.artifacts) artifacts.push(a);
        for (const r of result.relations) relations.push(r);
        for (const d2 of result.diagnostics) diagnostics.push(d2);
        // Build supersedes edge to the live counterpart when present.
        const liveId = `openspec/${originalName}`;
        if (liveChangeIds.has(liveId)) {
          relations.push({
            from: `openspec/${d.name}`,
            to: liveId,
            kind: 'supersedes',
          });
        }
      }
    }

    // Long-lived specs: openspec/specs/<capability>/spec.md
    const specsDir = join(root, 'openspec/specs');
    if (await pathExists(specsDir)) {
      let dirs: import('node:fs').Dirent[] = [];
      try {
        dirs = await readdir(specsDir, { withFileTypes: true });
      } catch {
        diagnostics.push(diagWarning(this.id, `${this.id}/read-error`, `Failed to read ${specsDir}`));
      }
      for (const d of dirs) {
        if (signal?.aborted) {
          diagnostics.push(timedOut());
          break;
        }
        if (!d.isDirectory()) continue;
        const specPath = join(specsDir, d.name, 'spec.md');
        const raw = await readOrNull(specPath);
        if (raw === null) continue;
        const fm = extractFrontmatter(raw);
        const h1 = /^#\s+(.+?)\s*$/m.exec(fm.body);
        const title = h1?.[1]?.trim() ?? d.name;
        const reqs = parseOpenSpecRequirement(fm.body);
        for (const req of reqs) {
          // Long-lived requirement ids are namespaced as
          // openspec/specs/<capability>/<requirement> so they don't collide
          // with in-change requirement ids (which begin with the change name).
          const reqId = `openspec/specs/${d.name}/${req.name}`;
          const reqBody = `### Requirement: ${req.name}\n${req.body}`;
          try {
            const a = parseCanonical({
              id: reqId,
              kind: 'openspec-requirement-set',
              conventionId: this.id,
              title: `${title} — ${req.name}`,
              status: 'approved',
              derivedCategory: 'spec',
              path: specPath,
              data: { ...fm.data, contextPresent },
              body: reqBody,
            });
            artifacts.push(a);
            for (const s of req.scenarios) {
              const sId = `${reqId}/${s.name}`;
              const sb = `#### Scenario: ${s.name}\n${s.body}`;
              const sc = parseCanonical({
                id: sId,
                kind: 'openspec-scenario',
                conventionId: this.id,
                title: s.name,
                status: 'approved',
                derivedCategory: 'spec',
                path: specPath,
                data: { contextPresent, requirementId: reqId },
                body: sb,
              });
              artifacts.push(sc);
              relations.push({ from: reqId, to: sId, kind: 'parent-of' });
            }
          } catch (e) {
            diagnostics.push(
              diagError(this.id, `${this.id}/canonical-error`, `Requirement ${reqId}: ${(e as Error).message}`),
            );
          }
        }
      }
    }

    return { artifacts, relations, diagnostics };
  }

  private async loadChangeFolder(
    folderPath: string,
    changeName: string,
    status: 'active' | 'archived',
    contextPresent: boolean,
  ): Promise<{ artifacts: CanonicalArtifact[]; relations: Relation[]; diagnostics: Diagnostic[] }> {
    const artifacts: CanonicalArtifact[] = [];
    const relations: Relation[] = [];
    const diagnostics: Diagnostic[] = [];
    const changeId = `openspec/${changeName}`;

    const proposalRaw = await readOrNull(join(folderPath, 'proposal.md'));
    const designRaw = await readOrNull(join(folderPath, 'design.md'));
    const tasksRaw = await readOrNull(join(folderPath, 'tasks.md'));

    // Title from proposal.md `## Why` heading, or fallback to folder name.
    let title = changeName;
    if (proposalRaw !== null) {
      const m = PROPOSAL_TITLE_RE.exec(proposalRaw);
      if (m?.[1]) title = m[1].trim();
    }

    // progress: derive from tasks.md
    let progress = 0;
    if (tasksRaw !== null) {
      const fm = extractFrontmatter(tasksRaw);
      progress = computeChangeProgress(fm.body);
    }

    let changeArtifact: CanonicalArtifact | null = null;
    try {
      changeArtifact = parseCanonical({
        id: changeId,
        kind: 'openspec-change',
        conventionId: this.id,
        title,
        status,
        derivedCategory: 'milestone',
        path: folderPath,
        data: {
          proposal: proposalRaw !== null,
          design: designRaw !== null,
          tasks: tasksRaw !== null,
          progress,
          contextPresent,
        },
        body: '',
        implProgress: progress,
      });
      artifacts.push(changeArtifact);
    } catch (e) {
      diagnostics.push(
        diagError(this.id, `${this.id}/canonical-error`, `Change ${changeId}: ${(e as Error).message}`),
      );
      return { artifacts, relations, diagnostics };
    }

    // proposal/design/tasks as groups members via `groups` edge from the change.
    if (proposalRaw !== null) {
      const m = PROPOSAL_TITLE_RE.exec(proposalRaw);
      const proposalTitle = m?.[1]?.trim() ?? `${changeName} proposal`;
      try {
        const a = parseCanonical({
          id: `${changeId}/proposal`,
          kind: 'openspec-capability',
          conventionId: this.id,
          title: proposalTitle,
          status: status,
          derivedCategory: 'spec',
          path: join(folderPath, 'proposal.md'),
          data: { contextPresent },
          body: proposalRaw,
        });
        artifacts.push(a);
        relations.push({ from: changeId, to: a.id, kind: 'groups' });
      } catch (e) {
        diagnostics.push(
          diagError(this.id, `${this.id}/canonical-error`, `Proposal ${changeId}/proposal: ${(e as Error).message}`),
        );
      }
    }
    if (designRaw !== null) {
      const h1 = /^#\s+(.+?)\s*$/m.exec(designRaw);
      const designTitle = h1?.[1]?.trim() ?? `${changeName} design`;
      try {
        const a = parseCanonical({
          id: `${changeId}/design`,
          kind: 'openspec-capability',
          conventionId: this.id,
          title: designTitle,
          status,
          derivedCategory: 'other',
          path: join(folderPath, 'design.md'),
          data: { contextPresent },
          body: designRaw,
        });
        artifacts.push(a);
        relations.push({ from: changeId, to: a.id, kind: 'groups' });
      } catch (e) {
        diagnostics.push(
          diagError(this.id, `${this.id}/canonical-error`, `Design ${changeId}/design: ${(e as Error).message}`),
        );
      }
    }
    if (tasksRaw !== null) {
      const fm = extractFrontmatter(tasksRaw);
      try {
        const a = parseCanonical({
          id: `${changeId}/tasks`,
          kind: 'openspec-capability',
          conventionId: this.id,
          title: `${changeName} tasks`,
          status,
          derivedCategory: 'task',
          path: join(folderPath, 'tasks.md'),
          data: { ...fm.data, contextPresent },
          body: fm.body,
          implProgress: progress,
        });
        artifacts.push(a);
        relations.push({ from: changeId, to: a.id, kind: 'groups' });
      } catch (e) {
        diagnostics.push(
          diagError(this.id, `${this.id}/canonical-error`, `Tasks ${changeId}/tasks: ${(e as Error).message}`),
        );
      }
    }

    // specs/<capability>/spec.md inside the change folder: emit requirements + scenarios.
    const specsFolder = join(folderPath, 'specs');
    if (await pathExists(specsFolder)) {
      let dirs: import('node:fs').Dirent[] = [];
      try {
        dirs = await readdir(specsFolder, { withFileTypes: true });
      } catch {
        diagnostics.push(diagWarning(this.id, `${this.id}/read-error`, `Failed to read ${specsFolder}`));
      }
      for (const d of dirs) {
        if (!d.isDirectory()) continue;
        const specPath = join(specsFolder, d.name, 'spec.md');
        const raw = await readOrNull(specPath);
        if (raw === null) continue;
        const fm = extractFrontmatter(raw);
        const reqs = parseOpenSpecRequirement(fm.body);
        for (const req of reqs) {
          const reqId = `${changeId}/specs/${d.name}/${req.name}`;
          try {
            const a = parseCanonical({
              id: reqId,
              kind: 'openspec-requirement-set',
              conventionId: this.id,
              title: `${changeName} / ${req.name}`,
              status,
              derivedCategory: 'spec',
              path: specPath,
              data: { contextPresent, changeId, capability: d.name },
              body: `### Requirement: ${req.name}\n${req.body}`,
            });
            artifacts.push(a);
            relations.push({ from: changeId, to: reqId, kind: 'groups' });
            for (const s of req.scenarios) {
              const sId = `${reqId}/${s.name}`;
              const sb = `#### Scenario: ${s.name}\n${s.body}`;
              const sc = parseCanonical({
                id: sId,
                kind: 'openspec-scenario',
                conventionId: this.id,
                title: s.name,
                status,
                derivedCategory: 'spec',
                path: specPath,
                data: { contextPresent, requirementId: reqId },
                body: sb,
              });
              artifacts.push(sc);
              relations.push({ from: reqId, to: sId, kind: 'parent-of' });
            }
          } catch (e) {
            diagnostics.push(
              diagError(this.id, `${this.id}/canonical-error`, `Requirement ${reqId}: ${(e as Error).message}`),
            );
          }
        }
      }
    }
    if (status === 'archived') {
      artifacts.push(
        parseCanonical({
          id: `${changeId}/__archive_marker__`,
          kind: 'openspec-capability',
          conventionId: this.id,
          title: `${changeName} (archived)`,
          status: 'archived',
          derivedCategory: 'other',
          path: folderPath,
          data: { contextPresent, archived: true },
          body: '',
        }),
      );
    }

    return { artifacts, relations, diagnostics };
  }
}

export const openSpecAdapter: ConventionAdapter = new OpenSpecAdapter();
ensureRegistered(openSpecAdapter);

// Re-exports for testing.
export { hasOpenSpecLayout };
