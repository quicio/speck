# Tasks: docs and developer-experience cleanup

## 1. README

- [ ] 1.1 Remove the duplicated "Conventions" and "License" sections;
      keep one of each.
- [ ] 1.2 Fix "four built-in conventions" to match the actual adapter
      count, or add the missing row if a fourth exists.
- [ ] 1.3 Move the "Frontmatter schema" and "Hierarchy" sections
      (native-only content) into `docs/conventions.md` under the
      speck-native heading; leave a one-line pointer in the README.
- [ ] 1.4 Re-read the final README top to bottom as a first-time user;
      every command shown must work on a fresh clone.

## 2. Node engines policy

- [ ] 2.1 Maintainer decision: relax `engines` to the real minimum or
      document the patch-level pin. Record the rationale either way.
- [ ] 2.2 Apply the decision to `package.json` and align
      `.nvmrc` and both workflow `node-version` fields with it.
- [ ] 2.3 Confirm `pnpm lint && pnpm typecheck && pnpm test` run on a
      machine with the declared minimum version.

## 3. Broken references and dead code

- [ ] 3.1 Write `docs/workflow.md` containing the numbered rules the
      pre-push hook cites (rule 1 "Commit first, reorganize later",
      rule 4 "Push only clean branches"), or update the hook text to
      drop the citation.
- [ ] 3.2 Remove `void mkdir; void writeFile;` and the corresponding
      unused imports from `src/cli.ts`; confirm lint passes without
      the workaround.

## 4. CONTRIBUTING.md

- [ ] 4.1 Write CONTRIBUTING.md: required toolchain (Node, pnpm),
      check commands, `.githooks` activation
      (`git config core.hooksPath .githooks`), and a pointer to
      `docs/releasing.md`.
- [ ] 4.2 Link CONTRIBUTING.md from the README.
