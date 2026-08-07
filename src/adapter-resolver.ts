/**
 * The adapter resolver.
 *
 * Given a workspace root, an optional SourceConfig, and an optional
 * CLI convention flag, `resolveAndLoad` runs every in-scope adapter
 * (in adapter id order) and produces a single frozen CanonicalGraph
 * merged across conventions.
 *
 * This is the single entry point the CLI uses. Tests can also call it
 * directly via `resolveAndLoad(root, config, cliFlag)`.
 */
import {
  compareDiagnostics,
  mergeGraphs,
  type CanonicalArtifact,
  type CanonicalGraph,
  type Relation,
  type Diagnostic,
} from './canonical/index.js';
import {
  runAdapter,
  adapterRegistry,
  type LoadResult,
} from './adapters/contract.js';
import './adapters/index.js'; // ensure the registry is populated.
import {
  loadConfig,
  detectAllRegistered,
  resolveAdapterIds,
  type SourceConfig,
} from './config/source.js';

export interface ResolveAndLoadOptions {
  /** Pre-loaded source config; if absent, loadConfig() runs. May be null
   *  (representing "loaded but empty"); consumers should treat both `undefined`
   *  and `null` as "no config". */
  config?: SourceConfig | null | undefined;
  /** CLI flag override. */
  cliFlag?: string | undefined;
  /** Forwarded to every adapter via `AdapterLoadOptions.signal`.
   *  When the signal aborts, hung adapters resolve to a timeout
   *  `LoadResult` instead of blocking the CLI indefinitely. */
  signal?: AbortSignal;
}

export async function resolveAndLoad(
  root: string,
  options: ResolveAndLoadOptions = {},
): Promise<CanonicalGraph> {
  const config = options.config ?? (await loadConfig(root)).config;
  const detected = await detectAllRegistered(root);
  const { ids, diagnostics: resolveDiags } = resolveAdapterIds(
    config,
    detected,
    { cliFlag: options.cliFlag },
  );

  const perAdapterResults: CanonicalGraph[] = [];
  for (const id of ids) {
    const adapter = adapterRegistry.get(id);
    if (!adapter) continue;
    const adapterOpts: { signal?: AbortSignal } = {};
    if (options.signal) adapterOpts.signal = options.signal;
    const result = await runAdapter(adapter, root, adapterOpts);
    perAdapterResults.push(toGraph(result, adapter.id));
  }

  let merged: CanonicalGraph = perAdapterResults.length > 0
    ? mergeGraphs(perAdapterResults, 'resolver')
    : emptyGraph();

  if (resolveDiags.length > 0) {
    merged = appendDiagnostics(merged, resolveDiags);
  }
  // Deterministic ordering after merge.
  return {
    artifacts: sortArtifacts(merged.artifacts),
    relations: sortRelations(merged.relations),
    diagnostics: merged.diagnostics.slice().sort(compareDiagnostics),
  };
}

function emptyGraph(): CanonicalGraph {
  return {
    artifacts: Object.freeze([]) as ReadonlyArray<CanonicalArtifact>,
    relations: Object.freeze([]) as ReadonlyArray<Relation>,
    diagnostics: Object.freeze([]) as ReadonlyArray<Diagnostic>,
  };
}

function toGraph(result: LoadResult, adapterId: string): CanonicalGraph {
  return {
    artifacts: result.artifacts,
    relations: result.relations,
    diagnostics: result.diagnostics,
  };
}

function appendDiagnostics(graph: CanonicalGraph, extra: ReadonlyArray<Diagnostic>): CanonicalGraph {
  const all = graph.diagnostics.slice().concat(extra);
  return {
    artifacts: graph.artifacts,
    relations: graph.relations,
    diagnostics: Object.freeze(all) as ReadonlyArray<Diagnostic>,
  };
}

function sortArtifacts(arr: ReadonlyArray<CanonicalArtifact>): ReadonlyArray<CanonicalArtifact> {
  return arr
    .slice()
    .sort((a, b) => {
      const c = a.conventionId.localeCompare(b.conventionId);
      if (c !== 0) return c;
      const k = a.kind.localeCompare(b.kind);
      if (k !== 0) return k;
      return a.id.localeCompare(b.id);
    });
}

function sortRelations(arr: ReadonlyArray<Relation>): ReadonlyArray<Relation> {
  return arr
    .slice()
    .sort((a, b) => {
      const f = a.from.localeCompare(b.from);
      if (f !== 0) return f;
      const t = a.to.localeCompare(b.to);
      if (t !== 0) return t;
      return a.kind.localeCompare(b.kind);
    });
}
