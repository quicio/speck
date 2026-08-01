# Tasks: speck multi-convention support

> Ordered implementation list. The order matters: foundational types
> and the adapter contract come before any adapter, and adapters
> before config/resolver, before dashboard retrofit, before CLI wiring.

## 1. Canonical artifact model (`src/canonical/`)

- [ ] 1.1 Create `src/canonical/artifact.ts` with `ArtifactKind` enum,
      `CanonicalArtifact` interface, `RelationKind` enum, and `Relation`
      interface as designed in `design.md` §"The Canonical Artifact Model".
      No runtime dependencies beyond TypeScript builtins.
- [ ] 1.2 Create `src/canonical/graph.ts` exporting `CanonicalGraph`,
      a `GraphBuilder` with `addArtifact`, `addRelation`, `merge`,
      `integrityCheck`, and `findById` methods. `integrityCheck` returns
      `Diagnostic[]` and never throws.
- [ ] 1.3 Create `src/canonical/diagnostics.ts` exporting `Diagnostic`,
      `DiagnosticSeverity`, `SourceLocation`, and helpers `info`,
      `warning`, `error`. Severity ordering (error > warning > info)
      implemented as a comparator.
- [ ] 1.4 Add `parseCanonical(input: unknown): CanonicalArtifact` that
      uses zod to validate the shape. On failure throws a
      `CanonicalSchemaError` (subclass of `Error`) wrapping the issues.
- [ ] 1.5 Unit-test `canonical/` in `tests/canonical.test.ts`. Cases:
      graph merge preserves ids, integrity-check flags a dangling
      relation, severity comparator orders correctly, `parseCanonical`
      rejects unknown kind.

## 2. Adapter contract (`src/adapters/contract.ts`)

- [ ] 2.1 Define `ConventionAdapter`, `AdapterLoadOptions`,
      `LoadResult`, `DetectContext`. Re-export `Diagnostic` and
      `SourceLocation` from `canonical/diagnostics.ts`.
- [ ] 2.2 Define `AdapterRegistry`: a small singleton that maps id →
      constructor, exposes `register(adapter)`, `get(id)`, `all()`.
      Built-in adapters register themselves at module load.
- [ ] 2.3 Add `runAdapter(adapterId, root, opts)` helper that wraps a
      `load()` call, applies the timeout from `opts.signal` (default
      5 s), and converts any `CanonicalSchemaError` into a
      `Diagnostic` with code `<adapterId>/canonical-error`.
- [ ] 2.4 Unit-test the registry: `register` then `get` returns the
      same instance; `all()` returns at least the three built-ins
      (`speck-native`, `github-spec-kit`, `openspec`) after they
      register themselves.


## 3. SpeckNativeAdapter (`src/adapters/speck-native.ts`)

- [ ] 3.1 Create `src/adapters/speck-native.ts` exporting
      `class SpeckNativeAdapter implements ConventionAdapter` with
      `id = 'speck-native'`, `displayName = 'Speck (native v0.1.0)'`.
- [ ] 3.2 Implement `detect(root)` to match the v0.1.0 CLI rule:
      `pnpm-workspace.yaml` + at least one of `specs/adr/milestones/tasks`.
- [ ] 3.3 Implement `load(root)`: call `parseAll(root)` from the
      existing parser, translate each `ParsedDoc` to a
      `CanonicalArtifact`. Reuse the existing zod schema via
      `frontmatterSchema`. Emit `relations` from
      `aggregate()`'s grouping plus `related:` edges.
- [ ] 3.4 Convert each `parseAll` error into a `Diagnostic` with the
      `code = 'speck-native/...'` family. Map: `invalid-status`,
      `unknown-milestone`, `duplicate-id`, `filename-mismatch`,
      `unknown-related`, `aggregate-conflict`.
- [ ] 3.5 Re-export the adapter's class from a top-level
      `src/adapters/index.ts`. Add `src/adapters` to the `tsconfig`
      `include` list if not already covered by `src/**/*`.

## 4. GitHubSpecKitAdapter (`src/adapters/github-spec-kit.ts`)

- [ ] 4.1 Add a tiny internal frontmatter extractor (`src/util/fm.ts`)
      that wraps `js-yaml` and rejects `gray-matter`-style language
      engines. Tolerates CRLF and BOM in input.
