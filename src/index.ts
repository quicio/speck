export {
  parseFrontmatter,
  parseAll,
} from "./parser.js";
export {
  aggregate,
  calculateMilestoneProgress,
} from "./aggregator.js";
export {
  renderDashboard,
  renderCanonicalGraph,
} from "./renderer.js";
export { resolveAndLoad } from "./adapter-resolver.js";
export {
  adapterRegistry,
  runAdapter,
  type ConventionAdapter,
  type LoadResult,
} from "./adapters/index.js";
export {
  loadConfig,
  resolveAdapterIds,
  type SourceConfig,
} from "./config/source.js";
export type {
  Aggregated,
  MilestoneGroup,
} from "./aggregator.js";
export type {
  ParsedDoc,
  Frontmatter,
  DocType,
} from "./types.js";
export type {
  CanonicalArtifact,
  Relation,
  Diagnostic,
  CanonicalGraph,
  ArtifactKind,
  RelationKind,
} from "./canonical/index.js";
