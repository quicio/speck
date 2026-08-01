/**
 * The canonical graph is the single internal representation every
 * adapter, the resolver, and the renderer see. It is a directed
 * labeled multigraph of `CanonicalArtifact` nodes and `Relation`
 * edges, plus the diagnostics that surfaced while building it.
 *
 * `GraphBuilder` is intentionally minimal. It owns no business logic;
 * adapters push artifacts and edges, then call `integrityCheck` before
 * handing the graph to the renderer. The builder does NOT mutate
 * already-added artifacts (`Object.freeze` on the public read API).
 */
import type { CanonicalArtifact, Relation } from './artifact.js';
import { compareDiagnostics, error, type Diagnostic } from './diagnostics.js';

export interface CanonicalGraph {
  readonly artifacts: ReadonlyArray<CanonicalArtifact>;
  readonly relations: ReadonlyArray<Relation>;
  readonly diagnostics: ReadonlyArray<Diagnostic>;
}

/**
 * Mutable builder produced by `createGraphBuilder` and consumed by
 * `finalize`. Held internally; consumers see only the frozen graph.
 */
export interface GraphBuilder {
  addArtifact(artifact: CanonicalArtifact): void;
  addRelation(relation: Relation): void;
  addDiagnostic(diagnostic: Diagnostic): void;
  /** Run integrity checks; returns diagnostics that the graph should keep. */
  integrityCheck(adapterId: string): ReadonlyArray<Diagnostic>;
  /** Returns a frozen `CanonicalGraph`. Validates duplicate ids and freezes inputs. */
  finalize(): CanonicalGraph;
}

export function createGraphBuilder(): GraphBuilder {
  const artifacts: CanonicalArtifact[] = [];
  const relations: Relation[] = [];
  const diagnostics: Diagnostic[] = [];
  const ids = new Set<string>();
  // We track the artifact -> id-> set of kinds to detect two artifacts
  // sharing an id across adapters (a hard error today).
  const kindById = new Map<string, string>();

  function freeze<T>(arr: T[]): ReadonlyArray<T> {
    Object.freeze(arr);
    return arr;
  }

  function addArtifact(a: CanonicalArtifact): void {
    if (ids.has(a.id)) {
      diagnostics.push(
        error(
          'canonical',
          'canonical/duplicate-id',
          `Duplicate artifact id '${a.id}' (existing kind: ${kindById.get(a.id) ?? 'unknown'}, new kind: ${a.kind})`,
        ),
      );
      return;
    }
    ids.add(a.id);
    kindById.set(a.id, a.kind);
    artifacts.push(a);
  }

  function addRelation(r: Relation): void {
    relations.push(r);
  }

  function addDiagnostic(d: Diagnostic): void {
    diagnostics.push(d);
  }

  function integrityCheck(adapterId: string): ReadonlyArray<Diagnostic> {
    const out: Diagnostic[] = [];
    const idSet = new Set(artifacts.map((a) => a.id));
    const seenRel = new Set<string>();
    for (const r of relations) {
      // Missing endpoints
      if (!idSet.has(r.from)) {
        out.push(
          error(
            adapterId,
            'dangling-edge',
            `Relation of kind '${r.kind}' references unknown source id '${r.from}'`,
          ),
        );
      }
      if (!idSet.has(r.to)) {
        out.push(
          error(
            adapterId,
            'dangling-edge',
            `Relation of kind '${r.kind}' references unknown target id '${r.to}'`,
          ),
        );
      }
      // Self-loops on kind 'parent-of' and 'supersedes' are forbidden.
      if (r.from === r.to && (r.kind === 'parent-of' || r.kind === 'supersedes')) {
        out.push(
          error(
            adapterId,
            'self-loop-forbidden',
            `Relation of kind '${r.kind}' cannot be self-referential on id '${r.from}'`,
          ),
        );
      }
      // Deterministic duplicate detection (from+to+kind).
      const key = `${r.kind}|${r.from}|${r.to}`;
      if (seenRel.has(key)) {
        out.push(
          error(
            adapterId,
            'duplicate-edge',
            `Duplicate relation ${key}`,
          ),
        );
      } else {
        seenRel.add(key);
      }
    }
    return out;
  }

  function finalize(): CanonicalGraph {
    const allDiagnostics = diagnostics.slice().sort(compareDiagnostics);
    return {
      artifacts: freeze(artifacts),
      relations: freeze(relations),
      diagnostics: freeze(allDiagnostics),
    };
  }

  return {
    addArtifact,
    addRelation,
    addDiagnostic,
    integrityCheck,
    finalize,
  };
}

/**
 * Merge two frozen graphs into a new one. Duplicate ids or relations
 * produce a `Diagnostic` on the merged graph instead of throwing.
 */
export function mergeGraphs(
  graphs: ReadonlyArray<CanonicalGraph>,
  adapterId = 'resolver',
): CanonicalGraph {
  const builder = createGraphBuilder();
  for (const g of graphs) {
    for (const a of g.artifacts) builder.addArtifact(a);
    for (const r of g.relations) builder.addRelation(r);
    for (const d of g.diagnostics) builder.addDiagnostic(d);
  }
  const integrityDiags = builder.integrityCheck(adapterId);
  for (const d of integrityDiags) builder.addDiagnostic(d);
  return builder.finalize();
}

/** Look up an artifact by id within a graph. Returns undefined when missing. */
export function findArtifactById(
  graph: CanonicalGraph,
  id: string,
): CanonicalArtifact | undefined {
  return graph.artifacts.find((a) => a.id === id);
}

/** Convenience: pull the artifacts of a given kind. */
export function artifactsOfKind(
  graph: CanonicalGraph,
  kind: CanonicalArtifact['kind'],
): ReadonlyArray<CanonicalArtifact> {
  return graph.artifacts.filter((a) => a.kind === kind);
}

/** Convenience: pull the artifacts for one convention. */
export function artifactsOfConvention(
  graph: CanonicalGraph,
  conventionId: string,
): ReadonlyArray<CanonicalArtifact> {
  return graph.artifacts.filter((a) => a.conventionId === conventionId);
}
