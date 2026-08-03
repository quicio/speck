# Changelog

All notable changes to `@quicio/speck` are documented in this file.

## [Unreleased]

### Added

- **`examples/custom-adapter/`** — a runnable third-party
  `ChangelogAdapter` (~90 lines, zero external deps) that indexes a
  top-level `CHANGELOG.md`, registers itself via
  `adapterRegistry.register(...)`, and renders alongside the built-in
  conventions. The package's own `tests/external-adapter.test.ts`
  loads it as a real plugin and asserts the contract invariants
  (diagnostic namespace, `detect()` cheapness, `load()` never throws).
  See `docs/conventions.md` § "Writing your own adapter" for the
  lifecycle.
- **`docs/workflow.md`** — the numbered rules the pre-push hook
  cites (commit-first, conventional commits, clean-branch policy).
- **`CONTRIBUTING.md`** — toolchain, hook activation, check order,
  pointer to the release doc.
- **`docs/conventions.md`** — now carries the Speck-native frontmatter
  schema and the ADR → Domain Spec → Implementation Spec hierarchy
  (moved out of the README).

### Changed

- **Node `engines` relaxed** from `>=22.23.1` to `>=22`. The
  patch-level pin blocked `pnpm test` on any Node below that patch
  level with no documented rationale; the lowest version the code
  actually exercises (per the test matrix on `main`) is Node 22.
  `.nvmrc` and both CI workflow `node-version` fields aligned.

### Fixed

- **Adapter timeout is now enforced end-to-end.** Previously the
  `AbortSignal` produced by `AbortSignal.timeout(5_000)` was created
  inside `runAdapter` but never threaded into `adapter.load()`'s
  options, and the resolver called `runAdapter(adapter, root, {})`,
  so a hung adapter could block the CLI indefinitely. `runAdapter`
  now passes the signal down, races `load()` against it (so even an
  adapter that ignores the signal still resolves), and the three
  built-in adapters check `signal.aborted` at the top of their walk
  loops and return a partial result plus a `<adapterId>/timeout`
  warning. `resolveAndLoad` forwards a caller-supplied signal.
- **README dedupe.** "Conventions" and "License" sections each had
  duplicates from the v0.1.0 / v0.2.0 merge; collapsed to one of
  each. Native-only frontmatter and hierarchy moved to
  `docs/conventions.md`.
- **Removed dead code** in `src/cli.ts`: the `void mkdir; void writeFile;`
  block and the unused imports reserved for a future `speck init`.
- **Release pipeline now automated.** The `publish.yml` workflow
  holds `permissions: { contents: write, packages: write }` scoped
  to the publish job, the GitHub Release step uses
  `generate_release_notes: true`, and the manual `gh release create`
  habit is replaced by the workflow's automatic release on tag
  push. The full procedure (version bump, dry-run with a
  `vX.Y.Z-rc.N` tag, recovery from a failed publish) lives in
  `docs/releasing.md`.
- **Legacy parsing stack retired.** `src/parser.ts` now wraps
  `src/util/fm.ts` (a thin `js-yaml` extractor) instead of
  `gray-matter@4.0.3`. `gray-matter` and its transitive
  `js-yaml@3.x` / `esprima` are gone from the dependency tree. The
  exported signatures of `parseFrontmatter` / `parseAll` are
  unchanged; golden tests in `tests/parser.test.ts` capture the
  byte-identical output for the existing fixtures and edge cases
  (CRLF, BOM, no-fence, frontmatter-only). The v0.1.0 API
  (`parseFrontmatter`, `parseAll`, `aggregate`,
  `calculateMilestoneProgress`, `renderDashboard`) is now
  `@deprecated` in TSDoc and will be removed in 0.4.0. Migrate to
  `resolveAndLoad` + `Diagnostic` records.

## [0.2.0] — 2026-07-31

Multi-convention support. Speck becomes a pluggable, read-only
indexer/validator/visualizer for Speck-native, GitHub Spec Kit, and
OpenSpec sources.

### Added

- **Canonical artifact model** (`src/canonical/`). A typed graph of
  `CanonicalArtifact` and `Relation` nodes that every adapter emits and
  the renderer consumes. `parseCanonical` validates shape; `GraphBuilder`
  performs integrity checks (dangling edges, duplicate edges, self-loops
  on forbidden kinds).
- **Adapter contract** (`src/adapters/contract.ts`). `ConventionAdapter`,
  `AdapterRegistry`, and `runAdapter` (with timeout + `CanonicalSchemaError`
  mapping). Three built-in adapters:
  - `SpeckNativeAdapter` — wraps the v0.1.0 zod schema, parser, and
    aggregator without modification.
  - `GitHubSpecKitAdapter` — reads `.specify/memory/constitution.md` and
    `specs/<feature>/{spec,plan,tasks}.md`. Detects user-story priorities
    and computes tasks progress from checkboxes.
  - `OpenSpecAdapter` — reads `openspec/changes/<name>/` (active and
    archive) plus `openspec/specs/<capability>/spec.md`. Parses
    `### Requirement` / `#### Scenario` blocks and emits `supersedes`
    edges between archived and live changes.
- **`renderCanonicalGraph`** — new entry point that lays out a
  mixed-convention graph per convention section. Speck-native output is
  parity-equivalent to v0.1.0's `renderDashboard`.
- **`resolveAndLoad(root, opts?)`** — single entry point that produces a
  frozen `CanonicalGraph` for any combination of adapters.
- **`speck.config.yaml`** — declares which conventions apply; honored via
  `loadConfig()` and `resolveAdapterIds()`. `SPECK_CONFIG_PATH` env var
  overrides the path.
- **CLI flags** — `--convention=<id>` restricts detection to a single
  adapter; `--json` emits the canonical graph as JSON.
- **Diagnostic model** — adapter-agnostic `Diagnostic` records with
  deterministic severity ordering. CLI surfaces them on stderr in both
  ASCII and `--json` modes.
- **47 new tests**, covering every adapter, the resolver, source
  configuration, the canonical-model helpers, the multi-convention
  renderer, and CLI integration.

### Changed

- `package.json`: version bumped to 0.2.0; `description` updated;
  keywords gain `openspec`, `spec-kit`, `multi-convention`, `adapter`.
- `SpeckNativeAdapter` reads frontmatter via the new `src/util/fm.ts`
  helper (`js-yaml`) instead of `gray-matter`. The legacy
  `src/parser.ts` (v0.1.0 public re-export) still uses `gray-matter`;
  `gray-matter` remains in dependencies for backward compatibility.
- `src/renderer.ts` exports both `renderDashboard` (v0.1.0) and
  `renderCanonicalGraph` (v0.2.0). Native status string mapping is
  preserved.
- `src/index.ts` adds exports: `renderCanonicalGraph`, `resolveAndLoad`,
  `adapterRegistry`, `runAdapter`, `loadConfig`, `resolveAdapterIds`,
  `SourceConfig`, and all canonical-model types.

### Not in this release

- A web UI. The dashboard remains ASCII for v0.2.0.
- Editing, migrating, or importing documents between conventions —
  speck remains read-only.
- Cross-convention auto-fix beyond surface-level diagnostics.

## [0.1.0] — initial release

Original package: `pnpm speck` over a Stratum-style workspace with
specs / ADRs / milestones / tasks, four-type discriminated frontmatter,
and zod-validated parsing.
