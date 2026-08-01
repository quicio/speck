import { describe, it, expect, beforeEach } from 'vitest';
import { writeFile, mkdir, rm } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  loadConfig,
  resolveAdapterIds,
  resolveAndDetectAll,
  type SourceConfig,
} from '../src/config/source.js';
// Side-effect import: ensures built-in adapters are registered.
import '../src/adapters/index.js';
import { adapterRegistry } from '../src/adapters/contract.js';

const HERE = dirname(fileURLToPath(import.meta.url));
const TMP_ROOT = resolve(HERE, 'fixtures/_tmp_config');

describe('loadConfig', () => {
  beforeEach(async () => {
    await rm(TMP_ROOT, { recursive: true, force: true });
    await mkdir(TMP_ROOT, { recursive: true });
  });

  it('returns null when no config file is present', async () => {
    const r = await loadConfig(TMP_ROOT);
    expect(r.config).toBeNull();
    expect(r.configPath).toBeNull();
    expect(r.diagnostics).toEqual([]);
  });

  it('parses a minimal valid config', async () => {
    await writeFile(
      join(TMP_ROOT, 'speck.config.yaml'),
      'conventions:\n  - id: speck-native\n    enabled: true\n',
    );
    const r = await loadConfig(TMP_ROOT);
    expect(r.configPath).toBe(join(TMP_ROOT, 'speck.config.yaml'));
    expect(r.config?.conventions?.[0]?.id).toBe('speck-native');
    expect(r.config?.conventions?.[0]?.enabled).toBe(true);
  });

  it('SPECK_CONFIG_PATH overrides the default path', async () => {
    const altPath = join(TMP_ROOT, 'alt-config.yaml');
    await writeFile(altPath, 'output:\n  json: true\n');
    const r = await loadConfig(TMP_ROOT, { envPath: altPath });
    expect(r.config?.output?.json).toBe(true);
  });

  it('emits config/invalid-yaml on malformed YAML', async () => {
    await writeFile(join(TMP_ROOT, 'speck.config.yaml'), ':::not_yaml');
    const r = await loadConfig(TMP_ROOT);
    expect(r.config).toBeNull();
    expect(r.diagnostics.map((d) => d.code)).toContain('config/invalid-yaml');
  });

  it('emits config/invalid-yaml on schema mismatch', async () => {
    await writeFile(join(TMP_ROOT, 'speck.config.yaml'), 'output:\n  json: "yes please"\n');
    const r = await loadConfig(TMP_ROOT);
    expect(r.config).toBeNull();
    expect(r.diagnostics.map((d) => d.code)).toContain('config/invalid-yaml');
  });
});

describe('resolveAdapterIds', () => {
  it('cliFlag restricts to a single adapter when valid', () => {
    const r = resolveAdapterIds(null, ['speck-native', 'openspec'], { cliFlag: 'openspec' });
    expect(r.ids).toEqual(['openspec']);
    expect(r.diagnostics).toEqual([]);
  });

  it('cliFlag rejects unknown ids with config/unknown-convention', () => {
    const r = resolveAdapterIds(null, [], { cliFlag: 'unknown' });
    expect(r.ids).toEqual([]);
    expect(r.diagnostics.map((d) => d.code)).toContain('config/unknown-convention');
  });

  it('no-config falls back to every detected adapter', () => {
    const r = resolveAdapterIds(null, ['speck-native', 'openspec']);
    expect(new Set(r.ids)).toEqual(new Set(['speck-native', 'openspec']));
  });

  it('config disables a detected adapter and emits disabled-by-config', () => {
    const cfg: SourceConfig = { conventions: [{ id: 'openspec', enabled: false }] };
    const r = resolveAdapterIds(cfg, ['speck-native', 'openspec']);
    expect(r.ids).toEqual(['speck-native']);
    expect(r.diagnostics.map((d) => d.code)).toContain('config/disabled-by-config');
  });

  it('config with unknown convention id surfaces a warning', () => {
    const cfg: SourceConfig = { conventions: [{ id: 'bogus-adapter' }] };
    const r = resolveAdapterIds(cfg, ['speck-native']);
    expect(r.diagnostics.map((d) => d.code)).toContain('config/unknown-convention');
  });
});

describe('resolveAndDetectAll integration', () => {
  it('returns no ids when no adapters detect and no config', async () => {
    const r = await resolveAndDetectAll(null, '/tmp', undefined);
    expect(r.ids).toEqual([]);
  });

  it('lists speck-native when its layout is present', async () => {
    const ws = resolve(HERE, 'fixtures/speck-native-workspace');
    const r = await resolveAndDetectAll(null, ws, undefined);
    expect(r.ids).toContain('speck-native');
  });
});

describe('adapterRegistry global state', () => {
  it('has the three built-ins registered by the time we load', () => {
    const ids = adapterRegistry.ids();
    expect(ids).toContain('speck-native');
    expect(ids).toContain('github-spec-kit');
    expect(ids).toContain('openspec');
  });
});
