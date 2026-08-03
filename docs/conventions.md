# Conventions

`@quicio/speck` reads Markdown from three built-in conventions. Each one
ships as an `Adapter` that walks one source tree and emits canonical
artifacts. Adapters are pure: they never mutate user files.

## Auto-detection

When the CLI is invoked without `--convention` and there is no
`speck.config.yaml`, every registered adapter runs its `detect()` against
the workspace root and the matching ones are executed. Detection rules:

| Convention        | Detected when                                                                       |
|-------------------|------------------------------------------------------------------------------------|
| `speck-native`    | `pnpm-workspace.yaml` exists **and** at least one of `specs/`, `adr/`, `milestones/`, `tasks/` |
| `github-spec-kit` | `.specify/` exists at root, **or** `specs/` contains a `^\d{3}-[^/]+$` subdirectory   |
| `openspec`        | `openspec/changes/` exists, **or** `openspec/specs/` has at least one child     |

## speck-native

The Speck v0.1.0 layout — fully backward-compatible.

### Files indexed

| Path                             | Kind         | id format                       |
|----------------------------------|--------------|---------------------------------|
| `pnpm-workspace.yaml`             | (root marker) | —                             |
| `specs/<id>-<slug>.md`            | `spec`       | `spec-NNNN`                     |
| `adr/<id>-<slug>.md`              | `adr`        | `adr-NNNN`                      |
| `milestones/<id>-<slug>.md`       | `milestone`  | `M<n>`                          |
| `tasks/YYYY-MM-DD-id.md`          | `task`       | `task-YYYY-MM-DD-id`            |

Each file has YAML frontmatter validated by the v0.1.0 zod schema. The
adapter preserves native status strings verbatim (`draft`, `approved`,
`in_progress`, `stable`, `deprecated`, …).

### Relations emitted

- `parent-of`: milestone → spec, milestone → task.
- `related`: `related: [<id>]` entries on any document.

### Diagnostics

- `speck-native/invalid-frontmatter`
- `speck-native/invalid-status`
- `speck-native/duplicate-id`
- `speck-native/filename-mismatch`
- `speck-native/unknown-milestone`
- `speck-native/unknown-related`
- `speck-native/translate-error`
- `speck-native/aggregate-error`
- `speck-native/empty` (info)
- `speck-native/read-error`
- `speck-native/timeout` (warning; partial result on `AbortSignal`)

### Speck-native frontmatter

Every spec, ADR, milestone, and task is a Markdown file with a YAML
frontmatter block. The schema is the same across all four document
types.

#### Required fields (all doc types)

```yaml
---
id: spec-0001            # unique within type
type: spec               # spec | adr | milestone | task
title: "Short imperative title"
status: draft            # type-specific, see below
version: 0.1.0
owner: hugo
created: 2026-07-18
updated: 2026-07-18
tags: []
---
```

#### Type-specific fields

| Type | Extra required fields | Status enum |
|---|---|---|
| `spec` | `milestone` (M1), `related: [adr-0001]` | `draft`, `approved`, `in_progress`, `stable`, `deprecated` |
| `spec` (Domain) | `kind: domain` | same as `spec` |
| `spec` (Implementation) | `kind: implementation`, `related: [<domain-spec>]` | same as `spec` |
| `adr` | none | `proposed`, `accepted`, `superseded`, `rejected` |
| `milestone` | none | `planned`, `active`, `shipped`, `cancelled` |
| `task` | `milestone`, `related: [spec-0001]` | `todo`, `doing`, `done`, `blocked`, `cancelled` |

#### Optional: implementation progress (specs and tasks only)

```yaml
impl_progress: 0     # 0..100, integer
```

#### Optional: domain vs implementation kind (specs only)

```yaml
kind: domain             # Domain Spec: language-agnostic, defines behavior
kind: implementation     # Implementation Spec: TypeScript-specific, specializes a Domain Spec
```

If absent, defaults to `implementation` (backward compatible).

### Hierarchy

```
ADR
  ↓
Domain Spec (kind: domain)
  ↓
Implementation Spec (kind: implementation)
  ↓
Code
  ↓
Tests
```

Lower layers MUST be derivable from higher layers. Lower layers MUST
NOT contradict higher layers.

