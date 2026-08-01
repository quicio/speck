# Tasks: external adapter example

## 1. Example adapter

- [ ] 1.1 Create `examples/custom-adapter/changelog-adapter.ts`: a
      `ConventionAdapter` with `id = 'example-changelog'` that detects
      a `CHANGELOG.md` and emits one artifact per `## [version]`
      heading, no external dependencies.
- [ ] 1.2 Add `examples/custom-adapter/fixture/` with a small
      CHANGELOG and `examples/custom-adapter/README.md` showing the
      three steps: import, `adapterRegistry.register(...)`,
      `resolveAndLoad(...)`.

## 2. Integration test

- [ ] 2.1 Add `tests/external-adapter.test.ts`: register the example
      adapter (clearing it afterward to keep the singleton clean),
      run `resolveAndLoad` on the fixture, assert artifacts carry
      `conventionId = 'example-changelog'` and merge with built-in
      results.
- [ ] 2.2 Assert the contract invariants hold for the example:
      diagnostics namespaced `example-changelog/*`, `detect()` reads
      no file bodies, `load()` never throws on a malformed fixture.

## 3. Documentation

- [ ] 3.1 Add a "Writing your own adapter" section to
      `docs/conventions.md` covering the lifecycle and pointing at the
      example.
- [ ] 3.2 Update the README's Custom adapters paragraph to link the
      example, and state plainly that config-driven dynamic module
      loading is not implemented yet.
