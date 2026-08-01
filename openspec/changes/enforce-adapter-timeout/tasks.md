# Tasks: enforce the adapter timeout end-to-end

## 1. Wire the signal

- [ ] 1.1 In `runAdapter` (`src/adapters/contract.ts`), compute
      `const signal = opts.signal ?? AbortSignal.timeout(DEFAULT_ADAPTER_TIMEOUT_MS)`
      and pass `{ ...opts, signal }` to `adapter.load()`.
- [ ] 1.2 Race `adapter.load()` against the signal (listener on
      `abort` + `Promise.race`) so `runAdapter` resolves with the
      timeout `LoadResult` even when the adapter never checks the
      signal. Clean the listener up on either outcome.
- [ ] 1.3 In `resolveAndLoad` (`src/adapter-resolver.ts`), forward the
      caller's `AdapterLoadOptions` instead of the hardcoded `{}`.

## 2. Cooperative aborts in built-in adapters

- [ ] 2.1 `SpeckNativeAdapter.load()`: check `opts.signal?.aborted` at
      the top of each per-directory and per-file iteration; on abort,
      return partial artifacts plus one `speck-native/timeout` warning.
- [ ] 2.2 Same for `GitHubSpecKitAdapter.load()`
      (`github-spec-kit/timeout`).
- [ ] 2.3 Same for `OpenSpecAdapter.load()` (`openspec/timeout`),
      including the archive walk.

## 3. Regression tests

- [ ] 3.1 Add a test registering a fake adapter whose `load()` never
      resolves; assert `runAdapter` resolves within 2× the configured
      timeout with exactly one `<id>/timeout` warning and empty
      artifacts.
- [ ] 3.2 Add a test passing a pre-aborted `AbortSignal` via
      `AdapterLoadOptions` and asserting each built-in adapter returns
      the partial-result shape without throwing.
- [ ] 3.3 Assert the resolver forwards the signal: spy on
      `adapter.load` and check `opts.signal` is defined.

## 4. Docs

- [ ] 4.1 Update the `runAdapter` doc comment so it describes the real
      mechanism (race + cooperative checks), not the aspirational one.
- [ ] 4.2 CHANGELOG entry under the next release: "adapter timeout is
      now enforced; previously a hung adapter blocked the CLI".
