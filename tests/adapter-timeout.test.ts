/**
 * Cooperative-abort coverage for the three built-in adapters.
 *
 * Each adapter must check `opts.signal?.aborted` at the top of its
 * main walk loops and return a partial `LoadResult` (with one
 * `<adapterId>/timeout` warning) instead of throwing or hanging.
 *
 * ponytail: one file, three small assertions, no extra fixtures —
 * the existing adapter fixtures cover each layout already.
 */
import { describe, it, expect } from 'vitest';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { dirname } from 'node:path';
import { speckNativeAdapter } from '../src/adapters/speck-native.js';
import { gitHubSpecKitAdapter } from '../src/adapters/github-spec-kit.js';
import { openSpecAdapter } from '../src/adapters/openspec.js';
import type { AdapterLoadOptions } from '../src/adapters/contract.js';

const HERE = dirname(fileURLToPath(import.meta.url));
const FIX = {
  speckNative: resolve(HERE, 'fixtures/speck-native-workspace'),
  specKit: resolve(HERE, 'fixtures/spec-kit'),
  openspec: resolve(HERE, 'fixtures/openspec'),
};

const preAborted = (): AdapterLoadOptions => ({ signal: AbortSignal.abort() });

describe('built-in adapters honor a pre-aborted signal', () => {
  it('speck-native returns a clean partial with one timeout warning', async () => {
    const r = await speckNativeAdapter.load(FIX.speckNative, preAborted());
    expect(r.artifacts).toEqual([]);
    expect(r.relations).toEqual([]);
    expect(r.diagnostics).toHaveLength(1);
    expect(r.diagnostics[0]?.code).toBe('speck-native/timeout');
    expect(r.diagnostics[0]?.severity).toBe('warning');
  });

  it('github-spec-kit returns a clean partial with one timeout warning', async () => {
    const r = await gitHubSpecKitAdapter.load(FIX.specKit, preAborted());
    expect(r.artifacts).toEqual([]);
    expect(r.relations).toEqual([]);
    expect(r.diagnostics).toHaveLength(1);
    expect(r.diagnostics[0]?.code).toBe('github-spec-kit/timeout');
    expect(r.diagnostics[0]?.severity).toBe('warning');
  });

  it('openspec returns a clean partial with one timeout warning', async () => {
    const r = await openSpecAdapter.load(FIX.openspec, preAborted());
    expect(r.artifacts).toEqual([]);
    expect(r.relations).toEqual([]);
    expect(r.diagnostics).toHaveLength(1);
    expect(r.diagnostics[0]?.code).toBe('openspec/timeout');
    expect(r.diagnostics[0]?.severity).toBe('warning');
  });
});
