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

// Side-effect imports: each adapter auto-registers itself in the
// global registry at module-load time. Importing them here makes the
// barrel the single entry point CLI / resolvers should depend on,
// so adapters are guaranteed to be registered before the registry is
// consulted. The `void` calls satisfy noUnusedLocals without affecting
// anything.
import './speck-native.js';
import './github-spec-kit.js';
import './openspec.js';
void /* always-on registration */ 0;
