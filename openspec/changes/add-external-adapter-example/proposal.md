# Proposal: prove external adapter registration with a working example

## Why

The README promises that "plugin authors can register their own
adapter by importing the `adapterRegistry` and calling
`register(adapter)`". That promise is the core value of the adapter
architecture, and today nothing demonstrates it: no example, no test
loading a third-party adapter, and no documented path from
`speck.config.yaml` to a custom adapter module.

An undemonstrated extension point tends to rot. If external
registration breaks, no test fails; the first person to notice would
be a plugin author.

## What Changes

- Add `examples/custom-adapter/`: a minimal, runnable adapter
  (`ChangelogAdapter` or similar, ~60 lines) that indexes a trivial
  layout, registers itself, and renders alongside the built-ins.
- Add an integration test that imports the example adapter, registers
  it, runs `resolveAndLoad` over a fixture, and asserts its artifacts
  appear in the merged graph with the custom `conventionId`.
- Document the registration lifecycle in `docs/conventions.md`: when
  registration must happen relative to CLI startup, what `detect()`
  and `load()` must guarantee (per the adapter contract spec), and the
  current limitation that the CLI does not dynamically import adapter
  modules from config.
- If dynamic loading from `speck.config.yaml` is wanted (e.g. a
  `module:` field per convention entry), that is a separate follow-up
  change; this one documents the honest current state.

## Impact

- `examples/custom-adapter/` — new (adapter + fixture + README).
- `tests/external-adapter.test.ts` — new.
- `docs/conventions.md`, `README.md` — registration lifecycle
  documented; the README claim becomes verifiable.
- No changes to `src/`; this change proves the existing surface.