### Naming conventions

- Filenames: kebab-case, must match the frontmatter `id` (e.g.
  `spec-0001-vocabulary-schema.md` ↔ `id: spec-0001`).
- Specs reference each other via `related: [id-1, id-2, ...]`.
  Cross-references are validated at dashboard render time.
- The dashboard calculates `M%` progress as the average
  `impl_progress` of Implementation Specs in the milestone (Domain
  Specs are excluded).

## github-spec-kit

Indexes a Spec Kit workspace.

### Files indexed

| Path                                              | Kind                        | id format                                        |
|---------------------------------------------------|-----------------------------|--------------------------------------------------|
| `.specify/memory/constitution.md`                 | `spec-kit-constitution`     | `gh-spec-kit/constitution`                       |
| `specs/<###-feature>/spec.md`                     | `spec-kit-feature-spec`    | `gh-spec-kit/<feature>`                          |
| `specs/<###-feature>/plan.md`                     | `spec-kit-plan`            | `gh-spec-kit/<feature>/plan`                     |
| `specs/<###-feature>/tasks.md`                    | `spec-kit-tasks`           | `gh-spec-kit/<feature>/tasks`                    |

The `<###-feature>` segment must match `^\d{3}-[^/]+$`. Tasks progress is
computed from `- [ ]` / `- [x]` lines (`Math.round((done / total) * 100)`).
Priorities are parsed from headings of the form
`### User Story N - <title> (Priority: P<n>)`. Status is read from a
top-level `**Status**: <value>` line and defaults to `Draft`.

### Relations emitted

- `requires`: feature → plan.
- `realizes`: feature → tasks.
- `satisfies`: feature → constitution.

### Diagnostics

- `github-spec-kit/missing-spec` (warning)
- `github-spec-kit/empty` (info)
- `github-spec-kit/canonical-error`

## openspec

Indexes an OpenSpec workspace, both active changes and the long-lived
approved specs.

### Files indexed

| Path                                          | Kind                          | id format                                                              |
|-----------------------------------------------|-------------------------------|------------------------------------------------------------------------|
| `openspec/config.yaml`                        | (config, contributes `data.contextPresent`) | —                                  |
| `openspec/changes/<name>/proposal.md`        | `openspec-change` (groups)    | `openspec/<name>`                                                      |
| `openspec/changes/<name>/design.md`          | `openspec-capability`         | `openspec/<name>/design`                                               |
| `openspec/changes/<name>/tasks.md`           | `openspec-capability`         | `openspec/<name>/tasks` (with `implProgress`)                          |
| `openspec/changes/<name>/specs/<cap>/spec.md`| `openspec-requirement-set` / `openspec-scenario` | `openspec/<name>/specs/<cap>/<req>[/<scenario>]` |
| `openspec/changes/archive/<iso>-<name>/...`  | as above, but status `archived` | `openspec/<iso>-<name>[/...]`                                       |
| `openspec/specs/<capability>/spec.md`         | `openspec-requirement-set` / `openspec-scenario` (status `approved`) | `openspec/specs/<capability>/<req>[/<scenario>]` |

The `<name>` of a change folder MUST NOT be `archive` (that directory is a
special container for archived changes, scanned recursively).

Archived changes automatically emit a `supersedes` edge to the live change
with the same stripped name.

### Relations emitted

- `groups`: change → proposal/design/tasks.
- `groups`: change → in-change requirement sets.
- `parent-of`: requirement set → scenario.
- `supersedes`: archived change → live change.

### Diagnostics

- `openspec/invalid-config` (warning)
- `openspec/read-error`
- `openspec/canonical-error`

## Read-only contract

Adapters only read files. They never mutate the user's workspace. The
`load()` function returns a `LoadResult` with three arrays:

```ts
interface LoadResult {
  artifacts: ReadonlyArray<CanonicalArtifact>;
  relations: ReadonlyArray<Relation>;
  diagnostics: ReadonlyArray<Diagnostic>;
}
```

Per-file errors become diagnostics of severity `error`; the function does
not throw.

## The Canonical Artifact

Every adapter emits `CanonicalArtifact` objects:

