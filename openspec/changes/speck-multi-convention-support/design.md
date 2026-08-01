# Design: speck multi-convention support

> This document describes the technical design for the change proposed in
> `proposal.md`. It is written for an implementer (human or agent) and
> commits to concrete file paths and public exports.

## Goals and Non-Goals (recap)

- **Read-only**. Speck parses conventions; it does not rewrite user files.
- **Backward compatible**. v0.1.0 consumers (`parseFrontmatter`,
  `parseAll`, `aggregate`, `calculateMilestoneProgress`, `renderDashboard`)
  keep working with the same signatures.
- **Convention-neutral**. New conventions plug in via the same adapter
  contract; no `if (convention === 'speck-native')` branches in core code.
- **No abstractions beyond the need**. The renderer does not become a
  generic templating engine; it gets two new inputs (a canonical graph and
  an adapter hint) and is otherwise unchanged.

## Architecture Overview

```
                 speck.config.yaml (optional)
                          │
                          ▼
                   ConventionResolver
                          │
        ┌─────────────────┼─────────────────┐
        ▼                 ▼                 ▼
SpeckNativeAdapter  GitHubSpecKitAdapter  OpenSpecAdapter
        │                 │                 │
        └────────┬────────┴────────┬────────┘
                 ▼                 ▼
              Artifact[]     Diagnostic[]
                 │                 │
                 └────────┬────────┘
                          ▼
                    GraphBuilder  ── builds CanonicalGraph (artifacts + edges)
                          │
                          ▼
                   DashboardRenderer (existing, retrofitted)
                          │
                          ▼
                  ASCII output / --json
```

The CLI runs `ConventionResolver` against the workspace root. Each enabled
adapter returns `Artifact[]` and `Diagnostic[]`. `GraphBuilder` derives the
edges (parent/child, requires, satisfies, supersedes) by inspecting adapter
hints and explicit relations inside the documents. The renderer consumes the
merged canonical graph.

## Module Map (target tree)

```
src/
├── adapters/
│   ├── contract.ts        # Adapter interface, Diagnostic, SourceLocation
│   ├── speck-native.ts    # current parser + aggregator wrapped
│   ├── github-spec-kit.ts # new
│   └── openspec.ts        # new
├── canonical/
│   ├── artifact.ts        # CanonicalArtifact, ArtifactKind enum, EdgeKind enum
│   ├── graph.ts           # CanonicalGraph, GraphBuilder, lookup helpers
│   └── diagnostics.ts      # Diagnostic model, severity helpers
├── config/
│   └── source.ts          # speck.config.yaml schema, auto-detect logic
├── adapter-resolver.ts    # resolves + runs adapters, merges diagnostics
├── parser.ts              # thin re-exports over speck-native adapter (compat)
├── aggregator.ts          # unchanged for v0.2.0
├── renderer.ts            # unchanged for v0.2.0 + canonical-graph entry point
├── types.ts               # existing frontmatter types + new canonical types
├── index.ts               # public API surface
└── cli.ts                 # CLI with auto-detect, --convention, --json flags
```

Compatibility note: `src/index.ts` keeps exporting the v0.1.0 symbols. New
exports are added alongside them.


## The Canonical Artifact Model

`src/canonical/artifact.ts` defines the single internal shape every adapter
produces. A canonical `Artifact` is:

