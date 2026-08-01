# public-api Specification

## Purpose

Define the lifecycle of speck's public TypeScript API across the
0.2 → 0.4 window: one parsing stack, one error model, explicit
deprecation before removal.

## Requirements

### Requirement: Single YAML Parsing Stack

All frontmatter parsing MUST go through `src/util/fm.ts` (`js-yaml`
current major). The dependency tree MUST NOT contain a second YAML
parser or an unmaintained parser line.

#### Scenario: gray-matter leaves the tree

- **WHEN** `pnpm install` completes on 0.3.0
- **THEN** the lockfile contains no `gray-matter`, no `js-yaml@3.x`,
  and no `esprima`

#### Scenario: Legacy API output preserved

- **WHEN** `parseFrontmatter` runs over every fixture in
  `tests/fixtures/` after the reimplementation
- **THEN** the returned frontmatter and body are byte-identical to the
  gray-matter-era golden captures

### Requirement: Deprecation Before Removal

Every v0.1.0 exported symbol scheduled for removal MUST carry
`@deprecated` TSDoc naming its replacement for at least one full minor
version before it is removed.

#### Scenario: Editor warns the consumer

- **WHEN** a consumer imports `parseAll` from `@quicio/speck@0.3.0`
- **THEN** their editor shows the deprecation notice with the
  `resolveAndLoad` migration path
- **AND** the symbol still works exactly as in 0.2.0

### Requirement: One Error Model Going Forward

New public entry points MUST report problems as `Diagnostic` records,
never thrown aggregates. Throwing behavior is confined to the
deprecated v0.1.0 surface until its removal.

#### Scenario: No new throwing APIs

- **WHEN** a new export is added to `src/index.ts` in 0.3.x
- **THEN** its failure mode is a `Diagnostic[]` in the returned value,
  not an exception for per-file errors
