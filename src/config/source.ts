/**
 * Source configuration.
 *
 * Speck reads `speck.config.yaml` from the workspace root to decide
 * which conventions apply. When the file is absent, `resolveAdapters`
 * falls back to running every registered adapter's `detect()`. The
 * `SPECK_CONFIG_PATH` env variable overrides the config path.
 *
 * The schema is intentionally small; we do not try to model every
 * conceivable knob. Adding new fields is a small change; renaming is
 * a breaking change.
 */
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { load } from 'js-yaml';
import { z } from 'zod';
import {
  error as diagError,
  type Diagnostic,
} from '../canonical/index.js';
import {
  adapterRegistry,
  type ConventionAdapter,
} from '../adapters/contract.js';

const conventionEntrySchema = z.object({
  id: z.string().min(1),
  enabled: z.boolean().optional(),
  paths: z
    .object({
      root: z.string().optional(),
    })
    .optional(),
});

const sourceConfigSchema = z.object({
  conventions: z.array(conventionEntrySchema).optional(),
  output: z
    .object({
      json: z.boolean().optional(),
      asciiColor: z.boolean().optional(),
    })
    .optional(),
});

export type ConventionEntry = z.infer<typeof conventionEntrySchema>;
export type SourceConfig = z.infer<typeof sourceConfigSchema>;

export interface LoadConfigResult {
  config: SourceConfig | null;
  configPath: string | null;
  diagnostics: ReadonlyArray<Diagnostic>;
}

const DEFAULT_CONFIG_NAME = 'speck.config.yaml';

/** Read a config file. Returns null when not present. Throws on read error other than ENOENT. */
async function tryReadConfig(path: string): Promise<string | null> {
  try {
    return await readFile(path, 'utf-8');
  } catch (err) {
    const code = (err as { code?: string }).code;
    if (code === 'ENOENT') return null;
    throw err;
  }
}

export async function loadConfig(
  root: string,
  options: { configPath?: string; envPath?: string } = {},
): Promise<LoadConfigResult> {
  // biome-ignore lint/complexity/useLiteralKeys: env var keys must be strings.
  const envVar = (process.env as Record<string, string | undefined>)['SPECK_CONFIG_PATH'];
  const envPath = options.envPath ?? envVar;
  const configPath = options.configPath ?? envPath ?? join(root, DEFAULT_CONFIG_NAME);
  const raw = await tryReadConfig(configPath);
  if (raw === null) {
    return { config: null, configPath: null, diagnostics: [] };
  }
  try {
    const parsed = load(raw);
    const result = sourceConfigSchema.safeParse(parsed);
    if (!result.success) {
      const diags: Diagnostic[] = [
        diagError(
          'config',
          'config/invalid-yaml',
          `speck.config.yaml validation failed: ${result.error.issues[0]?.message ?? 'unknown'}`,
        ),
      ];
      return { config: null, configPath, diagnostics: diags };
    }
    return { config: result.data, configPath, diagnostics: [] };
  } catch (err) {
    const diags: Diagnostic[] = [
      diagError(
        'config',
        'config/invalid-yaml',
        `Failed to parse speck.config.yaml: ${err instanceof Error ? err.message : String(err)}`,
      ),
    ];
    return { config: null, configPath, diagnostics: diags };
  }
}

export interface ResolveOptions {
  /** CLI override; when set, restricts detection to exactly one adapter. */
  cliFlag?: string | undefined;
  /** Pre-computed detection results, useful for tests. */
  detectResults?: Record<string, boolean>;
}

/**
 * Determine which adapter ids to load, given an optional config file
 * and an optional CLI flag. Pure decision logic; does no I/O beyond
 * the supplied `detectResults`.
 */
export function resolveAdapterIds(
  config: SourceConfig | null,
  detected: ReadonlyArray<string>,
  opts: ResolveOptions = {},
): { ids: ReadonlyArray<string>; diagnostics: ReadonlyArray<Diagnostic> } {
  const diags: Diagnostic[] = [];
  // CLI flag wins.
  if (opts.cliFlag) {
    if (!adapterRegistry.has(opts.cliFlag)) {
      diags.push(
        diagError('config', 'config/unknown-convention', `Unknown convention id '${opts.cliFlag}'`),
      );
      return { ids: [], diagnostics: diags };
    }
    return { ids: [opts.cliFlag], diagnostics: diags };
  }

  // No config: every detected adapter runs.
  if (config === null) {
    return { ids: detected, diagnostics: diags };
  }

  // Config present: filter detected adapters through the config.
  const entries = config.conventions ?? [];
  const disabled = new Set(entries.filter((e) => e.enabled === false).map((e) => e.id));
  const detectedButDisabled = detected.filter((id) => disabled.has(id));
  for (const id of detectedButDisabled) {
    diags.push(
      diagError(
        'config',
        'config/disabled-by-config',
        `Adapter '${id}' is disabled by speck.config.yaml but detected`,
      ),
    );
  }
  // Validations: warn on unknown convention ids in config.
  const known = new Set(adapterRegistry.ids());
  for (const e of entries) {
    if (!known.has(e.id)) {
      diags.push(
        diagError(
          'config',
          'config/unknown-convention',
          `speck.config.yaml references unknown convention '${e.id}'`,
        ),
      );
    }
  }
  // In scope = detected AND not disabled.
  const inScope = detected.filter((id) => !disabled.has(id));
  return { ids: inScope, diagnostics: diags };
}

/**
 * Convenience: detect every registered adapter against `root` and
 * pass through to `resolveAdapterIds`. Used by the CLI.
 */
export async function detectAllRegistered(root: string): Promise<ReadonlyArray<string>> {
  const detected: string[] = [];
  for (const a of adapterRegistry.all()) {
    try {
      if (await a.detect(root, {})) detected.push(a.id);
    } catch {
      // Detection errors are best-effort; the resolver will surface failures when load() is called.
    }
  }
  return detected;
}

export function resolveAndDetectAll(
  config: SourceConfig | null,
  root: string,
  cliFlag: string | undefined,
): Promise<{ ids: ReadonlyArray<string>; diagnostics: ReadonlyArray<Diagnostic> }> {
  return detectAllRegistered(root).then((detected) => resolveAdapterIds(config, detected, { cliFlag }));
}