```ts
export type ArtifactKind =
  // Speck-native vocabulary (kept for direct compatibility)
  | 'spec' | 'adr' | 'milestone' | 'task'
  // GitHub Spec Kit vocabulary
  | 'spec-kit-feature-spec' | 'spec-kit-plan' | 'spec-kit-tasks' | 'spec-kit-constitution'
  // OpenSpec vocabulary
  | 'openspec-change' | 'openspec-capability' | 'openspec-requirement-set' | 'openspec-scenario'
  // Universal
  | 'external-code-ref';        // a non-doc reference (e.g. code/test target)

export interface CanonicalArtifact {
  id: string;                   // adapter-unique, stable across runs
  kind: ArtifactKind;            // see enum
  conventionId: string;          // e.g. "speck-native", "github-spec-kit", "openspec"
  title: string;
  status: string;                // native status string preserved as-is
  // Category is derived, not authoritative; adapters MAY set it.
  derivedCategory?: 'spec' | 'adr' | 'milestone' | 'task' | 'other';
  path: string;                  // absolute path to the source file
  href?: string;                 // optional deep-link (for HTML output; unused in v0.2.0)
  data: Readonly<Record<string, unknown>>;  // adapter-specific raw frontmatter
  body: string;                 // markdown body, untouched
  implProgress?: number;         // 0..100 if the convention has the concept; undefined otherwise
}

export type RelationKind =
  | 'parent-of'              // milestone contains spec (Speck-native)
  | 'requires'               // plan requires spec (Spec Kit)
  | 'realizes'               // tasks realize feature spec (Spec Kit / OpenSpec)
  | 'groups'                 // change groups capability (OpenSpec)
  | 'supersedes'             // change supersedes change (OpenSpec archive chain)
  | 'related'                // generic bidirectional relation (Speck-native `related:`)
  | 'satisfies';             // capability satisfies code/test target

export interface Relation {
  from: string;                 // artifact.id
  to: string;
  kind: RelationKind;
}

export interface CanonicalGraph {
  artifacts: ReadonlyArray<CanonicalArtifact>;
  relations: ReadonlyArray<Relation>;
  diagnostics: ReadonlyArray<Diagnostic>;
}
```

Decisions encoded above:

1. **No abstract base class for artifacts.** A tagged-union TypeScript type
   is enough; `kind` is the discriminant. Adapter-specific data goes in
   `data: Record<string, unknown>` and is read only inside the adapter that
   produced it. Cross-adapter consumers only see the canonical fields.
2. **Native status is preserved**. A Speck `status: stable` and an OpenSpec
   `## ADDED Requirements` produce different "status" semantics — we do not
   collapse them at parse time. The dashboard derives a visual category
   (`derivedCategory`) but the original status string is exposed verbatim.
3. **Edges are explicit, not inferred from filenames.** Each adapter decides
   which edges it emits. The `GraphBuilder` only checks edge integrity
   (both endpoints exist in the same graph).

## The Adapter Contract

`src/adapters/contract.ts`:

```ts
export interface SourceLocation {
  path: string;
  line?: number;
  column?: number;
}

export type DiagnosticSeverity = 'error' | 'warning' | 'info';

export interface Diagnostic {
  severity: DiagnosticSeverity;
  code: string;                 // e.g. "speck-native/invalid-status"
  message: string;
  location?: SourceLocation;
  adapterId: string;            // which adapter emitted it
}

export interface AdapterLoadOptions {
  config?: SourceConfig;        // user-declared settings for this adapter
  signal?: AbortSignal;
}

export interface ConventionAdapter {
  readonly id: string;          // "speck-native", "github-spec-kit", "openspec"
  readonly displayName: string;
  /** Cheap probe: does this convention have any files in `root`? */
  detect(root: string, ctx: DetectContext): Promise<boolean>;
  /** Walk `root`, produce artifacts and diagnostics. */
  load(root: string, opts: AdapterLoadOptions): Promise<LoadResult>;
}

export interface LoadResult {
  artifacts: CanonicalArtifact[];
  relations: Relation[];
  diagnostics: Diagnostic[];
}
```

`detect()` must be cheap — it returns `true` when at least one expected path
pattern matches. The CLI calls `detect()` on every built-in adapter to decide
which to run, then calls `load()` on the matching ones.

`load()` must:

- Read only files rooted at `root`. Never write.
- Treat every parse failure as a `Diagnostic` with `severity: 'error'` and
  `code: '<adapter-id>/parse-error'`. Never throw for per-file errors.
- Return all successful artifacts even when some files fail.
- Be idempotent — running twice on the same root must produce identical
  outputs.


## Adapter Implementations

### SpeckNativeAdapter (encapsulating current behavior)

- `id = "speck-native"`, `displayName = "Speck (native v0.1.0)"`.
- `detect(root)`: returns `true` when `pnpm-workspace.yaml` is present at
  `root` AND at least one of `specs/`, `adr/`, `milestones/`, `tasks/`
  exists (the existing CLI detection rule).
