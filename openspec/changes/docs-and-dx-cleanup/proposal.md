# Proposal: docs and developer-experience cleanup

## Why

Four small defects add friction for every reader and contributor:

1. **README inconsistent.** It says "the four built-in conventions"
   while the table lists three; it contains two "Conventions" sections
   and two "License" sections. Everything from "Frontmatter schema"
   down is v0.1.0 content that survived the multi-convention merge and
   now describes only the native convention as if it were the whole
   tool.
2. **Node pin blocks local development.** `engines: >=22.23.1` plus
   `engine-strict=true` makes `pnpm lint/typecheck/test` refuse to run
   on any Node below that patch level (observed locally on 22.22.3).
   No rationale for the patch-level floor is documented anywhere.
3. **Broken reference.** `.githooks/pre-push` cites `docs/workflow.md`
   twice; the file does not exist (`docs/` contains only
   `conventions.md`).
4. **Dead code.** `src/cli.ts` ends with `void mkdir; void writeFile;`
   plus a comment admitting it is a placeholder for a future
   `speck init`.

## What Changes

- Rewrite the README as a single coherent v0.2.0 document: one
  Conventions section, one License section, the native frontmatter
  schema moved to `docs/conventions.md` where the other conventions
  already live.
- Either relax `engines` to the honest floor (the lowest Node the code
  actually needs, e.g. `>=22`) or keep the patch pin and document the
  reason in a new CONTRIBUTING.md. Decision for the maintainer; the
  default proposed here is relaxing, since a library dependency should
  not dictate patch-level Node versions to consumers.
- Write `docs/workflow.md` with the rules the pre-push hook cites, or
  reword the hook to stop citing a nonexistent file.
- Delete the `void mkdir; void writeFile;` block and their imports;
  reintroduce them when `speck init` actually lands.
- Add a short CONTRIBUTING.md: toolchain versions, how to run checks,
  the hook policy, and the release pointer.

**Out of scope:** the README's Custom adapters section — covered by
the `add-external-adapter-example` change.

## Impact

- `README.md`, `docs/conventions.md`, `docs/workflow.md` (new),
  `CONTRIBUTING.md` (new), `.githooks/pre-push`, `src/cli.ts`,
  `package.json` (engines, if relaxed).
- No runtime behavior change.
