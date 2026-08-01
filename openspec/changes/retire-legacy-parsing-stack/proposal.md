# Proposal: retire the legacy parsing stack (target 0.3.0)

## Why

Two YAML parsing stacks coexist since 0.2.0:

- The new path: `src/util/fm.ts` on `js-yaml` 5.x (direct dependency,
  current upstream latest).
- The legacy path: `src/parser.ts` on `gray-matter@4.0.3`, which pins
  transitive `js-yaml@3.15.1` (unmaintained 3.x line) and drags
  `esprima` into the dependency tree.

The same split exists in error handling: the legacy parser throws
`AggregateError`, while the canonical model reports through
`Diagnostic` records. The CHANGELOG already flags this as
backward-compatibility debt. Keeping both stacks doubles the YAML
attack surface, keeps an unmaintained parser line in production
dependencies, and forces every contributor to know which error model
applies where.

## What Changes

- Reimplement `parseFrontmatter` / `parseAll` (the v0.1.0 public API)
  on top of `src/util/fm.ts`, preserving their exported signatures and
  thrown-error behavior for one more minor version.
- Drop `gray-matter` from `dependencies`; `js-yaml` 3.x and `esprima`
  leave the tree with it.
- Mark the throwing v0.1.0 API `@deprecated` in TSDoc, pointing to
  `resolveAndLoad` + `Diagnostic`. Removal is scheduled for 0.4.0 and
  stated in the CHANGELOG.
- Golden tests assert byte-identical parse results between the
  gray-matter output and the fm.ts reimplementation over all existing
  fixtures before the swap lands.

**Out of scope:** removing the v0.1.0 API in this change. 0.3.0
deprecates; 0.4.0 removes.

## Impact

- `src/parser.ts` — reimplemented over `fm.ts`; exports unchanged.
- `package.json` / `pnpm-lock.yaml` — `gray-matter` removed;
  dependency count drops from 4 to 3.
- `tests/parser.test.ts` — equivalence golden tests added.
- Consumers of `parseFrontmatter` / `parseAll`: no behavior change in
  0.3.0, deprecation warnings in editors, removal in 0.4.0.
