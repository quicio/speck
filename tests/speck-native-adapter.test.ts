/**
 * Tests for the SpeckNativeAdapter. The fixtures used are the
 * v0.1.0 fixture set (tests/fixtures/specs, adr, milestones, tasks)
 * plus a deliberately broken file in a tmp directory.
 */
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { mkdir, writeFile, rm } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { speckNativeAdapter } from '../src/adapters/speck-native.js';
import { adapterRegistry } from '../src/adapters/contract.js';
import type { CanonicalArtifact, Relation } from '../src/canonical/index.js';

const HERE = resolve(dirname(fileURLToPath(import.meta.url)));
const FIXTURE_ROOT = resolve(HERE, 'fixtures');
// v0.1.0 speck-native workspace (has pnpm-workspace.yaml + tracked dirs).
const NATIVE_WORKSPACE_ROOT = resolve(HERE, 'fixtures/speck-native-workspace');
const TMP_ROOT = resolve(HERE, 'fixtures/_tmp_native');

const fixtureDir = (sub: string) => join(FIXTURE_ROOT, sub);

describe('SpeckNativeAdapter', () => {
  beforeAll(async () => {
    await mkdir(join(TMP_ROOT, 'specs'), { recursive: true });
    await mkdir(join(TMP_ROOT, 'milestones'), { recursive: true });
    await mkdir(join(TMP_ROOT, 'adr'), { recursive: true });
    await mkdir(join(TMP_ROOT, 'tasks'), { recursive: true });
    await writeFile(
      join(TMP_ROOT, 'pnpm-workspace.yaml'),
      "packages:\n  - 'apps/*'\n  - 'packages/*'\n",
    );
  });

  afterAll(async () => {
    await rm(TMP_ROOT, { recursive: true, force: true });
  });

  it('detects a v0.1.0 workspace root', async () => {
    expect(await speckNativeAdapter.detect(NATIVE_WORKSPACE_ROOT, { alreadyStat: new Map() })).toBe(true);
    expect(await speckNativeAdapter.detect(NATIVE_WORKSPACE_ROOT, {})).toBe(true);
  });

  it('does not detect a folder with specs/ but no pnpm-workspace.yaml', async () => {
    expect(await speckNativeAdapter.detect('/tmp', {})).toBe(false);
  });

  it('loads the v0.1.0 fixtures and produces 4 canonical artifacts', async () => {
    const result = await speckNativeAdapter.load(NATIVE_WORKSPACE_ROOT, {});
    const byKind: { spec: number; adr: number; milestone: number; task: number } = {
      spec: 0,
      adr: 0,
      milestone: 0,
      task: 0,
    };
    for (const a of result.artifacts) {
      if (a.kind === 'spec' || a.kind === 'adr' || a.kind === 'milestone' || a.kind === 'task') {
        byKind[a.kind] += 1;
      }
    }
    expect(byKind.spec).toBe(1);
    expect(byKind.adr).toBe(1);
    expect(byKind.milestone).toBe(1);
    expect(byKind.task).toBe(1);
    expect(result.artifacts).toHaveLength(4);
    expect(result.diagnostics.filter((d) => d.severity === 'error')).toEqual([]);
  });

  it('preserves native status strings verbatim (no case folding)', async () => {
    const result = await speckNativeAdapter.load(NATIVE_WORKSPACE_ROOT, {});
    const spec = result.artifacts.find((a) => a.kind === 'spec');
    const adr = result.artifacts.find((a) => a.kind === 'adr');
    expect(spec?.status).toBe('draft');
    expect(adr?.status).toBe('accepted');
  });

  it('emits parent-of relations for the native milestone grouping', async () => {
    const result = await speckNativeAdapter.load(NATIVE_WORKSPACE_ROOT, {});
    const parentOf = result.relations.filter((r) => r.kind === 'parent-of');
    expect(parentOf.some((r) => r.from === 'M1' && r.to === 'spec-0001')).toBe(true);
    expect(parentOf.some((r) => r.from === 'M1' && r.to === 'task-2026-07-18-spec-0001')).toBe(true);
  });

  it('emits related edges for the spec.related frontmatter', async () => {
    const result = await speckNativeAdapter.load(NATIVE_WORKSPACE_ROOT, {});
    const related = result.relations.find((r) => r.kind === 'related');
    expect(related).toBeDefined();
    expect(related?.from === 'spec-0001' || related?.from === 'task-2026-07-18-spec-0001').toBe(true);
  });

  it('embeds impl_progress and derivedCategory on the canonical artifact', async () => {
    const result = await speckNativeAdapter.load(NATIVE_WORKSPACE_ROOT, {});
    const spec = result.artifacts.find((a) => a.kind === 'spec') as CanonicalArtifact | undefined;
    expect(spec).toBeDefined();
    expect(spec?.implProgress).toBe(0);
    expect(spec?.derivedCategory).toBe('spec');
  });

  it('attaches milestone progress to data.progress on milestone artifacts', async () => {
    const result = await speckNativeAdapter.load(NATIVE_WORKSPACE_ROOT, {});
    const milestone = result.artifacts.find((a) => a.kind === 'milestone');
    expect(milestone).toBeDefined();
    expect((milestone?.data as { progress?: number }).progress).toBe(0);
  });

  it('produces an info diagnostic when the workspace has no documents', async () => {
    const emptyResult = await speckNativeAdapter.load(TMP_ROOT, {});
    // Empty pnpm-workspace dir with empty tracked dirs:
    // detection should succeed (workspace present) but no docs.
    const infoCodes = emptyResult.diagnostics.map((d) => d.code);
    expect(infoCodes).toContain('speck-native/empty');
  });

  it('maps broken frontmatter to speck-native/invalid-status', async () => {
    await writeFile(
      join(TMP_ROOT, 'specs', '0001-broken.md'),
      `---
id: spec-9001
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
    const result = await speckNativeAdapter.load(TMP_ROOT, {});
    const errors = result.diagnostics.filter((d) => d.severity === 'error');
    expect(errors.some((d) => d.code === 'speck-native/invalid-status')).toBe(true);
  });

  it('emits speck-native/duplicate-id for two valid files with the same id', async () => {
    const otherRoot = join(FIXTURE_ROOT, '_tmp_dup');
    await mkdir(join(otherRoot, 'specs'), { recursive: true });
    await mkdir(join(otherRoot, 'milestones'), { recursive: true });
    await mkdir(join(otherRoot, 'tasks'), { recursive: true });
    await writeFile(join(otherRoot, 'pnpm-workspace.yaml'), "packages:\n  - 'apps/*'\n");
    const fm = (id: string) => `---
id: ${id}
type: spec
title: "Dup"
status: draft
version: 0.1.0
owner: hugo
created: 2026-07-18
updated: 2026-07-18
milestone: M1
related: []
tags: []
---

# body
`;
    await writeFile(join(otherRoot, 'specs', '0001-dup-a.md'), fm('spec-0500'));
    await writeFile(join(otherRoot, 'specs', '0001-dup-b.md'), fm('spec-0500'));
    const result = await speckNativeAdapter.load(otherRoot, {});
    expect(result.diagnostics.map((d) => d.code)).toContain('speck-native/duplicate-id');
    await rm(otherRoot, { recursive: true, force: true });
  });

  it('emits speck-native/filename-mismatch on id/filename mismatch', async () => {
    await writeFile(
      join(TMP_ROOT, 'specs', 'wrong-name.md'),
      `---
id: spec-9090
type: spec
title: "Wrong"
status: draft
version: 0.1.0
owner: hugo
created: 2026-07-18
updated: 2026-07-18
milestone: M1
related: []
tags: []
---

# Wrong
`,
    );
    const result = await speckNativeAdapter.load(TMP_ROOT, {});
    expect(result.diagnostics.map((d) => d.code)).toContain('speck-native/filename-mismatch');
  });

  it('emits speck-native/unknown-milestone for orphan specs', async () => {
    await writeFile(
      join(TMP_ROOT, 'specs', '9999-orphan.md'),
      `---
id: spec-9999
type: spec
title: "Orphan"
status: draft
version: 0.1.0
owner: hugo
created: 2026-07-18
updated: 2026-07-18
milestone: M99
related: []
tags: []
---

# Orphan
`,
    );
    const result = await speckNativeAdapter.load(TMP_ROOT, {});
    expect(result.diagnostics.map((d) => d.code)).toContain('speck-native/unknown-milestone');
  });

  it('registers itself in the global registry', () => {
    expect(adapterRegistry.has('speck-native')).toBe(true);
  });

  it('relations reference canonical artifact ids (not filepath)', async () => {
    const result = await speckNativeAdapter.load(NATIVE_WORKSPACE_ROOT, {});
    const rel = result.relations[0] as Relation | undefined;
    expect(rel).toBeDefined();
    // Both endpoints must be canonical ids (no slashes, etc.)
    expect(rel?.from).toBe('M1');
    expect(rel?.to).toBe('spec-0001');
  });
});
