# Tasks: retire the legacy parsing stack

## 1. Prove equivalence first

- [ ] 1.1 Add golden tests capturing `parseFrontmatter` output
      (frontmatter object + body string) for every fixture under
      `tests/fixtures/`, produced by the current gray-matter path.
- [ ] 1.2 Include edge cases: CRLF line endings, BOM, empty body,
      frontmatter-only file, and the invalid fixture
      (`tests/invalid-fixtures/spec-missing-id.md`).

## 2. Swap the implementation

- [ ] 2.1 Reimplement `parseFrontmatter` in `src/parser.ts` using the
      extractor from `src/util/fm.ts`. Keep the thrown `Error`
      messages' prefixes stable (`Expected standard YAML frontmatter`,
      `Invalid frontmatter in`).
- [ ] 2.2 Run the golden tests: output must match the captured
      gray-matter results byte for byte.
- [ ] 2.3 Remove `gray-matter` from `package.json` dependencies and
      refresh `pnpm-lock.yaml`. Verify `js-yaml@3.x` and `esprima`
      are gone from the lockfile.

## 3. Deprecate the throwing API

- [ ] 3.1 Add `@deprecated` TSDoc to `parseFrontmatter`, `parseAll`,
      `aggregate`, `calculateMilestoneProgress`, and `renderDashboard`,
      each pointing at the canonical replacement.
- [ ] 3.2 CHANGELOG 0.3.0 entry: deprecation notice with the 0.4.0
      removal date and a migration snippet
      (`parseAll` → `resolveAndLoad` + filtering `speck-native`
      artifacts).
- [ ] 3.3 README: move the v0.1.0 API section under a "Legacy API
      (deprecated)" heading.

## 4. Verify

- [ ] 4.1 `pnpm test`, `pnpm typecheck`, `pnpm lint`, `pnpm build`
      green.
- [ ] 4.2 `pnpm ls gray-matter esprima js-yaml` shows only
      `js-yaml@5.x`.
