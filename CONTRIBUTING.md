# Contributing

Thanks for contributing to `@quicio/speck`. This page covers the
toolchain, the local check sequence, the hook policy, and where to
find the release process.

## Toolchain

- **Node** ≥ 22 — see `.nvmrc`. The CI matrix runs on the latest Node
  22 LTS.
- **pnpm** ≥ 9 — see `package.json#packageManager`.
- **Biome** for lint and formatting (the `biome` devDependency pins
  the exact version).

## Setup

```bash
nvm use            # picks the Node version from .nvmrc
pnpm install       # installs dependencies
pnpm build         # produces dist/ for the CLI integration tests
```

## Pre-push hook

The repo ships a custom `pre-push` hook under `.githooks/` that
refuses to push when the working tree is dirty or a rebase is in
progress. Activate it once:

```bash
git config core.hooksPath .githooks
```

The numbered rules the hook cites live in
[`docs/workflow.md`](docs/workflow.md). Skim them before your first
push; the hook will refuse to run if you skip the prep.

## Local checks

Run them in this order. They match what CI does, in the same order.

```bash
pnpm lint          # biome (lint)
pnpm typecheck     # tsc --noEmit
pnpm build         # tsc emit to dist/
pnpm test          # vitest run (uses dist/cli.js for the CLI suite)
```

Optional: `pnpm test:coverage` to generate the V8 coverage report.

## Test layout

- `tests/*.test.ts` — vitest specs.
- `tests/fixtures/` — read-only example workspaces (Speck-native,
  OpenSpec, Spec Kit, mixed).
- `tests/invalid-fixtures/` — files that should trigger a diagnostic
  on purpose.
- `examples/custom-adapter/` — the third-party adapter example loaded
  by `tests/external-adapter.test.ts`.

When adding fixtures, prefer redacted real-world excerpts over
synthetic prose; the contract tests are easier to read when the
fixture looks like something an actual user would write.

## Style

Biome handles whitespace and import ordering. The repo's
`biome.json` is authoritative; do not hand-format past what Biome
auto-fixes.

`exactOptionalPropertyTypes`, `noUncheckedIndexedAccess`, and
`verbatimModuleSyntax` are all enabled in `tsconfig.json`. Code that
violates them will not typecheck.

## Releasing

The release process lives in
[`docs/releasing.md`](docs/releasing.md). Read it before tagging.
