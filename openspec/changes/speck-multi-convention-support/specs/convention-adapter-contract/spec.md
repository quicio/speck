# convention-adapter-contract Specification

## Purpose

Define the public interface every convention adapter implements, the
diagnostic contract, and the invariants the runtime promises to honor
when running an adapter.

## Requirements

### Requirement: Adapter Interface

Every convention adapter MUST implement `id`, `displayName`, `detect()`,
and `load()`. `detect()` returns a Promise&lt;boolean&gt; that MUST NOT read
the file body of any candidate file; it MAY stat paths and read
filenames only. `load()` returns `LoadResult` with `artifacts`,
`relations`, and `diagnostics` arrays.

#### Scenario: Detect must be cheap

- **WHEN** the CLI runs `detect()` for `GitHubSpecKitAdapter`
- **THEN** the call completes in under 50ms for a 1,000-file `specs/`
  directory on a developer laptop
- **AND** no markdown body is read into memory

#### Scenario: Load must not throw on per-file errors

- **WHEN** an adapter's `load()` encounters a malformed markdown file
- **THEN** the file's error MUST be appended to `result.diagnostics` with
  severity `error` and code `<adapter-id>/parse-error`
- **AND** the function returns successfully with the partial result

### Requirement: Diagnostic Codes

Every `Diagnostic.code` MUST be namespaced as `<adapter-id>/<short-tag>`.
The runtime MAY use the code to deduplicate identical diagnostics.

#### Scenario: Stable diagnostic codes across runs

- **WHEN** the same adapter loads the same broken input twice
- **THEN** both runs emit diagnostics with identical `code` strings
- **AND** the CLI's `--json` output can be diffed across runs

### Requirement: Idempotent load

Calling `load()` multiple times on the same `root` MUST produce equivalent
results (modulo ordering). The runtime MUST call `load()` at most once
per adapter per CLI invocation.

#### Scenario: Repeated load is deterministic

- **WHEN** an adapter's `load()` is invoked twice with the same inputs
- **THEN** the produced `artifacts` set is identical
- **AND** the `relations` set is identical
- **AND** the order of artifacts between two runs is stable across runs
  but MAY differ between adapters (per-adapter ordering is documented)

### Requirement: Adapter Self-Identification

Every adapter exposes its `id` as a stable string. The runtime uses the
`id` to look up adapter-specific configuration in `speck.config.yaml`
under `conventions[].id`.

#### Scenario: Lookup by id matches YAML

- **WHEN** a user writes `conventions: [{id: openspec, enabled: true}]`
- **THEN** the resolver matches this entry against the `OpenSpecAdapter.id`
- **AND** mismatches (e.g. `id: open-spec`) emit a `Diagnostic` with code
  `config/unknown-convention` and severity `warning`

### Requirement: Adapter Cancellation

The runtime MAY pass an `AbortSignal` via `AdapterLoadOptions`. An
adapter that takes longer than the configured timeout (default 5s) MUST
honor the signal and return a partial result with a `timeout` diagnostic.

#### Scenario: Cancellation produces a clean error

- **WHEN** the CLI times out an adapter
- **THEN** the adapter returns at most one `Diagnostic` with
  `code = '<adapter-id>/timeout'` and severity `warning`
- **AND** the rest of the CLI continues with the other adapters' results

