# project-docs Specification

## Purpose

Keep the repository's human-facing documentation internally
consistent, honest about tool requirements, and free of references to
files that do not exist.

## Requirements

### Requirement: README Consistency

The README MUST contain exactly one section per topic, and every count
or claim in it MUST match the code (number of adapters, CLI flags,
dependency names).

#### Scenario: Adapter count matches the registry

- **WHEN** the README states how many built-in conventions exist
- **THEN** the number equals `adapterRegistry.ids().length` at build
  time

#### Scenario: No duplicated sections

- **WHEN** the README is parsed for level-2 headings
- **THEN** no heading text appears twice

### Requirement: Documented Toolchain Floor

The `engines` field MUST reflect the real minimum the code needs, or
the repository MUST document why a stricter floor is enforced. Local
checks (`lint`, `typecheck`, `test`) MUST run on the documented
minimum version.

#### Scenario: Contributor on the documented minimum

- **WHEN** a contributor installs the exact Node version stated in
  CONTRIBUTING.md
- **THEN** `pnpm install`, `pnpm lint`, `pnpm typecheck`, and
  `pnpm test` all run without an engine-strict rejection

### Requirement: No Dangling Internal References

Hooks, comments, and docs MUST NOT cite repository files that do not
exist.

#### Scenario: Hook citations resolve

- **WHEN** any file under `.githooks/` references a path in the repo
- **THEN** that path exists on `main`
