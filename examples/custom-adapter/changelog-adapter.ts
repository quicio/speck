/**
 * Minimal example of a third-party `ConventionAdapter`.
 *
 * This file lives in `examples/` and is not part of the published
 * package. It exists to prove the public registration surface
 * (`adapterRegistry.register(...)`) actually works for plugin authors.
 *
 * What it does:
 *  - `detect()` returns true when a `CHANGELOG.md` exists at the root.
 *  - `load()` splits that file on `## [<version>] - <date>` headings
 *    and emits one artifact per release. Per-release diagnostics carry
 *    the `example-changelog/*` code family, matching the adapter
 *    contract's namespace rule.
 *
 * Lifecycle expectations (see docs/conventions.md):
 *  - Import this file BEFORE the CLI starts (`resolveAndLoad` is called
 *    during CLI startup; anything that wants to participate must have
 *    registered itself before that point).
 *  - `detect()` MUST NOT read file bodies; we only `stat` `CHANGELOG.md`.
 *  - `load()` MUST NOT throw on malformed input; bad headings become
 *    diagnostics.
 *
 * There are no external dependencies on purpose; the example must work
 * in any environment that can `import @quicio/speck`.
 */
import { readFile, stat } from 'node:fs/promises';
import { join } from 'node:path';
import {
  adapterRegistry,
  type AdapterLoadOptions,
  type CanonicalArtifact,
  type ConventionAdapter,
  type DetectContext,
  type Diagnostic,
  type LoadResult,
} from '@quicio/speck';

const RELEASE_HEADING_RE = /^##\s*\[([^\]]*?)\]\s*(?:-\s*(.+))?$/gm;
const SEMVER_RE = /^\d+\.\d+\.\d+/;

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

export class ChangelogAdapter implements ConventionAdapter {
  readonly id = 'example-changelog';
  readonly displayName = 'CHANGELOG.md (example)';

  async detect(root: string, _ctx: DetectContext): Promise<boolean> {
    return pathExists(join(root, 'CHANGELOG.md'));
  }

  async load(root: string, _opts: AdapterLoadOptions): Promise<LoadResult> {
    const raw = await readOrNull(join(root, 'CHANGELOG.md'));
    if (raw === null) {
      return {
        artifacts: [],
        relations: [],
        diagnostics: [
          {
            severity: 'warning',
            code: `${this.id}/missing`,
            message: `CHANGELOG.md was not readable at ${root}`,
            adapterId: this.id,
          },
        ],
      };
    }

    const artifacts: CanonicalArtifact[] = [];
    const diagnostics: Diagnostic[] = [];
    let unmatched = 0;
    for (const match of raw.matchAll(RELEASE_HEADING_RE)) {
      const inner = match[1]?.trim() ?? '';
      const date = match[2]?.trim() ?? '';
      if (!inner || !SEMVER_RE.test(inner)) {
        unmatched += 1;
        continue;
      }
      artifacts.push({
        id: `example-changelog/${inner}`,
        kind: 'release-note',
        conventionId: this.id,
        title: `Release ${inner}`,
        status: date ? 'shipped' : 'draft',
        derivedCategory: 'other',
        path: join(root, 'CHANGELOG.md'),
        data: { version: inner, date },
        body: '',
      });
    }
    if (unmatched > 0) {
      diagnostics.push({
        severity: 'warning' as const,
        code: `${this.id}/malformed-heading`,
        message: `${unmatched} ## [version] heading(s) could not be parsed`,
        adapterId: this.id,
      });
    }

    return { artifacts, relations: [], diagnostics };
  }
}

// Register on import so a downstream `resolveAndLoad` picks it up.
// Wrap in try/catch: re-running this example twice (e.g. in a test
// followed by the CLI) is fine; the registry deduplicates by id.
try {
  adapterRegistry.register(new ChangelogAdapter());
} catch {
  /* already registered */
}

// Re-export so consumers can `import { ChangelogAdapter } from './changelog-adapter.js'`.
export default ChangelogAdapter;
