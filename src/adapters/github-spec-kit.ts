/**
 * Adapter for the GitHub Spec Kit convention.
 *
 * Spec Kit's source-of-truth is plain markdown with optional
 * frontmatter (`tasks.md` may carry YAML). Documents are organized
 * under `specs/[###-feature-name]/`. The adapter:
 * - Reads `specs/<feature>/{spec,plan,tasks}.md` and any
 *   `.specify/memory/constitution.md`.
 * - Parses the top-level `**Status**: <value>` line when present
 *   and defaults to `'Draft'`.
 * - Extracts User Story priorities `P1..PN` from headings
 *   `### User Story N - ... (Priority: Pn)`.
 * - Computes tasks progress from `- [ ]` and `- [x]` lines
 *   (case-insensitive).
 *
 * The adapter never writes; it only reads files.
 */
import { readdir, readFile, stat } from 'node:fs/promises';
import { join } from 'node:path';
import {
  extractFrontmatter,
} from '../util/fm.js';
import {
  parseCanonical,
  error as diagError,
  warning as diagWarning,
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

const STATUS_LINE_RE = /^\s*\*\*Status\*\*\s*:\s*(.+?)\s*$/m;
const PRIORITY_RE = /^\s*###\s+User\s+Story\s+\d+\s*-\s*.+?\(Priority:\s*(P\d+)\)/gim;
const TASK_BOX_RE = /^\s*-\s*\[([ xX])\]\s+\S+/gm;

export function parseSpecKitStatus(body: string): string {
  const m = STATUS_LINE_RE.exec(body);
  if (m && typeof m[1] === 'string') {
    return m[1].trim();
  }
  return 'Draft';
}

export function parseSpecKitPriorities(body: string): string[] {
  const out: string[] = [];
  for (const m of body.matchAll(PRIORITY_RE)) {
    if (m[1]) out.push(m[1]);
  }
  return out;
}

export function countTasksProgress(body: string): number {
  let done = 0;
  let total = 0;
  // The regex resets its lastIndex automatically for /g when used with matchAll.
  for (const m of body.matchAll(TASK_BOX_RE)) {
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

async function readOrNull(path: string): Promise<string | null> {
  try {
    return await readFile(path, 'utf-8');
  } catch {
    return null;
  }
}

/** Numbered Spec Kit convention: `^\d{3}-[^/]+$`. */
function isNumberedFeatureDir(name: string): boolean {
  return /^\d{3}-[^/]+$/.test(name);
}

/**
 * Detect rule per `github-spec-kit-adapter/spec.md`:
 *  - `.specify/` directory exists at root, OR
 *  - `specs/` exists with at least one `^\d{3}-[^/]+$` subdirectory.
 */
async function hasSpecKitLayout(root: string): Promise<{ detected: boolean; reason: string }> {
  if (await pathExists(join(root, '.specify'))) {
    return { detected: true, reason: '.specify/' };
  }
  const specsDir = join(root, 'specs');
  if (!(await pathExists(specsDir))) {
    return { detected: false, reason: 'no .specify or numbered specs/' };
  }
  let entries: import('node:fs').Dirent[] = [];
  try {
    entries = await readdir(specsDir, { withFileTypes: true });
  } catch {
    return { detected: false, reason: 'specs/ unreadable' };
  }
  for (const e of entries) {
    if (e.isDirectory() && isNumberedFeatureDir(e.name)) {
      return { detected: true, reason: `specs/${e.name}/` };
    }
  }
  return { detected: false, reason: 'no numbered feature directories under specs/' };
}

class GitHubSpecKitAdapter implements ConventionAdapter {
  readonly id = 'github-spec-kit';
  readonly displayName = 'GitHub Spec Kit';

  async detect(root: string, _ctx: DetectContext): Promise<boolean> {
    const r = await hasSpecKitLayout(root);
    return r.detected;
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

    if (signal?.aborted) {
      return { artifacts, relations, diagnostics: [timedOut()] };
    }

    // 1. Constitution first so we can attach relations from feature → constitution.
    let constitutionId: string | null = null;
    const constitutionPath = join(root, '.specify/memory/constitution.md');
    const constitutionRaw = await readOrNull(constitutionPath);
    if (constitutionRaw !== null) {
      const fm = extractFrontmatter(constitutionRaw);
      const fmData = fm.data as { title?: unknown };
      const titleFromFm = fmData.title;
      const candidate = {
        id: 'gh-spec-kit/constitution',
        kind: 'spec-kit-constitution',
        conventionId: this.id,
        title: typeof titleFromFm === 'string' ? titleFromFm : 'Constitution',
        status: 'in force',
        derivedCategory: 'other',
        path: constitutionPath,
        data: fm.data,
        body: fm.body,
      };
      try {
        const a = parseCanonical(candidate);
        artifacts.push(a);
        constitutionId = a.id;
      } catch (e) {
        diagnostics.push(
          diagError(this.id, `${this.id}/canonical-error`, `constitution: ${(e as Error).message}`),
        );
      }
    }

    // 2. Walk specs/<feature>/ directories.
    const specsDir = join(root, 'specs');
    let features: import('node:fs').Dirent[] = [];
    try {
      features = await readdir(specsDir, { withFileTypes: true });
    } catch {
      // No specs/; not an error if .specify was present, but still worth noting.
      if (constitutionId === null) {
        diagnostics.push(
          diagInfo(this.id, `${this.id}/empty`, 'No specs/ directory and no .specify/memory/constitution.md'),
        );
      }
    }
    for (const f of features) {
      if (signal?.aborted) {
        diagnostics.push(timedOut());
        break;
      }
      if (!f.isDirectory() || !isNumberedFeatureDir(f.name)) continue;
      const featurePath = join(specsDir, f.name);
      const specMd = await readOrNull(join(featurePath, 'spec.md'));
      if (specMd === null) {
        diagnostics.push(
          diagWarning(this.id, `${this.id}/missing-spec`, `specs/${f.name}/spec.md is missing; feature skipped`),
        );
        continue;
      }
      const fm = extractFrontmatter(specMd);
      const status = parseSpecKitStatus(fm.body);
      const priorities = parseSpecKitPriorities(fm.body);

      // Title from first level-1 heading.
      const h1 = /^#\s+(.+?)\s*$/m.exec(fm.body);
      const title = h1?.[1]?.trim() ?? f.name;

      const featureId = `gh-spec-kit/${f.name}`;
      const feature: CanonicalArtifact = parseCanonical({
        id: featureId,
        kind: 'spec-kit-feature-spec',
        conventionId: this.id,
        title,
        status,
        derivedCategory: 'spec',
        path: join(featurePath, 'spec.md'),
        data: { ...fm.data, priorities },
        body: fm.body,
      });
      artifacts.push(feature);

      // spec → plan: requires (plan depends on the spec being complete enough).
      const planRaw = await readOrNull(join(featurePath, 'plan.md'));
      if (planRaw !== null) {
        const planFm = extractFrontmatter(planRaw);
        const planId = `${featureId}/plan`;
        const plan: CanonicalArtifact = parseCanonical({
          id: planId,
          kind: 'spec-kit-plan',
          conventionId: this.id,
          title: `${title} — Plan`,
          status: planFm.body.includes('**Status**:') ? parseSpecKitStatus(planFm.body) : 'Draft',
          derivedCategory: 'other',
          path: join(featurePath, 'plan.md'),
          data: planFm.data,
          body: planFm.body,
        });
        artifacts.push(plan);
        relations.push({ from: featureId, to: planId, kind: 'requires' });
      }

      // tasks.md may carry YAML frontmatter + checkbox lines.
      const tasksRaw = await readOrNull(join(featurePath, 'tasks.md'));
      if (tasksRaw !== null) {
        const tasksFm = extractFrontmatter(tasksRaw);
        const progress = countTasksProgress(tasksFm.body);
        const tasksId = `${featureId}/tasks`;
        const tasks: CanonicalArtifact = parseCanonical({
          id: tasksId,
          kind: 'spec-kit-tasks',
          conventionId: this.id,
          title: `${title} — Tasks`,
          status: 'tracked',
          derivedCategory: 'task',
          path: join(featurePath, 'tasks.md'),
          data: tasksFm.data,
          body: tasksFm.body,
          implProgress: progress,
        });
        artifacts.push(tasks);
        relations.push({ from: featureId, to: tasksId, kind: 'realizes' });
      }

      // Constitution belongs to every feature spec via `satisfies` (the
      // Spec Kit workflow assumes the constitution applies across the project).
      if (constitutionId !== null) {
        relations.push({ from: featureId, to: constitutionId, kind: 'satisfies' });
      }
    }

    return { artifacts, relations, diagnostics };
  }
}

export const gitHubSpecKitAdapter: ConventionAdapter = new GitHubSpecKitAdapter();
ensureRegistered(gitHubSpecKitAdapter);

// Re-exports for testing the helper functions externally.
export { hasSpecKitLayout, isNumberedFeatureDir };
