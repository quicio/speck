# Proposal: fix and validate the release pipeline

## Why

`.github/workflows/publish.yml` declares `permissions: contents: read`
but includes a `softprops/action-gh-release@v2` step. Creating a GitHub
release requires `contents: write`, so the step fails with 403 on the
next tag push. The workflow's own comment says release notes are
written manually via `gh release create`, which makes the step
redundant as well as broken.

The last three commits on `main` are all patches to this workflow
(disable release notes, skip git-checks, reorder build before test).
That pattern indicates the pipeline has been fixed reactively per
failure and has never been validated end-to-end.

## What Changes

- Remove the `softprops/action-gh-release` step (releases stay manual
  via `gh release create`, which is the documented path), or, if
  automated releases are preferred, grant `contents: write` and delete
  the manual path. One path, not two.
- Validate the full pipeline with a dry run: a prerelease tag
  (e.g. `v0.2.1-rc.0`) must go from tag push to a published GitHub
  Package without manual intervention.
- Document the release process in `docs/releasing.md`: who tags, what
  the workflow does, how notes are written, and how to recover from a
  failed publish.

**Decision required (human):** manual releases via `gh` versus fully
automated releases in the workflow. This proposal defaults to manual
(matches current comments and habits) but the maintainer should
confirm before implementation.

## Impact

- `.github/workflows/publish.yml` — remove or fix the release step.
- `docs/releasing.md` — new.
- No source code changes; no package consumer impact beyond releases
  actually succeeding.
