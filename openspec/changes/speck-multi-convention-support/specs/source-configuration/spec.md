# source-configuration Specification

## Purpose

Define how speck discovers which conventions apply in a workspace,
either from an explicit config file or by auto-detection, and how it
resolves multiple conventions when several are present.

## Requirements

### Requirement: speck.config.yaml schema

A repository MAY declare a `speck.config.yaml` at the workspace root.
The file's structure MUST conform to:

```yaml
conventions:
  - id: speck-native | github-spec-kit | openspec
    enabled: true | false
    paths?: { root?: string }
output?:
  json?: boolean
  asciiColor?: boolean
```

#### Scenario: Config enables only Spec Kit

- **WHEN** a repo has `speck.config.yaml` listing only
  `github-spec-kit` as `enabled`
- **THEN** the resolver runs only `GitHubSpecKitAdapter`
- **AND** `SpeckNativeAdapter` and `OpenSpecAdapter` are skipped
  (even if their `detect()` returns true)

### Requirement: Auto-detect fallback

When `speck.config.yaml` is absent, the resolver runs every built-in
adapter's `detect()`. An adapter runs iff:

- Its `detect()` returned `true`
- AND its `id` is not explicitly listed as `enabled: false` in a
  present config file (no-op when no config file exists).

#### Scenario: Mixed workspace detected

- **WHEN** a workspace contains both Speck-native fixture directories
  and `openspec/changes/`
- **AND** there is no `speck.config.yaml`
- **THEN** both `SpeckNativeAdapter` and `OpenSpecAdapter` run
- **AND** `GitHubSpecKitAdapter` does not run (no `.specify/` or
  numbered `specs/` directory)

### Requirement: CLI flag overrides config

`--convention=<id>` MUST restrict detection to a single adapter. The
adapters' `detect()` results are ignored when this flag is present.

#### Scenario: Single-convention CLI run

- **WHEN** the user runs `pnpm speck --convention=openspec`
- **THEN** `SpeckNativeAdapter` and `GitHubSpecKitAdapter` are skipped
- **AND** only `OpenSpecAdapter.load()` runs

#### Scenario: Unknown convention id

- **WHEN** the user runs `pnpm speck --convention=myspec`
- **THEN** the CLI exits with code 1 and emits a `Diagnostic` with
  `code = 'config/unknown-convention'`

### Requirement: Environment variable override

`SPECK_CONFIG_PATH=/abs/path/to/config.yaml` MUST override config
discovery. The resolver MUST attempt to load this file before any
default location.

#### Scenario: Custom config path via env

- **WHEN** `SPECK_CONFIG_PATH=/tmp/speck.yaml` is set
- **THEN** the resolver reads `/tmp/speck.yaml` and ignores the
  workspace-root default

### Requirement: Validation of config file

A malformed `speck.config.yaml` MUST yield a `Diagnostic` with severity
`error` and code `config/invalid-yaml`. The CLI exits with code 1 in
that case.

#### Scenario: Invalid YAML detected early

- **WHEN** `speck.config.yaml` has unparseable YAML
- **THEN** the CLI logs the parser error
- **AND** exits non-zero without running adapters

### Requirement: Default behaviour is no-config

When `speck.config.yaml` is absent and `--convention` is not passed, the
CLI behaves as v0.1.0: it walks up looking for a speck-native workspace
and runs only the matching adapters. Auto-detect for non-native
conventions is additive — it does NOT change the existing detection
chain.

#### Scenario: Default run on existing speck workspace

- **WHEN** `pnpm speck` runs in a v0.1.0 speck-native workspace
- **AND** the workspace has no `openspec/` or `.specify/` directories
- **THEN** the output is byte-identical to v0.1.0's run on the same
  fixture set

