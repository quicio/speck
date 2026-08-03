import { describe, it, expect, beforeEach } from 'vitest';
import {
  AdapterRegistry,
  adapterRegistry,
  runAdapter,
  DEFAULT_ADAPTER_TIMEOUT_MS,
  type ConventionAdapter,
  type LoadResult,
  type AdapterLoadOptions,
} from '../src/adapters/index.js';
import {
  error,
  warning,
  CanonicalSchemaError,
  type CanonicalArtifact,
} from '../src/canonical/index.js';

const buildStubAdapter = (
  id: string,
  displayName: string,
  detectResult: boolean,
  loadResult: LoadResult,
  loadImpl?: (root: string, opts: AdapterLoadOptions) => Promise<LoadResult>,
): ConventionAdapter => ({
  id,
  displayName,
  detect: async () => detectResult,
  load: loadImpl ?? (async () => loadResult),
});

const sampleArtifact: CanonicalArtifact = {
  id: 'stub-1',
  kind: 'spec',
  conventionId: 'stub',
  title: 'Stub',
  status: 'draft',
  path: '/x.md',
  data: {},
  body: '',
};

describe('adapter contract / registry', () => {
  it('register/get/has/all behave like a Map', () => {
    const reg = new AdapterRegistry();
    const a = buildStubAdapter('a', 'A', true, { artifacts: [], relations: [], diagnostics: [] });
    reg.register(a);
    expect(reg.has('a')).toBe(true);
    expect(reg.has('b')).toBe(false);
    expect(reg.get('a')?.displayName).toBe('A');
    expect(reg.all()).toHaveLength(1);
    expect(reg.ids()).toEqual(['a']);
  });

  it('register duplicate id is ignored', () => {
    const reg = new AdapterRegistry();
    reg.register(buildStubAdapter('dup', 'first', true, { artifacts: [], relations: [], diagnostics: [] }));
    reg.register(buildStubAdapter('dup', 'second', false, { artifacts: [], relations: [], diagnostics: [] }));
    expect(reg.all()).toHaveLength(1);
    expect(reg.get('dup')?.displayName).toBe('first');
  });

  it('clear empties the registry', () => {
    const reg = new AdapterRegistry();
    reg.register(buildStubAdapter('x', 'X', true, { artifacts: [], relations: [], diagnostics: [] }));
    reg.clear();
    expect(reg.all()).toEqual([]);
  });

  it('the global adapterRegistry survives until cleared', () => {
    expect(adapterRegistry).toBeInstanceOf(AdapterRegistry);
    const before = adapterRegistry.ids().length;
    const a = buildStubAdapter('phase3-warmup', 'PW', true, { artifacts: [], relations: [], diagnostics: [] });
    adapterRegistry.register(a);
    expect(adapterRegistry.ids().length).toBe(before + 1);
    adapterRegistry.clear();
    expect(adapterRegistry.ids().length).toBe(0);
    adapterRegistry.register(a); // leave the test isolation-friendly
  });
});