- [ ] 4.2 Implement `GitHubSpecKitAdapter` with `detect()` per
      `github-spec-kit-adapter/spec.md` §"Detect Spec Kit convention".
- [ ] 4.3 Implement `load()` reading `specs/<feature>/{spec,plan,tasks}.md`
      and `.specify/memory/constitution.md`. Translate each to
      canonical artifacts per the table in `design.md`.
- [ ] 4.4 Implement status inference, priority parsing, and tasks
      progress calculation as separate pure functions
      (`parseSpecKitStatus`, `parseSpecKitPriorities`, `countTasksProgress`)
      for easy testing.
- [ ] 4.5 Emit `Diagnostic` with `code = 'github-spec-kit/...'` family
      for missing spec, missing status, missing tasks file, etc.
- [ ] 4.6 Add fixtures under
      `tests/fixtures/spec-kit/{simple-feature,with-status,with-tasks}/`
      using redacted excerpts from the GitHub Spec Kit template repo.

## 5. OpenSpecAdapter (`src/adapters/openspec.ts`)

- [ ] 5.1 Implement `OpenSpecAdapter` with `detect()` per the rules in
      `openspec-adapter/spec.md`.
- [ ] 5.2 Implement `load()` to walk `openspec/changes/<name>/`,
      collect `proposal.md`, `design.md`, `tasks.md`,
      `specs/<capability>/spec.md`. Translate each into
      canonical artifacts per `design.md` §"OpenSpecAdapter".
- [ ] 5.3 Implement `parseOpenSpecRequirement` and
      `parseOpenSpecScenario` as pure functions. Each `### Requirement:`
      block becomes one `openspec-requirement-set`; each
      `#### Scenario:` inside it becomes an `openspec-scenario`.
- [ ] 5.4 Implement `computeChangeProgress(tasksMarkdown: string): number`
      using the same `(done / total) * 100` rule as Spec Kit tasks.
- [ ] 5.5 Implement archive supersession detection: when both
      `openspec/changes/archive/<iso-date>-<name>/` and
      `openspec/changes/<name>/` exist, emit `supersedes` edges.
- [ ] 5.6 Read `openspec/config.yaml` if present; record
      `data.contextPresent = !!config.context`.
- [ ] 5.7 Add fixtures under
      `tests/fixtures/openspec/{active-change,archived-change,long-lived-specs}/`.


## 6. Source configuration (`src/config/source.ts`)

- [ ] 6.1 Define the `speck.config.yaml` schema with zod,
      `SourceConfigSchema`, exported as `SourceConfig` TS type.
- [ ] 6.2 Implement `loadConfig(root): Promise<SourceConfig | null>`;
      supports `SPECK_CONFIG_PATH` override.
- [ ] 6.3 Implement `resolveAdapters(root, config, cliFlag): string[]`:
      - When `cliFlag` is set, returns just that id, validated.
      - When `config` is null, runs every registered adapter's
        `detect()` and returns the matching ids.
      - When `config` is set, returns the ids where `enabled !== false`
        AND `detect()` returns true. Override detection with
        `config.conventions[].paths.root` if provided.
- [ ] 6.4 Unit tests in `tests/source-configuration.test.ts`:
      config-present disables an otherwise-detectable adapter; missing
      config falls back to detect; `--convention=unknown` exits 1.

## 7. Adapter resolver (`src/adapter-resolver.ts`)

- [ ] 7.1 Implement `resolveAndLoad(root, opts)` that:
      - Loads `SourceConfig` via `loadConfig`.
      - Resolves adapter ids via `resolveAdapters`.
      - For each id, calls `runAdapter`.
      - Merges results into a single `CanonicalGraph`
        (artifacts, relations, diagnostics).
- [ ] 7.2 Implement deterministic ordering: artifacts sorted by
      `(conventionId, kind, id)`. Relations sorted by `(from, to, kind)`.
      Diagnostics by `(severity desc, adapterId, code, path)`.
- [ ] 7.3 Unit-test the resolver end-to-end on a tiny mixed-fixture
      workspace built in `tests/fixtures/mixed-workspace/`.

## 8. Diagnostics and rendering (`src/renderer.ts` retrofit)

- [ ] 8.1 Add `renderCanonicalGraph(graph: CanonicalGraph): string`
      next to the existing `renderDashboard`. Internal refactor: split
      the existing renderer into pure helpers (`progressBar`,
      `statusIcon`) so both entry points reuse them.
