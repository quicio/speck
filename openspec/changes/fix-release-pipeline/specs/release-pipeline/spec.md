# release-pipeline Specification

## Purpose

Guarantee that pushing a version tag produces a published package
without manual intervention, and that the release process is
documented and recoverable.

## Requirements

### Requirement: Tag-to-Package Pipeline

Pushing a tag matching `v*` MUST run lint, typecheck, build, and the
full test suite, then publish the package to GitHub Packages. Every
step in the workflow MUST have the permissions it needs; a step that
cannot succeed with the declared permissions MUST NOT exist in the
workflow.

#### Scenario: Release succeeds end-to-end

- **WHEN** a maintainer pushes a `v*` tag on a green `main`
- **THEN** the publish workflow completes with no failed or skipped
  steps
- **AND** the new version is installable from
  `https://npm.pkg.github.com` immediately after

#### Scenario: No permission-doomed steps

- **WHEN** the workflow file declares `permissions: contents: read`
- **THEN** no step in that workflow requires `contents: write`

### Requirement: Documented Release Process

The repository MUST contain `docs/releasing.md` describing the tagging
convention, what the workflow automates, how release notes are
produced, and the recovery procedure for a failed publish.

#### Scenario: A new maintainer can release

- **WHEN** a contributor with write access follows `docs/releasing.md`
- **THEN** they can produce a release without consulting the git
  history of workflow hotfixes

### Requirement: Pipeline Validated by Dry Run

Any structural change to the publish workflow MUST be validated with a
prerelease tag before the next real release.

#### Scenario: RC tag validates changes

- **WHEN** `.github/workflows/publish.yml` changes
- **THEN** a `v*-rc.*` tag is pushed and the workflow observed green
  before a non-rc tag is created