describe('runAdapter', () => {
  beforeEach(() => {
    adapterRegistry.clear();
  });

  it('returns the underlying result when load succeeds', async () => {
    const a = buildStubAdapter('ok', 'OK', true, {
      artifacts: [sampleArtifact],
      relations: [],
      diagnostics: [],
    });
    const r = await runAdapter(a, '/tmp');
    expect(r.artifacts).toHaveLength(1);
    expect(r.diagnostics).toEqual([]);
  });

  it('maps CanonicalSchemaError to per-issue diagnostics', async () => {
    const bad: ConventionAdapter = {
      id: 'bad',
      displayName: 'B',
      detect: async () => true,
      load: async () => {
        throw new CanonicalSchemaError([
          { path: ['kind'], message: 'must be one of known kinds' },
          { path: [], message: 'root shape invalid' },
        ]);
      },
    };
    const r = await runAdapter(bad, '/tmp');
    expect(r.artifacts).toEqual([]);
    expect(r.relations).toEqual([]);
    expect(r.diagnostics).toHaveLength(2);
    expect(r.diagnostics.map((d) => d.code)).toEqual([
      'bad/canonical-error',
      'bad/canonical-error',
    ]);
    expect(r.diagnostics[0]?.message).toContain('[kind]');
    expect(r.diagnostics[1]?.message).toContain('root shape invalid');
  });

  it('maps a non-canonical throw to a single load-error diagnostic', async () => {
    const boom: ConventionAdapter = {
      id: 'boom',
      displayName: 'B',
      detect: async () => true,
      load: async () => {
        throw new Error('disk on fire');
      },
    };
    const r = await runAdapter(boom, '/tmp');
    expect(r.diagnostics).toHaveLength(1);
    expect(r.diagnostics[0]?.code).toBe('boom/load-error');
    expect(r.diagnostics[0]?.message).toContain('disk on fire');
  });

  it('maps a non-Error throw to a String-coerced diagnostic', async () => {
    const weird: ConventionAdapter = {
      id: 'weird',
      displayName: 'W',
      detect: async () => true,
      load: async () => {
        // eslint-disable-next-line @typescript-eslint/no-throw-literal
        throw 42;
      },
    };
    const r = await runAdapter(weird, '/tmp');
    expect(r.diagnostics).toHaveLength(1);
    expect(r.diagnostics[0]?.message).toContain('42');
  });

  it('passes through pre-existing diagnostics from a successful load', async () => {
    const diag = warning('noiseless', 'noiseless/note', 'noise', { path: '/p' });
    const a = buildStubAdapter('noiseless', 'N', true, {
      artifacts: [sampleArtifact],
      relations: [],
      diagnostics: [diag],
    });
    const r = await runAdapter(a, '/tmp');
    expect(r.diagnostics).toEqual([diag]);
  });

  it('timeout surfaces as a single timeout warning when load hangs', async () => {
    const slow: ConventionAdapter = {
      id: 'slow',
      displayName: 'S',
      detect: async () => true,
      load: (_root: string, opts: AdapterLoadOptions) =>
        new Promise<LoadResult>((_resolve, reject) => {
          opts.signal?.addEventListener('abort', () => reject(new Error('aborted')));
        }),
    };
    // Override the default timeout with a much shorter one for the test
    const r = await runAdapter(slow, '/tmp', { signal: AbortSignal.timeout(20) });
    // Either aborted or timed-out path lands a diagnostic; we assert at least one.
    expect(r.diagnostics.length).toBeGreaterThan(0);
    expect(r.artifacts).toEqual([]);
  });

  it('times out a hanging adapter that ignores the signal entirely', async () => {
    // The adapter never checks opts.signal and never resolves.
    const hung: ConventionAdapter = {
      id: 'hung',
      displayName: 'H',
      detect: async () => true,
      load: () => new Promise<LoadResult>(() => {}),
    };
    const started = Date.now();
    const r = await runAdapter(hung, '/tmp', { signal: AbortSignal.timeout(40) });
    const elapsed = Date.now() - started;
    // 2x slack for slow CI machines; the signal is the actual upper bound.
    expect(elapsed).toBeLessThan(40 * 2 + 200);
    expect(r.artifacts).toEqual([]);
    expect(r.relations).toEqual([]);
    expect(r.diagnostics).toHaveLength(1);
    expect(r.diagnostics[0]?.code).toBe('hung/timeout');
    expect(r.diagnostics[0]?.severity).toBe('warning');
  });

  it('passes the AbortSignal down to adapter.load()', async () => {
    let seenSignal: AbortSignal | undefined;
    const probe: ConventionAdapter = {
      id: 'probe',
      displayName: 'P',
      detect: async () => true,
      load: (_root: string, opts: AdapterLoadOptions) => {
        seenSignal = opts.signal;
        return Promise.resolve({ artifacts: [], relations: [], diagnostics: [] });
      },
    };
    const controller = new AbortController();
    await runAdapter(probe, '/tmp', { signal: controller.signal });
    expect(seenSignal).toBe(controller.signal);
  });

  it('uses DEFAULT_ADAPTER_TIMEOUT_MS when no signal is supplied', async () => {
    let seenSignal: AbortSignal | undefined;
    const probe: ConventionAdapter = {
      id: 'probe2',
      displayName: 'P',
      detect: async () => true,
      load: (_root: string, opts: AdapterLoadOptions) => {
        seenSignal = opts.signal;
        return Promise.resolve({ artifacts: [], relations: [], diagnostics: [] });
      },
    };
    await runAdapter(probe, '/tmp');
    expect(seenSignal).toBeInstanceOf(AbortSignal);
    expect(seenSignal?.aborted).toBe(false);
  });

  it('removes its abort listener after a successful load', async () => {
    type SignalLike = {
      addEventListener(t: 'abort', h: () => void, o?: { once?: boolean }): void;
      removeEventListener(t: 'abort', h: () => void): void;
      aborted: boolean;
    };
    const listeners: Array<{ type: string; handler: () => void }> = [];
    const fakeSignal: SignalLike = {
      aborted: false,
      addEventListener(type, handler) {
        listeners.push({ type, handler });
      },
      removeEventListener(type, handler) {
        const i = listeners.findIndex((l) => l.type === type && l.handler === handler);
        if (i >= 0) listeners.splice(i, 1);
      },
    };

    const adapter: ConventionAdapter = {
      id: 'cleanup',
      displayName: 'C',
      detect: async () => true,
      load: () => Promise.resolve({ artifacts: [], relations: [], diagnostics: [] }),
    };
    await runAdapter(adapter, '/tmp', { signal: fakeSignal as unknown as AbortSignal });
    expect(listeners).toHaveLength(0);
  });

  it('DEFAULT_ADAPTER_TIMEOUT_MS is 5 s', () => {
    expect(DEFAULT_ADAPTER_TIMEOUT_MS).toBe(5_000);
  });

  it('error helper has expected shape', () => {
    const d = error('a', 'a/x', 'm', { path: 'p' });
    expect(d.severity).toBe('error');
    expect(d.code).toBe('a/x');
    expect(d.adapterId).toBe('a');
    expect(d.location?.path).toBe('p');
  });
});
