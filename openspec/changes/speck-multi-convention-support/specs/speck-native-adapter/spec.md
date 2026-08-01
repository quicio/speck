# speck-native-adapter Specification

## Purpose

Encapsulate speck v0.1.0's parsing and aggregation behavior as an
adapter, so the rest of the runtime reads only the canonical model.

## Requirements

### Requirement: Wraps existing parser and aggregator

The `SpeckNativeAdapter` MUST reuse `parseAll()` for discovery and
`aggregate()` for milestone grouping. The two functions remain in their
existing files; the adapter translates their output to canonical
artifacts and relations.

#### Scenario: Native fixture round-trip

- **WHEN** the adapter is run against the v0.1.0 fixture set
  (`tests/fixtures/specs/`, `tests/fixtures/adr/`,
  `tests/fixtures/milestones/`, `tests/fixtures/tasks/`)
- **THEN** it produces the same `Aggregated` shape (modulo ordering of
  orphans) as the v0.1.0 test suite expects
- **AND** the four v0.1.0 fixture documents (`spec-0001`, `adr-0001`,
  `M1`, `task-2026-07-18-spec-0001`) appear in the canonical graph with
  kinds `'spec'`, `'adr'`, `'milestone'`, `'task'` respectively

### Requirement: Detection rule matches CLI v0.1.0

`detect(root)` MUST return `true` iff `root` contains `pnpm-workspace.yaml`
AND at least one of `specs/`, `adr/`, `milestones/`, `tasks/`. This is
the same rule the v0.1.0 CLI uses to locate the workspace root.

#### Scenario: Workspace with stray specs/ is not detected

- **WHEN** `root` has `specs/` but no `pnpm-workspace.yaml`
- **THEN** `detect()` returns `false`
- **AND** the CLI walks further up the parent directories

### Requirement: Native status preserved

The adapter MUST NOT translate `frontmatter.status` to a generic enum.
`'draft'`, `'approved'`, `'in_progress'`, `'stable'`, `'deprecated'`,
`'proposed'`, `'accepted'`, `'superseded'`, `'rejected'`, `'planned'`,
`'active'`, `'shipped'`, `'cancelled'`, `'todo'`, `'doing'`, `'done'`,
`'blocked'` are all preserved verbatim in `CanonicalArtifact.status`.

#### Scenario: Speck-native status round-trip

- **WHEN** the adapter reads `specs/0001-sample.md` (status `draft`)
- **THEN** the resulting `CanonicalArtifact.status` equals `'draft'`
  (string equality; no case folding)

### Requirement: Milestone progress calculation preserved

`CanonicalArtifact.implProgress` MUST be set to `impl_progress` when
present, else `undefined`. The runtime continues to call
`calculateMilestoneProgress` for Speck-native milestone groups; the
adapter does NOT replicate the calculation.

#### Scenario: Domain specs excluded from milestone progress

- **WHEN** the adapter processes `M1` containing one Domain spec
  (`kind: domain`, `impl_progress: 0`) and one Implementation spec
  (`kind: implementation`, `impl_progress: 100`)
- **THEN** `calculateMilestoneProgress` returns `100` (mirror of the
  v0.1.0 unit test)

### Requirement: Diagnostic parity

For every error the v0.1.0 parser emits via `AggregateError`, the
adapter MUST emit an equivalent `Diagnostic` carrying the same human
message and a stable `code`.

#### Scenario: Duplicate id diagnostic

- **WHEN** two files declare `id: spec-0001`
- **THEN** the adapter emits one `Diagnostic` with
  `code = 'speck-native/duplicate-id'` and severity `error`
- **AND** the message starts with `Duplicate document id` (matching the
  v0.1.0 wording)

#### Scenario: Unknown milestone diagnostic

- **WHEN** a spec declares `milestone: M99` but no `M99.md` exists
- **THEN** the adapter emits a `Diagnostic` with
  `code = 'speck-native/unknown-milestone'` and severity `error`

