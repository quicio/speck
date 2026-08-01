# Proposal: speck multi-convention support

## Why

@quicio/speck v0.1.0 is a single-convention dashboard. It walks up from the
current directory looking for a Stratum-style workspace (a `pnpm-workspace.yaml`
plus `specs/adr/milestones/tasks` directories) and renders an ASCII dashboard over
a fixed discriminated-union of document types (`spec | adr | milestone | task`).
That is exactly right for projects authored in Speck's own frontmatter schema.

Two adjacent conventions now want the same dashboard without forcing a migration:

- **GitHub Spec Kit** — feature specs under `specs/[###-feature-name]/spec.md`
  (User Scenarios with `**Given/When/Then**` acceptance scenarios), `plan.md`,
  `tasks.md`, and `memory/constitution.md`.
- **OpenSpec** — `openspec/changes/<name>/{proposal.md, design.md, tasks.md}`
  plus `specs/<capability>/spec.md` with `### Requirement` / `#### Scenario`
  blocks (`WHEN/THEN/AND`), and `openspec/specs/<capability>/spec.md` as the
  long-lived approved set.

Today, anyone using Spec Kit or OpenSpec would either abandon the dashboard or
duplicate their authoring format. Speck should read each of the three conventions
and visualize all three side-by-side without rewriting source files.

## What Changes

Speck becomes a **read-only multi-convention indexer/validator/visualizer** with
a pluggable adapter architecture:

- A small **canonical artifact model** (a directed graph of `Artifact` nodes and
  typed `Relation` edges) replaces the current rigid four-bucket aggregations.
- Every supported convention ships as an **adapter** that walks one source tree
  and produces canonical artifacts. The current parser/aggregator behavior is
  encapsulated in the `SpeckNativeAdapter`; `GitHubSpecKitAdapter` and
  `OpenSpecAdapter` ship alongside it.
- The CLI auto-detects conventions present in the workspace root and can be
  pinned to a single convention via configuration. A new `--json` flag emits the
  canonical model for downstream tooling (the CLI's primary role remains the
  ASCII dashboard).
- A new **`speck.config.yaml`** file lets a repository declare which conventions
  are in scope, their root paths, and visualizer quirks. The absence of this file
  means "auto-detect".
- **Speck does not write to the source files.** It only reads and renders. The
  existing dashboard logic is preserved by encapsulation, not rewrite.

**Out of scope (deliberately):**

- Editing, migrating, or importing documents between conventions.
- A new frontmatter schema. Speck-native documents continue to use the existing
  v0.1.0 schema and zod validators.
- Multi-root workspaces (multiple workspace roots in one run).
- Speck Kit / OpenSpec CLI subcommands (e.g. `openspec validate`,
  `openspec archive`). Speck only indexes their artifacts.
- A web UI. The dashboard remains ASCII for v0.2.0.


## Capabilities

### New Capabilities

- `canonical-artifact-model`: A neutral, convention-agnostic representation of
  documentation artifacts (a typed graph of `Artifact` and `Relation`), with a
  parser/serializer and a stable schema identifier used by every adapter.
- `convention-adapter-contract`: The interface every adapter implements
  (`id`, `displayName`, `detect(root)`, `load(root, opts)`), plus the contract
  for emitting diagnostics when source documents are unparseable.
- `speck-native-adapter`: The current Speck parsing/aggregating behavior
  (`src/parser.ts`, `src/aggregator.ts`, `src/types.ts`), wrapped as an adapter.
  Spec Kit and OpenSpec-native documents are not recognised.
- `github-spec-kit-adapter`: A new adapter for GitHub Spec Kit. Reads
  `specs/[###-feature-name]/spec.md`, `specs/[###-feature-name]/plan.md`,
  `specs/[###-feature-name]/tasks.md`, and `memory/constitution.md`. Emits
  canonical artifacts with `kind ∈ {spec, plan, tasks, constitution}` and
  derives relations from cross-link scanning.
- `openspec-adapter`: A new adapter for OpenSpec. Reads `openspec/changes/*`
  (with their `specs/<capability>/spec.md`) and `openspec/specs/*`. Emits
  canonical artifacts with `kind ∈ {change, capability-spec, design, tasks,
  proposal}` and the `change → capability → scenario` chain as edges.
- `source-configuration`: A new `speck.config.yaml` schema declaring which
  conventions apply in a workspace, plus auto-detection rules when the config
  file is absent.
- `diagnostics-and-rendering`: A neutral diagnostic model (severity, source
  location, message) and the existing dashboard renderer, retrofitted to read
  the canonical graph instead of the four-bucket aggregation.

### Modified Capabilities

- _(none)_. The public TypeScript API keeps `parseFrontmatter`, `parseAll`,
  `aggregate`, `calculateMilestoneProgress`, and `renderDashboard` for
  backward compatibility. A new `loadCanonical(root, options)` entry point
  is added but the existing exports stay.

## Impact

- `src/parser.ts` — wrapped into a `SpeckNativeAdapter`. The exported
  `parseFrontmatter` and `parseAll` functions are preserved as thin re-exports
  pointing at the adapter so `src/index.ts` still works for current consumers.
- `src/aggregator.ts`, `src/renderer.ts` — unchanged at the source-of-truth
  level for the Speck-native path. The renderer gains a thin pre-processing
  hook that consumes canonical artifacts for non-native conventions.
- `src/types.ts` — gains `Artifact`, `Relation`, `CanonicalGraph`,
  `Diagnostic`, plus the per-adapter `Adapter` interface. The existing
  `Frontmatter` discriminated union stays verbatim.
- `src/cli.ts` — auto-detects applicable conventions (or honours
  `speck.config.yaml`), runs each adapter, merges diagnostics, then hands
  the canonical graph to the renderer. Adds a `--convention=<id>` flag and a
  `--json` output flag.
- `package.json` — adds `yaml` (replacing gray-matter's transitive YAML
  dependency if we can drop it), keeps `zod`. No new transitive deps for
  Spec Kit or OpenSpec — they are pure Markdown reads.
- `tests/` — adds `canonical-artifact-model.test.ts`,
  `speck-native-adapter.test.ts`, `github-spec-kit-adapter.test.ts`,
  `openspec-adapter.test.ts`, `source-configuration.test.ts`, and updated
  `cli.test.ts` golden-output cases for each convention.
- `README.md` — adds a "Conventions" section explaining auto-detection,
  `speck.config.yaml`, and how to pin a single convention. The Speck-native
  section is preserved verbatim.

## Non-goals (re-stated)

- Speck never mutates user documents. No writes, no migrations, no auto-fixes.
- Speck does not aim to enforce Spec Kit's or OpenSpec's full validation rules.
  It only reads what those tools can read, and surfaces diagnostics when a
  document is locally malformed.
- Speck does not replace the Spec Kit CLI or the OpenSpec CLI. Those tools own
  workflow commands (`/spec-kit:tasks`, `/opsx:apply`, etc.). Speck owns
  visualization.