- `load(root)`:
  - Reuses the existing `parseAll(root)` discovery loop.
  - Reuses `aggregate()` to compute the milestone grouping.
  - Translates each `ParsedDoc` into a `CanonicalArtifact`:
    - `kind` from the `Frontmatter.type` discriminator.
    - `id` from `frontmatter.id`.
    - `status` from `frontmatter.status` (verbatim enum string).
    - `derivedCategory` mirrors `kind` (the native vocab is already aligned).
    - `implProgress` from `impl_progress`.
    - `path` from `filepath`.
    - `data` is the raw frontmatter object.
  - Emits `relations`:
    - milestone → spec: `parent-of` (the native aggregation).
    - milestone → task: `parent-of`.
    - `related: [id]` entries: `related` edges.
- Diagnostics preserved exactly: invalid status, unknown milestone,
  duplicate id, filename/id mismatch — each carries a `Diagnostic` with the
  same message and a `code` such as `speck-native/invalid-status`.

The existing `src/parser.ts` and `src/aggregator.ts` files are **not
deleted** — the native adapter wraps them. This keeps the v0.1.0 public API
intact and lets the adapter focus on translation, not parsing.

### GitHubSpecKitAdapter

- `id = "github-spec-kit"`, `displayName = "GitHub Spec Kit"`.
- `detect(root)`: returns `true` when a `.specify/` directory exists at
  `root` or when a `specs/` directory contains files matching
  `^\d{3}-.*\.md$` (the Spec Kit numeric-prefix convention).
- `load(root)`:
  - Reads `specs/[###-feature-name]/spec.md`, `plan.md`, `tasks.md`. Skips
    directories that lack `spec.md`.
  - Reads `memory/constitution.md` if present.
  - Parses frontmatter if present (Spec Kit templates ship frontmatter on
    `tasks.md` with `description:`). Markdown-only `spec.md` is supported.
  - Status inference for `spec.md`: looks for a top-level `**Status**:`
    line; falls back to the `## User Scenarios & Testing` section's first
    bullet (`**Why this priority**` is parsed for priority rank `P1..PN`).
  - `implProgress` is not derivable from Spec Kit files. The adapter sets
    it to `undefined`. The renderer displays "  --  " for these.
  - Native statuses observed today: `Draft`, `Approved`, `In Review`,
    `Implemented`. The adapter reports the raw string.

`CanonicalArtifact` shapes per kind:

| Source file | kind | id |
|-------------|------|----|
| `specs/<feature>/spec.md` | `spec-kit-feature-spec` | `gh-spec-kit/<feature>` |
| `specs/<feature>/plan.md` | `spec-kit-plan` | `gh-spec-kit/<feature>/plan` |
| `specs/<feature>/tasks.md` | `spec-kit-tasks` | `gh-spec-kit/<feature>/tasks` |
| `memory/constitution.md` | `spec-kit-constitution` | `gh-spec-kit/constitution` |

Relations emitted:

- `spec → plan`: `requires` (Spec Kit workflow requires the spec be done
  before plan is finalized). Documented in Spec Kit's own task templates.
- `plan → tasks`: `realizes`.
- `spec → tasks`: `realizes`.
- `spec → constitution`: `satisfies` when the spec's acceptance scenarios
  reference the constitution sections.

### OpenSpecAdapter

- `id = "openspec"`, `displayName = "OpenSpec"`.
- `detect(root)`: returns `true` when `openspec/changes/` exists at `root`
  or `openspec/specs/` exists with at least one `.md` subdirectory.
