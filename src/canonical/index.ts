/**
 * Public surface of `src/canonical/`. Re-exports every type and
 * helper that downstream modules (adapters, config, resolver,
 * renderer, CLI) need.
 */
export type {
  CanonicalArtifact,
  Relation,
  ArtifactKind,
  RelationKind,
  DerivedCategory,
} from './artifact.js';
export {
  ARTIFACT_KINDS,
  RELATION_KINDS,
  VISUAL_CATEGORIES,
  artifactSchema,
  relationSchema,
  parseCanonical,
  parseRelation,
  adapterError,
  failCanonical,
} from './artifact.js';

export type {
  Diagnostic,
  DiagnosticSeverity,
  SourceLocation,
} from './diagnostics.js';
export {
  SEVERITY_RANK,
  compareDiagnostics,
  error,
  warning,
  info,
  CanonicalSchemaError,
} from './diagnostics.js';

export type {
  CanonicalGraph,
  GraphBuilder,
} from './graph.js';
export {
  createGraphBuilder,
  mergeGraphs,
  findArtifactById,
  artifactsOfKind,
  artifactsOfConvention,
} from './graph.js';
