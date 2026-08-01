# Tasks: fix and validate the release pipeline

## 1. Decide the release model

- [ ] 1.1 Maintainer decision: manual releases (`gh release create`,
      remove the workflow step) or automated (`contents: write`, keep
      the step, delete the manual habit). Record the decision in
      `docs/releasing.md`.

## 2. Fix the workflow

- [ ] 2.1 Apply the decision to `.github/workflows/publish.yml`.
      If manual: delete the `softprops/action-gh-release` step and its
      comment block. If automated: set `permissions.contents: write`
      and re-enable `generate_release_notes`.
- [ ] 2.2 Keep `packages: write` scoped to the publish job only.
- [ ] 2.3 Verify `pnpm publish --no-git-checks` is still needed after
      the tag-based checkout; remove the flag if a clean checkout makes
      it redundant.

## 3. End-to-end dry run

- [ ] 3.1 Push a prerelease tag (`v0.2.1-rc.0`) and confirm the
      workflow completes: lint, typecheck, build, test, publish.
- [ ] 3.2 Install the published prerelease in a scratch project from
      `npm.pkg.github.com` and run `speck --help` to confirm the
      binary works as packaged.
- [ ] 3.3 Delete the rc tag/package or mark it prerelease, per the
      registry's retention rules.

## 4. Document

- [ ] 4.1 Write `docs/releasing.md`: tagging convention, workflow
      behavior, notes authoring, and the recovery procedure for a
      failed publish (re-tag versus re-run).
- [ ] 4.2 Link `docs/releasing.md` from the README's development
      section.
