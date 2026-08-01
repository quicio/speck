/**
 * CLI integration tests for `pnpm speck`.
 *
 * Built paths are referenced via dist/cli.js (after `pnpm build`).
 */
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { spawnSync, type SpawnSyncReturns } from 'node:child_process';
import { mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const DIST_CLI = resolve(HERE, '../dist/cli.js');
const FIXTURE_ROOT = resolve(HERE, 'fixtures/workspace');
const NESTED = join(FIXTURE_ROOT, 'deeply/nested/cwd');
const NATIVE_FIXTURE = resolve(HERE, 'fixtures/speck-native-workspace');
const OPENSPEC_FIXTURE = resolve(HERE, 'fixtures/openspec');
const SPEC_KIT_FIXTURE = resolve(HERE, 'fixtures/spec-kit');

const has = <T>(x: T | null | undefined): T => {
  if (x === null || x === undefined) throw new Error('expected value');
  return x;
};

interface ResultShape extends SpawnSyncReturns<string> {
  stdout: string;
  stderr: string;
}

function runCli(args: string[], cwd: string, envExtra: Record<string, string> = {}): ResultShape {
  return spawnSync('node', [DIST_CLI, ...args], {
    cwd,
    encoding: 'utf-8',
    env: { ...process.env, NO_COLOR: '1', FORCE_COLOR: '0', ...envExtra },
  }) as ResultShape;
}

function setupWorkspace(): void {
  for (const d of ['specs', 'adr', 'milestones', 'tasks']) {
    mkdirSync(join(FIXTURE_ROOT, d), { recursive: true });
  }
  writeFileSync(
    join(FIXTURE_ROOT, 'pnpm-workspace.yaml'),
    "packages:\n  - 'apps/*'\n  - 'packages/*'\n",
  );
  writeFileSync(
    join(FIXTURE_ROOT, 'specs/0001-fixture.md'),
    `---
id: spec-0001
type: spec
title: "Fixture"
status: draft
version: 0.1.0
owner: hugo
created: 2026-07-18
updated: 2026-07-18
milestone: M1
related: []
tags: []
---

# Fixture spec body
`,
  );
  writeFileSync(
    join(FIXTURE_ROOT, 'milestones/M1-fixture.md'),
    `---
id: M1
type: milestone
title: "Fixture milestone"
status: planned
version: 0.1.0
owner: hugo
created: 2026-07-18
updated: 2026-07-18
related: []
tags: []
---

# Fixture milestone body
`,
  );
  mkdirSync(NESTED, { recursive: true });
}

describe('cli (integration, legacy v0.1.0 behavior)', () => {
  beforeAll(setupWorkspace);
  afterAll(() => {
    rmSync(join(FIXTURE_ROOT, 'specs/0001-broken.md'), { force: true });
  });

  it('renders dashboard when invoked from the workspace root', () => {
    const result = runCli([], FIXTURE_ROOT);
    expect(result.status).toBe(0);
    expect(result.stdout).toContain('STRATUM');
    expect(result.stdout).toContain('spec-0001');
  });

  it('finds the workspace root when invoked from a nested cwd', () => {
    const result = runCli([], NESTED);
    expect(result.status).toBe(0);
    expect(result.stdout).toContain('STRATUM');
  });

  it('exits non-zero with a diagnostic when invoked outside any workspace', () => {
    const result = runCli([], '/tmp');
    expect(result.status).not.toBe(0);
    expect(result.stderr).toContain('Could not locate the Stratum workspace root');
  });

  it('reports every invalid document via AggregateError and exits non-zero', () => {
    writeFileSync(
      join(FIXTURE_ROOT, 'specs/0001-broken.md'),
      `---
id: spec-9999
type: spec
title: "Broken"
status: not_a_real_status
version: 0.1.0
owner: hugo
created: 2026-07-18
updated: 2026-07-18
milestone: M1
related: []
tags: []
---

# Broken body
`,
    );
    const result = runCli([], FIXTURE_ROOT);
    expect(result.status).not.toBe(0);
    expect(result.stderr).toContain('0001-broken.md');
    rmSync(join(FIXTURE_ROOT, 'specs/0001-broken.md'), { force: true });
  });
});

describe('cli (integration, multi-convention)', () => {
  it('renders a speck-native workspace via the new pipeline', () => {
    const result = runCli([], NATIVE_FIXTURE);
    expect(result.status).toBe(0);
    expect(result.stdout).toContain('STRATUM');
    expect(result.stdout).toContain('spec-0001');
    expect(result.stdout).toContain('M1');
  });

  it('renders an openspec workspace', () => {
    const result = runCli([], OPENSPEC_FIXTURE);
    expect(result.status).toBe(0);
    expect(result.stdout).toContain('STRATUM');
    expect(result.stdout).toContain('OpenSpec changes');
  });

  it('renders a Spec Kit workspace', () => {
    const result = runCli([], SPEC_KIT_FIXTURE);
    expect(result.status).toBe(0);
    expect(result.stdout).toContain('STRATUM');
    expect(result.stdout).toMatch(/Constitution:/);
  });

  it('--convention=openspec restricts detection on a mixed workspace', () => {
    const result = runCli(['--convention=openspec'], NATIVE_FIXTURE);
    // The speck-native workspace has no openspec/ tree → artifacts are
    // empty so the output won't reference any change id.
    expect(result.status).toBe(0);
    expect(result.stdout).not.toContain('Native milestone fixture');
  });

  it('--convention=openspec on the openspec fixture runs only that adapter', () => {
    const result = runCli(['--convention=openspec'], OPENSPEC_FIXTURE);
    expect(result.status).toBe(0);
    expect(result.stdout).toContain('openspec/add-dark-mode');
    expect(result.stdout).not.toContain('Native milestone fixture');
  });

  it('--convention=speck-native on a mixed workspace runs only the native adapter', () => {
    // Build a tiny mixed workspace in /tmp.
    const tmp = join('/tmp', `speck-cli-mixed-${Date.now()}`);
    mkdirSync(join(tmp, 'specs'), { recursive: true });
    mkdirSync(join(tmp, 'milestones'), { recursive: true });
    writeFileSync(join(tmp, 'pnpm-workspace.yaml'), "packages:\n  - 'apps/*'\n");
    writeFileSync(
      join(tmp, 'specs/0001-cli.md'),
      `---
id: spec-0001
type: spec
title: CLI mixed
status: draft
version: 0.1.0
owner: h
created: 2026-07-18
updated: 2026-07-18
milestone: M1
related: []
impl_progress: 0
tags: []
---

# mixed
`,
    );
    writeFileSync(
      join(tmp, 'milestones/M1-cli.md'),
      `---
id: M1
type: milestone
title: CLI MS
status: planned
version: 0.1.0
owner: h
created: 2026-07-18
updated: 2026-07-18
related: []
tags: []
---

# ms
`,
    );
    mkdirSync(join(tmp, 'openspec/changes/cli'), { recursive: true });
    writeFileSync(join(tmp, 'openspec/changes/cli/proposal.md'), '# Proposal: cli');
    const r = runCli(['--convention=speck-native'], tmp);
    expect(r.status).toBe(0);
    expect(r.stdout).toContain('CLI mixed');
    expect(r.stdout).not.toContain('openspec/cli');
    rmSync(tmp, { recursive: true, force: true });
  });

  it('--json emits a valid JSON document with the canonical shape', () => {
    const result = runCli(['--json'], NATIVE_FIXTURE);
    expect(result.status).toBe(0);
    const parsed = JSON.parse(result.stdout) as {
      artifacts: Array<{ id: string; kind: string; conventionId: string }>;
      relations: Array<{ from: string; to: string; kind: string }>;
      diagnostics: Array<unknown>;
    };
    expect(parsed.artifacts.length).toBeGreaterThan(0);
    expect(parsed.relations.length).toBeGreaterThan(0);
    expect(parsed.diagnostics).toEqual([]);
    for (const a of parsed.artifacts) {
      expect(typeof a.id).toBe('string');
      expect(typeof a.kind).toBe('string');
      expect(typeof a.conventionId).toBe('string');
    }
  });

  it('--json on openspec produces a JSON document referencing the adapter output', () => {
    const r = runCli(['--json'], OPENSPEC_FIXTURE);
    expect(r.status).toBe(0);
    const parsed = JSON.parse(r.stdout) as { artifacts: Array<{ conventionId: string }> };
    expect(parsed.artifacts.some((a) => a.conventionId === 'openspec')).toBe(true);
  });

  it('unknown --convention id exits non-zero with a helpful stderr', () => {
    const r = runCli(['--convention=myspec'], NATIVE_FIXTURE);
    expect(r.status).not.toBe(0);
    expect(r.stderr).toContain('myspec');
  });

  it('--help exits 0 and prints the usage block', () => {
    const r = runCli(['--help'], NATIVE_FIXTURE);
    expect(r.status).toBe(0);
    expect(r.stdout).toContain('Usage:');
    void has;
  });
});
