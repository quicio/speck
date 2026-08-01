# diagnostics-and-rendering Specification

## Purpose

Surface diagnostics from every adapter in a uniform way and ensure the
ASCII dashboard renders mixed-convention sources usefully without
inventing data.

## Requirements

### Requirement: Diagnostic merge

After all enabled adapters have loaded, the resolver MUST merge their
`Diagnostic` arrays into a single ordered list. The order is: error →
warning → info, with stable secondary sort by `(adapterId, code,
path, line)`.

#### Scenario: Errors surfaced first

- **WHEN** the speck-native adapter emits one duplicate-id error and the
  openspec adapter emits one parse warning
- **THEN** the CLI prints the error first
- **AND** both diagnostics appear under a single `Diagnostics:` section

### Requirement: Per-file vs. workspace diagnostics

A `Diagnostic` referencing a file path is rendered next to the artifact
in the dashboard when one exists; workspace-level diagnostics appear
under a top-level `Diagnostics:` block. The CLI prints both to stderr
when running with `--json=false` (the default).

#### Scenario: File diagnostic next to artifact

- **WHEN** a `spec-kit-feature-spec` has `code = 'gh-spec-kit/no-status'`
  with `location.path` pointing at the source markdown
- **THEN** the dashboard row for that artifact shows the diagnostic
  marker (`⚠ gh-spec-kit/no-status`)

### Requirement: Render canonical graph

`renderCanonicalGraph(graph: CanonicalGraph): string` MUST produce the
ASCII dashboard. It MUST accept the merged canonical graph from any
combination of adapters. It MUST NOT mutate the input.

#### Scenario: Speck-native only

- **WHEN** the graph contains only speck-native artifacts
- **THEN** the rendered output equals (up to the current date string)
  the v0.1.0 dashboard for the same workspace

#### Scenario: Mixed convention graph

- **WHEN** the graph contains speck-native artifacts, spec-kit features,
  and openspec changes
- **THEN** the dashboard has three labeled sections (one per convention)
  separated by horizontal rules
- **AND** each section lists its artifacts in the per-adapter order

### Requirement: Status icon mapping is per convention

The renderer's `statusIcon(status, conventionId)` MUST map status
strings to icons per convention. When `conventionId === 'speck-native'`
the v0.1.0 mapping applies. For other conventions, the adapter
provides a default mapping table (status → icon) in its `data.icons`
field; the renderer reads it.

#### Scenario: Spec Kit status icons

- **WHEN** a `spec-kit-feature-spec` has `status = 'Approved'`
- **THEN** the renderer draws a green `✓` icon
- **AND** a status of `'Implemented'` also draws `✓`

#### Scenario: Unknown status fallback

- **WHEN** the renderer sees a status string with no icon mapping
- **THEN** it draws an em-dash placeholder (`  --  `) and emits a
  `Diagnostic` with code `renderer/unknown-status`

### Requirement: Progress visualisation

When an artifact has `implProgress` defined, the renderer MUST draw a
progress bar (the v0.1.0 bar `▓▓▓▓▓░░░░░` style). When it is undefined,
the renderer prints `  --  `.

#### Scenario: Spec Kit tasks progress bar

- **WHEN** a `spec-kit-tasks` has `implProgress = 50`
- **THEN** the dashboard line ends with `▓▓▓▓▓░░░░░  50%`

### Requirement: JSON output mode

`pnpm speck --json` MUST print the canonical graph (artifacts +
relations + diagnostics) as a single JSON document on stdout. The CLI
exit code is 0 when no error-diagnostics are present, otherwise 1.

#### Scenario: JSON shape

- **WHEN** `pnpm speck --json` runs against a workspace with both
  speck-native and openspec content
- **THEN** the stdout JSON has top-level keys `artifacts`, `relations`,
  `diagnostics`
- **AND** each artifact carries `id`, `kind`, `conventionId`, `status`,
  `path`, `data`, `body`, and optional `implProgress`,
  `derivedCategory`

