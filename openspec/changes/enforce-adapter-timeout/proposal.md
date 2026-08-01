# Proposal: enforce the adapter timeout end-to-end

## Why

The adapter contract promises a 5-second timeout: `runAdapter` documents
that a slow adapter is cancelled via `AbortSignal` and returns a partial
result plus a `<adapterId>/timeout` warning
(`openspec/changes/speck-multi-convention-support/specs/convention-adapter-contract/spec.md`,
"Requirement: Adapter Cancellation").

The implementation never wires the signal:

- `runAdapter` (`src/adapters/contract.ts`) creates
  `AbortSignal.timeout(5_000)` but does not place it into the `opts`
  passed to `adapter.load(root, opts)`. The adapter never sees it.
- The resolver calls `runAdapter(adapter, root, {})`
  (`src/adapter-resolver.ts`), so no caller-provided signal exists either.
- The `signal.aborted` branch inside `runAdapter` is only reachable when
  `load()` already threw for an unrelated reason. A hung adapter hangs
  the CLI indefinitely.

The timeout is therefore dead code, and the contract sells external
adapter authors a guarantee the runtime does not honor. Test coverage
(84% statements) did not catch this because the branch exists but is
unreachable in the real flow.

## What Changes

- `runAdapter` builds an effective `AbortSignal`
  (`opts.signal ?? AbortSignal.timeout(DEFAULT_ADAPTER_TIMEOUT_MS)`) and
  passes it down in the `AdapterLoadOptions` given to `adapter.load()`.
- `runAdapter` races `load()` against the signal so a hung adapter
  resolves to the documented timeout `LoadResult` instead of blocking
  forever, even when the adapter ignores the signal.
- The three built-in adapters check `signal.aborted` inside their
  directory/file walk loops and stop early, returning partial artifacts
  plus the single `<adapterId>/timeout` warning.
- A regression test registers a deliberately hanging adapter and asserts
  the CLI run completes within the timeout with the expected diagnostic.

**Out of scope:** making the timeout configurable per adapter via
`speck.config.yaml`. That can come later; the default must work first.

## Impact

- `src/adapters/contract.ts` — signal wiring and the race in `runAdapter`.
- `src/adapter-resolver.ts` — passes `opts` (with signal) instead of `{}`.
- `src/adapters/speck-native.ts`, `src/adapters/github-spec-kit.ts`,
  `src/adapters/openspec.ts` — cooperative abort checks in walk loops.
- `tests/adapters.test.ts` — hanging-adapter regression case.
- No public API change: `AdapterLoadOptions.signal` already exists; it
  starts being honored.
