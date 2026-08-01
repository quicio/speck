# convention-adapter-contract Specification (delta)

## Purpose

Strengthen the cancellation clause of the adapter contract: the runtime
MUST enforce the timeout, not merely permit it.

## Requirements

### Requirement: Runtime Timeout Enforcement

The runtime MUST construct an `AbortSignal` for every `load()` call
(caller-provided, or `AbortSignal.timeout(5000)` by default) and MUST
pass it to the adapter via `AdapterLoadOptions.signal`. The runtime
MUST resolve `runAdapter` with a timeout `LoadResult` when the signal
fires, even if the adapter ignores the signal entirely.

#### Scenario: Hung adapter cannot block the CLI

- **WHEN** an adapter's `load()` never resolves
- **THEN** `runAdapter` resolves no later than the configured timeout
  with empty `artifacts` and exactly one `Diagnostic` with
  `code = '<adapter-id>/timeout'` and severity `warning`
- **AND** the CLI continues with the remaining adapters' results

#### Scenario: Signal reaches the adapter

- **WHEN** the resolver invokes any registered adapter
- **THEN** the `AdapterLoadOptions.signal` received by `load()` is a
  defined `AbortSignal`
- **AND** built-in adapters stop their file walk on `signal.aborted`
  and return the partial artifacts collected so far

### Requirement: Contract Documentation Matches Behavior

The doc comments on `runAdapter` and `ConventionAdapter` MUST describe
the enforced mechanism. Aspirational behavior that the runtime does not
implement MUST NOT appear in the contract.

#### Scenario: No dead guarantees

- **WHEN** a contributor reads `src/adapters/contract.ts`
- **THEN** every guarantee stated in comments is covered by at least
  one test in `tests/adapters.test.ts`