- `load(root)`:
  - Reads each subdirectory of `openspec/changes/` (skipping `archive/`
    unless `--include-archive` is passed) and extracts:
    - `proposal.md`: title from the first `# Proposal: ...` heading;
      status by parsing the `## Why` section for `## Status` if present
      (default `'active'` while in changes/, `'archived'` in archive/).
    - `design.md`: `kind = 'openspec-change'` (design is sub-artifact;
      stored as the change's design branch).
    - `tasks.md`: numbered tasks parsed; `- [ ] N.M ...` becomes a
      derived progress count `(done_count / total_count) * 100`.
    - `specs/<capability>/spec.md`: each `### Requirement: <name>` becomes
      a `kind = 'openspec-requirement-set'`. Each `#### Scenario: <name>`
      becomes a `kind = 'openspec-scenario'` child of its parent.
  - Reads `openspec/specs/<capability>/spec.md` (the long-lived approved
    set): same translation but emits `kind = 'openspec-requirement-set'`
    with `derivedCategory: 'spec'`.

The adapter emits edges:

- `openspec-change → openspec-requirement-set`: `groups`.
- `openspec-requirement-set → openspec-scenario`: `parent-of`.
- Archived change → its predecessor (the live change before archive):
  `supersedes`. Derived by reading the `changes/archive/<date>-<name>/`
  folder name.

## Source Configuration (`src/config/source.ts`)

```yaml
# speck.config.yaml
conventions:
  - id: speck-native
    enabled: true
  - id: github-spec-kit
    enabled: true
    paths:
      root: .                    # default; only matters if you keep kits outside the root
  - id: openspec
    enabled: true
output:
  json: false                   # default: false; CLI --json overrides
  asciiColor: true              # default: true
```

Resolution order:

1. **Explicit `speck.config.yaml`** (loaded via `js-yaml` if present;
   overridable via `SPECK_CONFIG_PATH` env var).
2. **Auto-detect fallback**: run every built-in adapter's `detect()`; an
   adapter is "in scope" iff it returns true and it is not explicitly
   disabled in the config file (if the file is present).

The CLI's `--convention=<id>` flag restricts detection to a single
adapter. Multiple conventions can still be in scope; the CLI merges them.


## Diagnostics and Rendering

`Diagnostic` severity rules:

- `parse-error` (file-level): emitted by every adapter when a single file
  fails to parse. Adapter continues.
- `integration-error` (graph-level): emitted by `GraphBuilder` when an edge
  references a missing artifact or a relation has the wrong endpoint kind
  (e.g. a "parent-of" pointing at a `spec-kit-constitution`).
- `warning`: ambiguous detection, deprecated path conventions.
- `info`: pure guidance ("Detected GitHub Spec Kit at <path>").

`src/renderer.ts` is preserved verbatim for Speck-native input but gains a
new entry point `renderCanonicalGraph(graph: CanonicalGraph): string`
that maps each artifact to one line in the dashboard via a small
`adapterHint` table:

| Convention              | Visual layout                                  |
|-------------------------|------------------------------------------------|
| Speck-native            | existing milestone / spec / task layout        |
| GitHub Spec Kit         | feature section with priority P-number, plan,  |
|                         | task progress                                  |
| OpenSpec                | change section: scenario progress; archived    |
|                         | section if `--include-archive` was passed      |

Two derived visual categories the renderer uses:

- `derivedCategory === 'milestone'` (Speck-native only) — top-level group.
- All other artifacts — leaf rows, grouped by section heading.

The renderer never invents status values. When `status` is undefined (some
OpenSpec scenarios have no explicit status), the renderer prints "  --  "
instead of mapping to a fake icon.

## Cross-platform and Cross-environment Rules

- All filesystem walks use `path.join()` / `path.resolve()`; never hardcode
  `/` or `\\`. The decision is in the global OpenSpec `config.yaml`
  already; we honour it.
- Filename comparisons are case-insensitive on Windows. We treat `Spec.md`
  and `spec.md` as the same file.
- `gray-matter` is replaced by `js-yaml` + a small frontmatter extractor
  (~20 LOC). Reasons: `js-yaml` is more predictable, has no language
  engines, and lets us drop a transitive dependency.
- Source documents with CRLF line endings are tolerated. The adapter
  normalises them when feeding markdown into the body slice.

## Backward Compatibility Plan

1. `src/index.ts` keeps the v0.1.0 exports verbatim. New exports are added.
2. The CLI default output (`pnpm speck`) keeps the same ASCII layout when
   only Speck-native documents are present. No regression.
3. Existing fixtures still pass without changes (covered by the
   `Speck-native adapter regression` task in `tasks.md`).
4. The native adapter's emitted `Diagnostic` codes are the same strings
   the v0.1.0 CLI error messages already used, so log scrapers keep working.
5. `package.json#version` is bumped to `0.2.0`. No major-version bump.

## Test Strategy

For each capability, two tests:

1. **Unit test** of the adapter's `load()` against a curated fixture
   fixture. Spec Kit and OpenSpec fixtures are taken from real public
   examples under `tests/fixtures/`.
2. **Integration test** through the CLI binary (via `spawnSync`, as the
   existing CLI test does) using `--json` to assert the canonical graph
   shape.

Cross-adapter invariant test: a single `CanonicalGraph` derived from a
mixed-convention fixture (one speck-native spec + one spec-kit feature +
one openspec change) round-trips through `renderCanonicalGraph` and
contains a recognizable marker for each.

