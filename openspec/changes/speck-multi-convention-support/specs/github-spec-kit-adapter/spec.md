# github-spec-kit-adapter Specification

## Purpose

Read GitHub Spec Kit feature specs, plans, tasks, and the project
constitution, and emit them as canonical artifacts. Speck does not
execute Spec Kit commands; it only surfaces what those commands would
operate on.

## Requirements

### Requirement: Detect Spec Kit convention

`detect(root)` MUST return `true` when one of the following holds:

- A `.specify/` directory exists at `root`, OR
- A `specs/` directory contains at least one subdirectory that matches
  the Spec Kit numbering convention `^\d{3}-[^/]+$`.

#### Scenario: .specify detection

- **WHEN** `root` contains `.specify/memory/constitution.md`
- **THEN** `detect()` returns `true`

#### Scenario: Numbered specs directory detection

- **WHEN** `root/specs/001-dark-mode/spec.md` exists and `.specify/` does
  not exist
- **THEN** `detect()` returns `true`
- **AND** the adapter reads that numbered directory and its siblings

### Requirement: Read feature documents

For each `specs/<feature>/`, the adapter MUST attempt to read:

- `spec.md` (User Scenarios); required to count the feature
- `plan.md` (optional; emitted as `spec-kit-plan`)
- `tasks.md` (optional; emitted as `spec-kit-tasks`, supports YAML
  frontmatter with `description`)

A feature with no `spec.md` is silently skipped and a `Diagnostic` with
severity `info` is emitted.

#### Scenario: Three-file feature set

- **WHEN** `specs/001-dark-mode/` contains `spec.md`, `plan.md`,
  `tasks.md`
- **THEN** three `CanonicalArtifact` objects are emitted, all with
  `conventionId = 'github-spec-kit'`
- **AND** `kind` values are respectively `spec-kit-feature-spec`,
  `spec-kit-plan`, `spec-kit-tasks`

### Requirement: Constitution as a CanonicalArtifact

`memory/constitution.md` MUST be emitted as one
`spec-kit-constitution` artifact when present. It has no parent relation.

#### Scenario: Constitution present

- **WHEN** `.specify/memory/constitution.md` exists
- **THEN** one artifact with `kind = 'spec-kit-constitution'` is emitted
  with `id = 'gh-spec-kit/constitution'`

### Requirement: Status inference

The adapter MUST parse the top-level `**Status**: &lt;value&gt;` line in
each `spec.md` if present. When absent, the status defaults to `'Draft'`.

#### Scenario: Status line respected

- **WHEN** `specs/001-dark-mode/spec.md` includes `**Status**: Approved`
- **THEN** the `spec-kit-feature-spec` artifact has `status = 'Approved'`

#### Scenario: Missing status line defaults to Draft

- **WHEN** a `spec.md` has no `**Status**:` line
- **THEN** the artifact has `status = 'Draft'`

### Requirement: Tasks progress

When `tasks.md` exists with `- [ ]` and `- [x]` tasks, the adapter MUST
compute `implProgress = (completedTasks / totalTasks) * 100` rounded to
the nearest integer, and set it on the `spec-kit-tasks` artifact.

#### Scenario: Half-completed tasks

- **WHEN** `tasks.md` contains 8 checked and 8 unchecked lines
- **THEN** `implProgress = 50`

#### Scenario: No tasks file

- **WHEN** `tasks.md` is absent
- **THEN** the feature is still indexed, but no progress is computed
- **AND** `implProgress` is `undefined`

### Requirement: User Story priority parsing

For each `### User Story N - ... (Priority: PN)` heading under `## User
Scenarios & Testing`, the adapter MUST emit one `spec-kit-priority`
attribute on the parent feature spec (`data.priorities: ['P1', 'P2', ...]`).

#### Scenario: Two user stories with priorities

- **WHEN** `spec.md` lists `### User Story 1 ... (Priority: P1)` and
  `### User Story 2 ... (Priority: P3)`
- **THEN** `data.priorities` on the artifact equals `['P1', 'P3']`
- **AND** the renderer displays `P1 P3` in the feature row

### Requirement: No filesystem writes

The adapter MUST NOT create or modify any file under `root`. All
operations are reads.

#### Scenario: Adapter is read-only

- **WHEN** the adapter completes a `load()`
- **THEN** no filesystem change is observable in the workspace
- **AND** a downstream test asserting mtime on every directory under
  `specs/` passes

