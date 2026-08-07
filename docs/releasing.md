# Releasing `@quicio/speck`

This document is the source of truth for cutting a release. The flow
is fully automated: pushing a tag triggers the publish workflow, which
runs the checks, publishes to the GitHub Packages registry, and
creates a GitHub Release with auto-generated notes.

## Versioning

We follow [Semantic Versioning](https://semver.org/).

- **Patch** (`0.2.x`): backwards-compatible bug fix.
- **Minor** (`0.x.0`): backwards-compatible feature; deprecations are
  allowed but no removals.
- **Major** (`x.0.0`): breaking change. Coordinate with consumers
  first; the README's "Legacy API" callouts must move into a removal
  entry in the CHANGELOG.

## Tagging

1. Update `package.json#version` to the new semver (e.g. `0.2.1`).
2. Move the `[Unreleased]` section in `CHANGELOG.md` into a dated
   release header.
3. Commit both with `chore(release): 0.2.1` (or whatever the version
   is).
4. Tag the commit: `git tag v0.2.1`.
5. Push the tag: `git push origin v0.2.1` (NOT `git push --tags` —
   push the single tag so we never accidentally release an
   intermediate commit).

Pushing the tag is the entire release action. The workflow takes it
from there.

## What the workflow does

`.github/workflows/publish.yml` runs on every `v*` tag push:

1. `pnpm install --frozen-lockfile`
2. `pnpm lint`
3. `pnpm typecheck`
4. `pnpm build`
5. `pnpm test`
6. `pnpm publish --no-git-checks` — pushes the tarball to the
   `npm.pkg.github.com` registry authenticated as
   `@quicio/speck`.
7. `softprops/action-gh-release@v2` — creates a GitHub Release with
   `generate_release_notes: true`. The notes come from PR titles and
   commit messages since the previous tag; review and edit them
   before sharing the release URL.

The publish job holds `permissions: { contents: write, packages: write }`
scoped to itself; the rest of the workflow is unaffected.

## Dry runs

Before tagging a real release, push a prerelease tag to validate the
pipeline end-to-end:

```bash
# Pin to the current commit.
git tag v0.2.1-rc.0
git push origin v0.2.1-rc.0
```

Watch the workflow run. When it finishes, install the prerelease in a
scratch project:

```bash
mkdir /tmp/scratch && cd /tmp/scratch
echo '{"name":"scratch","private":true}' > package.json
npm install --registry=https://npm.pkg.github.com @quicio/speck@0.2.1-rc.0
npx speck --help
```

When the dry run is green, delete the rc tag and (if published) the
prerelease package:

```bash
git tag -d v0.2.1-rc.0
git push origin :refs/tags/v0.2.1-rc.0
gh release delete v0.2.1-rc.0 --yes
```

(GitHub Packages has no UI to delete a single published version;
the workaround is to deprecate it via
`npm deprecate @quicio/speck@0.2.1-rc.0`.)

## Recovery from a failed publish

If `pnpm publish` succeeds but `softprops/action-gh-release@v2`
fails, the package is in the registry but no release exists yet.
Re-running the workflow re-publishes the same tarball (idempotent at
the registry) and re-creates the release.

If `pnpm publish` itself fails after lint / typecheck / build / test,
do NOT re-tag. Re-run the failed job from the Actions UI; pnpm
publish with `--no-git-checks` is safe to retry.

## Manual override

If you need to cut an out-of-band release (security advisory,
backwards-compatibility regression in 0.2.x), you can still publish
from a developer machine:

```bash
pnpm build
pnpm publish --no-git-checks --registry=https://npm.pkg.github.com
```

Authenticate with the registry first via
`npm login --registry=https://npm.pkg.github.com`. After the publish,
manually create the GitHub Release with `gh release create v0.2.1
--generate-notes`.