```ts
interface CanonicalArtifact {
  id: string;                       // adapter-unique, stable across runs
  kind: ArtifactKind;                // see ARTIFACT_KINDS in src/canonical
  conventionId: string;              // e.g. "openspec"
  title: string;
  status: string;                    // native verbatim
  derivedCategory?: 'spec' | 'adr' | 'milestone' | 'task' | 'other';
  path: string;                      // absolute path
  data: Readonly<Record<string, unknown>>;  // adapter-specific raw frontmatter
  body: string;                      // markdown body
  implProgress?: number;             // 0..100 when the convention carries progress
}
```

Relations connect artifacts by id:

```ts
type RelationKind =
  | 'parent-of' | 'requires' | 'realizes' | 'groups'
  | 'supersedes' | 'related' | 'satisfies';
```

## speck.config.yaml reference

```yaml
conventions:
  - id: speck-native         # one of: speck-native, github-spec-kit, openspec
    enabled: true            # default: true when detected
    paths:
      root: .                # optional; defaults to the workspace root
  - id: github-spec-kit
    enabled: true
  - id: openspec
    enabled: false           # detected but disabled
output:
  json: false               # default: false
  asciiColor: true          # default: true
```

Unknown convention ids emit a `config/unknown-convention` diagnostic.

Diagnostics emitted during resolution appear in the merged graph; the CLI
prints them on stderr in both interactive and `--json` modes.

## Writing your own adapter

`@quicio/speck` ships three built-in adapters and exposes the same
`ConventionAdapter` interface to plugin authors. A working example lives
under `examples/custom-adapter/` (a `ChangelogAdapter` that indexes a
top-level `CHANGELOG.md`); the package's integration tests load it as a
real third-party adapter.

### The shape

```ts
import {
  adapterRegistry,
  type ConventionAdapter,
  type DetectContext,
  type LoadResult,
  type AdapterLoadOptions,
} from '@quicio/speck';

class MyAdapter implements ConventionAdapter {
  readonly id = 'my-convention';
  readonly displayName = 'My convention';

  async detect(root: string, _ctx: DetectContext): Promise<boolean> {
    // MUST be cheap. Stat paths, list directories. Do NOT read file bodies.
    return existsSync(join(root, 'MY_LAYOUT_MARKER'));
  }

  async load(root: string, opts: AdapterLoadOptions): Promise<LoadResult> {
    // Walk the workspace and return artifacts + relations + diagnostics.
    // Honor opts.signal?.aborted at the top of each loop iteration
    // (return partial + a `<id>/timeout` warning when aborted).
    // Per-file errors become diagnostics; this function never throws.
    return { artifacts: [], relations: [], diagnostics: [] };
  }
}

adapterRegistry.register(new MyAdapter());
```

### Lifecycle in three steps

1. **Import.** Import the file that calls
   `adapterRegistry.register(...)` somewhere reachable from your CLI
   entry. Import-time registration guarantees the resolver sees the
   adapter.
2. **Run.** Call `resolveAndLoad(rootDir)` (or `pnpm speck`). The
   resolver runs `detect()` for every registered adapter and only
   executes `load()` on those that match.
3. **Surface.** `artifacts` from your adapter merge into the same
   `CanonicalGraph` as the built-ins. Their `conventionId` keeps them
   grouped in the ASCII dashboard.

### Contract guarantees (from `convention-adapter-contract/spec.md`)

- `detect()` MUST NOT read the body of any candidate file; it MAY stat
  paths and read filenames.
- `load()` MUST return a `LoadResult` even when individual files fail;
  per-file errors become `Diagnostic` records.
- `Diagnostic.code` MUST be namespaced `<your-id>/<short-tag>`.
- `load()` SHOULD check `opts.signal?.aborted` cooperatively. If the
  caller passes a signal, aborting it must produce a clean partial
  result instead of a hang.

### Current limitation

The CLI does **not** dynamically import adapter modules listed in
`speck.config.yaml`. Plugin authors today must `import` their adapter
file explicitly (e.g. via a wrapper script, an ESM `import` from a
top-level file picked up by their toolchain, or a small bootstrap
script). Config-driven dynamic loading is tracked as a follow-up under
the OpenSpec change `add-external-adapter-example`.
