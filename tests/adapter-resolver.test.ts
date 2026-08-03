import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { writeFile, mkdir, rm } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { resolveAndLoad } from '../src/adapter-resolver.js';
import { adapterRegistry, type ConventionAdapter } from '../src/adapters/contract.js';

const HERE = dirname(fileURLToPath(import.meta.url));
const MIXED = resolve(HERE, 'fixtures/_mixed_workspace');

beforeEach(async () => {
  await rm(MIXED, { recursive: true, force: true });
});

afterEach(async () => {
  await rm(MIXED, { recursive: true, force: true });
});

const writeFileSafe = async (path: string, content: string) => {
  const dir = dirname(path);
  await mkdir(dir, { recursive: true });
  await writeFile(path, content);
};

describe('resolveAndLoad', () => {
  it('returns an empty graph when no conventions are detected', async () => {
    const g = await resolveAndLoad('/tmp');
    expect(g.artifacts).toEqual([]);
    expect(g.relations).toEqual([]);
    expect(g.diagnostics).toEqual([]);
  });

  it('runs the speck-native adapter on a v0.1.0 workspace', async () => {
    const ws = resolve(HERE, 'fixtures/speck-native-workspace');
    const g = await resolveAndLoad(ws);
    const ids = new Set(g.artifacts.map((a) => a.conventionId));
    expect(ids.has('speck-native')).toBe(true);
  });

  it('runs the openspec adapter on a v0.1.0 OpenSpec workspace', async () => {
    const ws = resolve(HERE, 'fixtures/openspec');
    const g = await resolveAndLoad(ws);
    expect(g.artifacts.some((a) => a.conventionId === 'openspec')).toBe(true);
  });

  it('runs the github-spec-kit adapter on a v0.1.0 Spec Kit workspace', async () => {
    const ws = resolve(HERE, 'fixtures/spec-kit');
    const g = await resolveAndLoad(ws);
    expect(g.artifacts.some((a) => a.conventionId === 'github-spec-kit')).toBe(true);
  });

  it('on a mixed workspace, runs both adapters and surfaces both conventions', async () => {
    // Build a minimal mixed workspace: speck-native-like + openspec-like.
    await writeFileSafe(join(MIXED, 'pnpm-workspace.yaml'), "packages:\n  - 'apps/*'\n");
    await mkdir(join(MIXED, 'specs'), { recursive: true });
    await writeFileSafe(
      join(MIXED, 'specs/0001-foo.md'),
      `---
id: spec-0001
type: spec
title: "Foo"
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

# foo
`,
    );
    await mkdir(join(MIXED, 'milestones'), { recursive: true });
    await writeFileSafe(
      join(MIXED, 'milestones/M1-foo.md'),
      `---
id: M1
type: milestone
title: "Foo MS"
status: planned
version: 0.1.0
owner: h
created: 2026-07-18
updated: 2026-07-18
related: [spec-0001]
tags: []
---

# ms
`,
    );
    await mkdir(join(MIXED, 'openspec/specs/artifact-graph'), { recursive: true });
    await writeFileSafe(
      join(MIXED, 'openspec/specs/artifact-graph/spec.md'),
      `# artifact-graph spec

## Purpose
Demo.

## Requirements

### Requirement: Loading

The system SHALL load.

#### Scenario: works
- WHEN loading
`,
    );
    const g = await resolveAndLoad(MIXED);
    const conventions = new Set(g.artifacts.map((a) => a.conventionId));
    expect(conventions.has('speck-native')).toBe(true);
    expect(conventions.has('openspec')).toBe(true);
  });

  it('honors config disabling an otherwise detected adapter', async () => {
    await writeFileSafe(join(MIXED, 'pnpm-workspace.yaml'), "packages:\n  - 'apps/*'\n");
    await mkdir(join(MIXED, 'specs'), { recursive: true });
    await writeFileSafe(
      join(MIXED, 'specs/0001-foo.md'),
      `---
id: spec-0001
type: spec
title: "Foo"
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

# foo
`,
    );
    await writeFileSafe(
      join(MIXED, 'speck.config.yaml'),
      'conventions:\n  - id: speck-native\n    enabled: false\n',
    );
    const g = await resolveAndLoad(MIXED);
    expect(g.artifacts.some((a) => a.conventionId === 'speck-native')).toBe(false);
    expect(g.diagnostics.map((d) => d.code)).toContain('config/disabled-by-config');
  });

  it('cliFlag restricts to a single adapter', async () => {
    const g = await resolveAndLoad(MIXED, { cliFlag: 'openspec' });
    // In the mixed test above we set up BOTH speck-native and openspec,
    // so run a fresh fixture build for this test.
    await writeFileSafe(join(MIXED, 'pnpm-workspace.yaml'), "packages:\n  - 'apps/*'\n");
    await mkdir(join(MIXED, 'specs'), { recursive: true });
    await writeFileSafe(
      join(MIXED, 'specs/0001-foo.md'),
      `---
id: spec-0001
type: spec
title: "Foo"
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

# foo
`,
    );
    await mkdir(join(MIXED, 'openspec/changes/test-change'), { recursive: true });
    await writeFileSafe(
      join(MIXED, 'openspec/changes/test-change/proposal.md'),
      '# Proposal: test-change\n',
    );
    const g2 = await resolveAndLoad(MIXED, { cliFlag: 'openspec' });
    expect(g2.artifacts.some((a) => a.conventionId === 'speck-native')).toBe(false);
    expect(g2.artifacts.some((a) => a.conventionId === 'openspec')).toBe(true);
  });

  it('order is deterministic across runs', async () => {
    const ws = resolve(HERE, 'fixtures/speck-native-workspace');
    const a = await resolveAndLoad(ws);
    const b = await resolveAndLoad(ws);
    expect(a.artifacts.map((x) => x.id)).toEqual(b.artifacts.map((x) => x.id));
  });

  it('adapterRegistry global registry has the three built-ins', () => {
    const ids = adapterRegistry.ids();
    expect(ids).toContain('speck-native');
    expect(ids).toContain('github-spec-kit');
    expect(ids).toContain('openspec');
  });

  it('forwards a caller-provided AbortSignal to every adapter', async () => {
    let sawSignal: AbortSignal | undefined;
    const spy: ConventionAdapter = {
      id: 'phase-spy',
      displayName: 'Spy',
      detect: async () => true,
      load: (_root: string, opts) => {
        sawSignal = opts.signal;
        return Promise.resolve({ artifacts: [], relations: [], diagnostics: [] });
      },
    };
    adapterRegistry.register(spy);
    try {
      const controller = new AbortController();
      await resolveAndLoad('/tmp', { signal: controller.signal, cliFlag: 'phase-spy' });
      expect(sawSignal).toBe(controller.signal);
    } finally {
      adapterRegistry.clear();
      // Re-register built-ins so other tests in the file are unaffected.
      await import('../src/adapters/index.js');
    }
  });

  it('returns a timeout warning when a hung adapter is in scope', async () => {
    const hung: ConventionAdapter = {
      id: 'phase-hung',
      displayName: 'Hung',
      detect: async () => true,
      load: () => new Promise<{ artifacts: []; relations: []; diagnostics: [] }>(() => {}),
    };
    adapterRegistry.register(hung);
    try {
      const g = await resolveAndLoad('/tmp', {
        signal: AbortSignal.timeout(40),
        cliFlag: 'phase-hung',
      });
      expect(g.artifacts).toEqual([]);
      expect(g.diagnostics.map((d) => d.code)).toContain('phase-hung/timeout');
    } finally {
      adapterRegistry.clear();
      await import('../src/adapters/index.js');
    }
  });
});
