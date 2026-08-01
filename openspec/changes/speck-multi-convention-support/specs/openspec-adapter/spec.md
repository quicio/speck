# openspec-adapter Specification

## Purpose

Index OpenSpec changes, capabilities, requirements and scenarios, and the
long-lived approved `openspec/specs/` set, as canonical artifacts. Speck
does not execute OpenSpec commands; it only surfaces their artifacts for
visualization.

## Requirements

### Requirement: Detect OpenSpec convention

`detect(root)` MUST return `true` when `openspec/changes/` exists at
`root` (excluding `changes/archive/`) OR `openspec/specs/` exists with
at least one `.md` file.

#### Scenario: Active changes directory detection

- **WHEN** `openspec/changes/add-dark-mode/` exists
- **THEN** `detect()` returns `true`

#### Scenario: Specs only

- **WHEN** `openspec/specs/artifact-graph/spec.md` exists and
  `openspec/changes/` is missing
- **THEN** `detect()` returns `true` (the long-lived set is enough)

### Requirement: Change artifacts

For each subdirectory of `openspec/changes/`, the adapter MUST emit:

- One `openspec-change` artifact per change folder, with `status` set to
  `'archived'` when the change lives under `changes/archive/`, else
  `'active'`.
- One artifact per present planning file (`proposal.md`, `design.md`,
  `tasks.md`), linked to the change via `groups` edges.
- One `openspec-requirement-set` per `### Requirement` block found in
  `specs/<capability>/spec.md` files inside the change.
- One `openspec-scenario` per `#### Scenario` block within those
  requirement blocks.

#### Scenario: Three-requirement change

- **WHEN** `openspec/changes/add-dark-mode/specs/dark-mode/spec.md`
  contains three `### Requirement` blocks each with two scenarios
- **THEN** the adapter emits:
  - 1 `openspec-change` (`add-dark-mode`)
  - 3 `openspec-requirement-set` artifacts
  - 6 `openspec-scenario` artifacts
  - `parent-of` edges from each requirement to its scenarios

### Requirement: Long-lived specs

The adapter MUST index `openspec/specs/<capability>/spec.md` independently
of any change. Each file produces one `openspec-requirement-set` per
`### Requirement` heading with `derivedCategory: 'spec'`.

#### Scenario: Approved spec emits requirements

- **WHEN** `openspec/specs/artifact-graph/spec.md` lists 5 `### Requirement`
  blocks
- **THEN** the canonical graph contains 5
  `openspec-requirement-set` artifacts with `derivedCategory: 'spec'`

### Requirement: Tasks progress within a change

When `openspec/changes/<name>/tasks.md` exists with `- [ ] N.M` /
`- [x] N.M` lines, the adapter MUST compute
`implProgress = (completed / total) * 100` rounded to the nearest integer
on the change artifact.

#### Scenario: Half-completed change tasks

- **WHEN** the change has 6 checked and 6 unchecked task items
- **THEN** `implProgress = 50`

### Requirement: Archive supersedes live change

When a folder under `openspec/changes/archive/&lt;iso-date&gt;-&lt;name&gt;/`
has a sibling live change under `openspec/changes/&lt;name&gt;/`, the
adapter MUST emit a `supersedes` edge from the archived change to the
live one, and the live change's `status` MUST become `'superseded'`.

#### Scenario: Archived change supersedes live predecessor

- **WHEN** `openspec/changes/archive/2026-08-01-add-dark-mode/` exists
  AND `openspec/changes/add-dark-mode/` exists
- **THEN** a `supersedes` edge points at the live change
- **AND** the live change's status is overridden to `'superseded'`

### Requirement: Cross-cutting config context

The adapter MUST honour the `context` block in `openspec/config.yaml`
when present, and ignore it when absent. Context-derived hints (cross-
platform rules, etc.) are surfaced via `data.contextPresent: boolean`
on each artifact. They do not affect the canonical graph structure.

#### Scenario: Config context recorded

- **WHEN** `openspec/config.yaml` has a `context:` block
- **THEN** the adapter sets `data.contextPresent = true` on every
  emitted artifact

### Requirement: Read-only invariant

`load()` MUST NOT modify any file under `root` or `openspec/`. OpenSpec's
own CLI manages archive and apply operations; speck only indexes.

#### Scenario: No filesystem writes from speck

- **WHEN** `pnpm speck` is run in a workspace with active OpenSpec
  changes
- **THEN** no file under `openspec/` is touched by speck
- **AND** `git status` for those files is clean afterward

