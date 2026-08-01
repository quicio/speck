# Changelog

All notable changes to `@quicio/speck` are documented in this file.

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
