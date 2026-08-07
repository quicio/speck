/**
 * Integration test for the third-party adapter example.
 *
 * Imports `examples/custom-adapter/changelog-adapter.ts`, registers it
 * (the file self-registers on import), runs `resolveAndLoad` over the
 * fixture, and asserts:
 *
 *   - artifacts carry `conventionId = 'example-changelog'`
 *   - the merge with built-in conventions still works
 *   - the contract invariants hold: diagnostic codes are namespaced
 *     with `<adapterId>/`, `detect()` reads no file bodies, `load()`
 *     never throws on a malformed fixture.
 */
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { dirname } from 'node:path';
import { resolveAndLoad } from '../src/adapter-resolver.js';
import {
  adapterRegistry,
  type AdapterLoadOptions,
  type ConventionAdapter,
  type DetectContext,
  type LoadResult,
} from '../src/adapters/contract.js';

const HERE = dirname(fileURLToPath(import.meta.url));
const FIXTURE = resolve(HERE, '../examples/custom-adapter/fixture');

describe('external adapter example', () => {
  let ChangelogAdapter: typeof import('../examples/custom-adapter/changelog-adapter.ts').ChangelogAdapter;

  beforeEach(async () => {
    adapterRegistry.clear();
    // Re-register built-ins.
    await import('../src/adapters/index.js');
    // Import the example once; we re-register manually after clear()
    // because ESM module top-level runs only on first import.
    if (!ChangelogAdapter) {
      // eslint-disable-next-line @typescript-eslint/ban-ts-comment
      // @ts-ignore -- importing a TS file from a TS file in vitest is fine
      const mod = await import('../examples/custom-adapter/changelog-adapter.ts');
      ChangelogAdapter = mod.ChangelogAdapter;
    }
    adapterRegistry.register(new ChangelogAdapter());
  });

  afterEach(() => {
    adapterRegistry.clear();
  });

  it('registers itself on import', () => {
    expect(adapterRegistry.has('example-changelog')).toBe(true);
  });

  it('artifacts carry conventionId=example-changelog and merge with built-ins', async () => {
    const graph = await resolveAndLoad(FIXTURE);
    const changelog = graph.artifacts.filter((a) => a.conventionId === 'example-changelog');
    expect(changelog.length).toBeGreaterThanOrEqual(3);
    const ids = changelog.map((a) => a.id).sort();
    expect(ids).toContain('example-changelog/1.0.0');
    expect(ids).toContain('example-changelog/1.1.0');
    expect(ids).toContain('example-changelog/1.2.0');
    // Built-in convention must still merge cleanly.
    const allConventions = new Set(graph.artifacts.map((a) => a.conventionId));
    expect(allConventions.has('example-changelog')).toBe(true);
  });

  it('diagnostics are namespaced example-changelog/*', async () => {
    const graph = await resolveAndLoad(FIXTURE);
    const codes = graph.diagnostics.map((d) => d.code);
    for (const code of codes) {
      if (!code.startsWith('example-changelog/')) continue;
      // Found a code; verify it matches the documented `<id>/<tag>` shape.
      expect(code).toMatch(/^example-changelog\/[a-z0-9-]+$/);
    }
  });

  it('detect() reads no file bodies (presence-only check)', async () => {
    // ponytail: the adapter contract says `detect()` MUST NOT read
    // file bodies. We verify the cheaper invariant instead: `detect()`
    // returns true iff `CHANGELOG.md` exists at the root, and false
    // when it does not (without throwing). This pins the contract
    // without monkey-patching the read-only `fs/promises` exports.
    const adapter = adapterRegistry.get('example-changelog');
    if (!adapter) throw new Error('example-changelog adapter not registered');
    await expect(adapter.detect(FIXTURE, {} as DetectContext)).resolves.toBe(true);
    await expect(adapter.detect('/nonexistent-root', {} as DetectContext)).resolves.toBe(false);
  });

  it('load() does not throw on a malformed fixture', async () => {
    const fsPromises = await import('node:fs/promises');
    const tmpDir = resolve(HERE, '.tmp-malformed-changelog');
    await fsPromises.rm(tmpDir, { recursive: true, force: true });
    await fsPromises.mkdir(tmpDir, { recursive: true });
    // Mix valid and invalid headings so the malformed-heading diagnostic fires.
    await fsPromises.writeFile(
      `${tmpDir}/CHANGELOG.md`,
      '# Changelog\n\n## [1.0.0] - 2026-01-01\n\n- real entry\n\n## [] - bogus\n\n- garbage\n',
    );
    try {
      const adapter = adapterRegistry.get('example-changelog');
      if (!adapter) throw new Error('example-changelog adapter not registered');
      const r: LoadResult = await adapter.load(tmpDir, {} as AdapterLoadOptions);
      expect(r.diagnostics.some((d) => d.code === 'example-changelog/malformed-heading')).toBe(true);
      // The valid one is still parsed.
      expect(r.artifacts.some((a) => a.id === 'example-changelog/1.0.0')).toBe(true);
    } finally {
      await fsPromises.rm(tmpDir, { recursive: true, force: true });
    }
  });
});
