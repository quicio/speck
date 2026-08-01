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
