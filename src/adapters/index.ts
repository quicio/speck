/**
 * Public adapter surface. The registry and `runAdapter` are the only
 * pieces core code (resolver, CLI) depends on. Adapter
 * implementations (Phase 3+) add their own files and re-export from
 * here so the CLI can `import './adapters/index.js'` and have
 * `adapterRegistry.all()` already populated.
 */
export type {
  AdapterLoadOptions,
  ConventionAdapter,
  DetectContext,
  LoadResult,
} from './contract.js';
export {
  AdapterRegistry,
  adapterRegistry,
  ensureRegistered,
  runAdapter,
  DEFAULT_ADAPTER_TIMEOUT_MS,
} from './contract.js';