- [ ] 8.2 Implement the per-convention sectioning logic for
      `renderCanonicalGraph`. Native data uses the existing layout;
      Spec Kit and OpenSpec get their own layouts as designed.
- [ ] 8.3 Preserve v0.1.0 output: when the graph contains only
      speck-native artifacts, `renderCanonicalGraph` output is
      byte-identical to `renderDashboard` output (modulo the date).
      Add a regression test `tests/renderer-canonical.test.ts` that
      asserts this from fixtures.
- [ ] 8.4 Add a `Diagnostic` report block at the bottom of the
      ASCII dashboard when diagnostics are present.


## 9. CLI and public API

- [ ] 9.1 `src/cli.ts`: replace the v0.1.0 pipeline with
      `resolveAndLoad` followed by `renderCanonicalGraph`. Keep the
      "walk-up until a speck-native workspace is found" rule for
      backward compatibility when `--convention` is unset and only the
      native adapter is detected.
- [ ] 9.2 Add `--convention=<id>` and `--json` flags. Preserve the
      existing `--help` shape; add new flags below the existing
      description.
- [ ] 9.3 Update `src/index.ts` to re-export v0.1.0 symbols alongside
      the new exports: `loadCanonical`, `renderCanonicalGraph`,
      `AdapterRegistry`, all canonical types from `src/canonical/...`,
      and `SourceConfig` from `src/config/source.ts`.
- [ ] 9.4 Add `src/index.ts` test asserting every export exists and is
      callable from a CJS/ESM consumer (use vitest's `import`).

## 10. Dependencies and packaging

- [ ] 10.1 Add `js-yaml` to `dependencies` in `package.json`. Drop
      `gray-matter` (and update `pnpm-lock.yaml` via `pnpm install`).
      Type-only import `@types/js-yaml` in `devDependencies`.
- [ ] 10.2 Bump `package.json#version` from `0.1.0` to `0.2.0`.
      Update `README.md` install/usage block to mention v0.2.0
      (existing Speck-native users keep the same `pnpm speck` command).
- [ ] 10.3 Add new keywords to `package.json` keywords list:
      `openspec`, `spec-kit`, `multi-convention`, `adapter`. Keep the
      existing entries.

## 11. Cross-convention integration tests

- [ ] 11.1 Add fixture `tests/fixtures/mixed-workspace/` containing:
      one Speck-native spec/milestone/ADR, one Spec Kit feature with
      plan+tasks, one OpenSpec change with proposal+design+tasks+spec.
      Each is small (≤30 lines per file) and redacted.
- [ ] 11.2 Add `tests/cross-convention-cli.test.ts` that runs the CLI
      against the mixed workspace and asserts:
      - exit code 0
      - stdout contains `STRATUM` (preserved v0.1.0 header), `Spec Kit`,
        `OpenSpec`
      - the canonical JSON output is valid JSON containing three
        artifacts with distinct `conventionId` values
- [ ] 11.3 Add `tests/cross-convention-errors.test.ts` that injects one
      broken file per convention and asserts each adapter emits its
      expected `Diagnostic` code.

## 12. Final verification

- [ ] 12.1 `pnpm test` passes (all new + existing tests).
- [ ] 12.2 `pnpm typecheck` passes with strict TS settings preserved.
- [ ] 12.3 `pnpm lint` passes after `biome` rules are reviewed for the
      new modules.
- [ ] 12.4 `pnpm build` produces `dist/` matching the new `exports`
      map in `package.json`.
- [ ] 12.5 Manually run the new CLI against the OpenSpec public repo
      (`github.com/Fission-AI/OpenSpec`) to confirm the openspec
      adapter handles a real-world tree. Capture before/after ASCII
      output and attach to the PR description.

## 13. Documentation

- [ ] 13.1 Update `README.md` with a "Conventions" section that links
      to a new `docs/conventions.md` page.
- [ ] 13.2 Write `docs/conventions.md` covering: auto-detection
      rules, `speck.config.yaml` reference, the per-adapter artifact
      mapping table from `design.md`, and the CLI flags
      (`--convention`, `--json`).
- [ ] 13.3 Add a CHANGELOG.md entry under v0.2.0 listing the new
      capabilities (canonical model, three adapters, config file,
      renderer retrofit, JSON output).
- [ ] 13.4 Add `examples/speck.config.yaml` to the repo root showing
      the common mixed-convention case.

