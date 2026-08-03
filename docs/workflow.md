# Branch & commit workflow

This document is the source of truth for the numbered rules the
`.githooks/pre-push` script cites. Read it once before your first push;
the hook will refuse to run if you skip the prep.

## 1. Commit first, reorganize later

When you start a change, commit what you have before restructuring.
Large multi-file reorganizations (file moves, mass renames) are easier
to review as a separate commit from the actual content change. The
pre-push hook refuses to push with uncommitted changes so you don't
accidentally leak in-progress work.

## 2. One logical change per commit

If your commit message needs "and" in it, split the commit. The CI
build runs lint, typecheck, build, and test on every push; mixed
commits make failures hard to bisect.

## 3. Conventional Commits

Use the [Conventional Commits](https://www.conventionalcommits.org/)
shape:

```
<type>(<scope>): <imperative summary>

<body explaining the why>

<footer>
```

The `<type>` is one of `feat`, `fix`, `chore`, `docs`, `refactor`,
`test`, `build`, `ci`, `perf`. The scope is optional but encouraged
(`feat(renderer)`, `fix(adapter-timeout)`).

## 4. Push only clean branches

Before pushing, run the local checks yourself:

```bash
pnpm lint && pnpm typecheck && pnpm test
```

If any of these fail, fix them before opening a PR. The CI will run
the same checks and fail otherwise.

## 5. PR review

Every PR needs at least one approval. Reviewers check:

- The PR description explains the **why**, not just the **what**.
- New code paths have tests.
- Public API changes are flagged in the PR title with `!` so a
  release note is generated automatically.
- CHANGELOG entries follow the existing format (see the most recent
  release).

## Bypassing the hook

`git push --no-verify` skips the pre-push check. Document the reason
in the commit message so reviewers know why the safety net was off.
