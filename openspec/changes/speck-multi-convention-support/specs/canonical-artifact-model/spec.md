# canonical-artifact-model Specification

## Purpose

Define a convention-agnostic internal representation that every adapter
emits and the renderer consumes. The canonical model lets speck index
Speck-native, GitHub Spec Kit, and OpenSpec documents without hard-coding
their specific vocabularies in core code.

## Requirements

### Requirement: Canonical Artifact Shape

Every adapter MUST emit `CanonicalArtifact` objects with at minimum the
following fields populated: `id`, `kind`, `conventionId`, `title`,
`status`, `path`, `data`, `body`. The `implProgress` and
`derivedCategory` fields are optional and only set when the source
convention carries the concept.

#### Scenario: Speck-native spec maps to a single CanonicalArtifact

- **WHEN** the `SpeckNativeAdapter` loads a `specs/0001-vocabulary.md` file
- **THEN** it emits exactly one `CanonicalArtifact`
  - with `kind = 'spec'`
  - with `conventionId = 'speck-native'`
  - with `status` set verbatim from the frontmatter's `status` enum
  - with `implProgress` set when `impl_progress` is in the frontmatter
  - with `derivedCategory` set to `'spec'`

#### Scenario: Spec Kit feature spec maps to a CanonicalArtifact

- **WHEN** the `GitHubSpecKitAdapter` loads `specs/001-dark-mode/spec.md`
- **THEN** it emits a `CanonicalArtifact`
  - with `kind = 'spec-kit-feature-spec'`
  - with `conventionId = 'github-spec-kit'`
  - with `status` set to the value of the `**Status**:` line, or
    `'Draft'` when no status line is present
  - with `implProgress === undefined`

#### Scenario: OpenSpec capability spec maps to multiple CanonicalArtifacts

- **WHEN** the `OpenSpecAdapter` loads
  `openspec/changes/add-dark-mode/specs/dark-mode/spec.md`
- **AND** the spec contains two `### Requirement` blocks each with three
  `#### Scenario` blocks
- **THEN** it emits:
  - one `openspec-requirement-set` per `### Requirement` block
  - one `openspec-scenario` per `#### Scenario` block
  - each scenario has `parentId` pointing at the enclosing requirement

### Requirement: Edge Kinds

The canonical model MUST support typed relations between artifacts. Every
relation has `from`, `to` and `kind ∈ {parent-of, requires, realizes,
groups, supersedes, related, satisfies}`.

#### Scenario: Speck-native relations

- **WHEN** the native adapter processes a milestone with two specs and one
  task referencing the milestone
- **THEN** it emits:
  - one `parent-of` edge from the milestone to each spec
  - one `parent-of` edge from the milestone to the task
  - one `related` edge for each non-empty `related:` entry

#### Scenario: OpenSpec archived change supersedes predecessor

- **WHEN** the OpenSpec adapter finds a change in
  `openspec/changes/archive/2026-07-01-add-dark-mode/`
- **AND** the live change `openspec/changes/add-dark-mode/` exists
- **THEN** it emits a `supersedes` edge from the archived change to the
  live change
- **AND** the archived change gets `status = 'archived'`

### Requirement: Stable Id Generation

Artifact `id` strings MUST be reproducible: running the same adapter over
the same unchanged tree MUST produce identical `id`s across runs. Ids
MUST be unique within an adapter run.

#### Scenario: Id format per convention

- **WHEN** any adapter builds an id
- **THEN** the id follows the convention-specific prefix:
  - Speck-native: the frontmatter `id` field verbatim
  - Spec Kit: `gh-spec-kit/<feature>` or `gh-spec-kit/<feature>/{plan,tasks,constitution}`
  - OpenSpec: `openspec/<change>` or `openspec/<change>/<capability>`

### Requirement: Implementation-agnostic Schema

The canonical model MUST NOT depend on any adapter's source-of-truth type
(zod, plain YAML, etc.). A `parseCanonical(input: unknown)` function MUST
validate the shape and reject unknown `kind` values with a `Diagnostic`
of severity `error`.

#### Scenario: Rejecting an unknown kind

- **WHEN** an adapter emits a `CanonicalArtifact` with `kind = 'foo'`
- **AND** `parseCanonical(input)` runs on it
- **THEN** the function throws a `CanonicalSchemaError`
- **AND** the CLI surfaces a `Diagnostic` with code `canonical/unknown-kind`

