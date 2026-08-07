/**
 * The adapter contract.
 *
 * `ConventionAdapter` is the only thing speck's core knows about a
 * convention. Built-in adapters register themselves into the singleton
 * `AdapterRegistry` at module-load time; the resolver looks them up by
 * `id` and calls `detect()` + `load()`.
 *
 * `detect()` must be cheap: it should stat or list directories and
 * never read file bodies. `load()` walks the workspace and returns
 * a `LoadResult` even when individual files fail; per-file errors
 * become `Diagnostic` entries, never exceptions.
 *
 * Timeouts are honored via the `AbortSignal` carried by
 * `AdapterLoadOptions`. Adapters that finish partial work before the
 * signal aborts emit the partial result plus a single
 * `<adapterId>/timeout` warning.
 */
import type {
  CanonicalArtifact,
  Relation,
  Diagnostic,
} from '../canonical/index.js';
import { CanonicalSchemaError, error, warning } from '../canonical/index.js';

export interface AdapterLoadOptions {
  /** Per-adapter configuration from `speck.config.yaml`. */
  config?: Record<string, unknown>;
  /** Used to cancel a load in flight. Default timeout: 5 s. */
  signal?: AbortSignal;
}

export interface DetectContext {
  /** Free-form probe data the resolver already computed (e.g. existing directory entries). */
  alreadyStat?: ReadonlyMap<string, boolean>;
}

export interface LoadResult {
  artifacts: ReadonlyArray<CanonicalArtifact>;
  relations: ReadonlyArray<Relation>;
  diagnostics: ReadonlyArray<Diagnostic>;
}

export interface ConventionAdapter {
  readonly id: string;
  readonly displayName: string;
  detect(root: string, ctx: DetectContext): Promise<boolean>;
  load(root: string, opts: AdapterLoadOptions): Promise<LoadResult>;
}

/** Default timeout applied when `opts.signal` is not provided. */
export const DEFAULT_ADAPTER_TIMEOUT_MS = 5_000;

/**
 * Run an adapter with a timeout and convert thrown errors into
 * Diagnostics. The function always resolves to a `LoadResult`; it
 * never throws for per-adapter errors.
 *
 * Mechanism:
 *  1. Build an effective `AbortSignal` (caller's signal, otherwise
 *     `AbortSignal.timeout(DEFAULT_ADAPTER_TIMEOUT_MS)`).
 *  2. Pass it down via `AdapterLoadOptions` so cooperative adapters
 *     can short-circuit at any checkpoint.
 *  3. Race `adapter.load()` against a signal-driven rejection so a
 *     hung adapter that never checks the signal still resolves to
 *     the documented timeout `LoadResult` instead of blocking forever.
 */
export async function runAdapter(
  adapter: ConventionAdapter,
  root: string,
  opts: AdapterLoadOptions = {},
): Promise<LoadResult> {
  const timeoutMs = DEFAULT_ADAPTER_TIMEOUT_MS;
  const signal = opts.signal ?? AbortSignal.timeout(timeoutMs);
  const optsWithSignal: AdapterLoadOptions = { ...opts, signal };

  let onAbort: (() => void) | undefined;
  const abortPromise = new Promise<never>((_, reject) => {
    if (signal.aborted) {
      reject(signal.reason ?? new Error('aborted'));
      return;
    }
    onAbort = () => reject(signal.reason ?? new Error('aborted'));
    signal.addEventListener('abort', onAbort, { once: true });
  });

  try {
    const result = await Promise.race([
      adapter.load(root, optsWithSignal),
      abortPromise,
    ]);
    return result;
  } catch (err) {
    if (err instanceof CanonicalSchemaError) {
      const adapterDiagnostics = err.issues.map<Diagnostic>((i) =>
        error(
          adapter.id,
          `${adapter.id}/canonical-error`,
          `[${i.path.join('.') || '<root>'}] ${i.message}`,
        ),
      );
      return { artifacts: [], relations: [], diagnostics: adapterDiagnostics };
    }
    if (signal.aborted) {
      return {
        artifacts: [],
        relations: [],
        diagnostics: [
          warning(adapter.id, `${adapter.id}/timeout`, `Adapter '${adapter.id}' timed out after ${timeoutMs} ms`),
        ],
      };
    }
    const message = err instanceof Error ? err.message : String(err);
    return {
      artifacts: [],
      relations: [],
      diagnostics: [error(adapter.id, `${adapter.id}/load-error`, `Adapter threw: ${message}`)],
    };
  } finally {
    if (onAbort) signal.removeEventListener('abort', onAbort);
  }
}

/**
 * Singleton registry. Adapters call `register(new MyAdapter())` at
 * import time. The registry never duplicates; registering a second
 * adapter with the same id is a no-op and logs to stderr.
 */
export class AdapterRegistry {
  private readonly adapters = new Map<string, ConventionAdapter>();

  register(adapter: ConventionAdapter): void {
    if (this.adapters.has(adapter.id)) {
      // eslint-disable-next-line no-console
      console.warn(`AdapterRegistry: ignoring duplicate id '${adapter.id}'`);
      return;
    }
    this.adapters.set(adapter.id, adapter);
  }

  get(id: string): ConventionAdapter | undefined {
    return this.adapters.get(id);
  }

  has(id: string): boolean {
    return this.adapters.has(id);
  }

  all(): ReadonlyArray<ConventionAdapter> {
    return Array.from(this.adapters.values());
  }

  ids(): ReadonlyArray<string> {
    return Array.from(this.adapters.keys());
  }

  clear(): void {
    this.adapters.clear();
  }
}

/** Process-wide adapter registry. Tests can `clear()` it between cases. */
export const adapterRegistry = new AdapterRegistry();

/** Convenience: register an adapter and assert it shows up in `all()` ids. */
export function ensureRegistered(adapter: ConventionAdapter): ConventionAdapter {
  adapterRegistry.register(adapter);
  if (!adapterRegistry.has(adapter.id)) {
    throw new Error(`Adapter '${adapter.id}' failed to register`);
  }
  return adapter;
}
