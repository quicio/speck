# @quicio/speck

Multi-convention documentation dashboard. Reads Markdown from Speck-native,
GitHub Spec Kit, and OpenSpec sources and renders a single ASCII dashboard.
Speck is a **read-only indexer/validator/visualizer** — it never modifies your
documents.

`@quicio/speck` is language- and domain-agnostic. It does not know about your
project's content — it knows about your project's **structure**: how the four
built-in conventions organize documents, and how those documents relate to
each other.

## Install

```bash
pnpm add -D @quicio/speck
```

Requires Node ≥ 22.23.1.

## Quick start

```bash
pnpm speck
```

The CLI walks up from the current directory looking for a `pnpm-workspace.yaml`
(Stratum-style root). When found, it auto-detects which conventions apply and
renders the combined dashboard. The graph can also be emitted as JSON:

```bash
pnpm speck --json > dashboard.json
```

See [`docs/conventions.md`](docs/conventions.md) for the layout details of each
built-in convention and the reference for `speck.config.yaml`.

## Conventions

| Convention id        | Layout it indexes                                                                          |
|----------------------|-------------------------------------------------------------------------------------------|
| `speck-native`       | v0.1.0 Speck schema (the bundled `pnpm-workspace.yaml` + `specs/adr/milestones/tasks` tree) |
| `github-spec-kit`    | Spec Kit: `specs/[###-feature]/{spec,plan,tasks}.md` + `.specify/memory/constitution.md`   |
| `openspec`           | OpenSpec: `openspec/changes/<name>/...` + `openspec/specs/<capability>/spec.md`            |

Each convention is implemented as an `Adapter` (see
[`src/adapters`](src/adapters)). All adapters run by default; restrict with
`--convention=<id>` or a `speck.config.yaml` file.

## Custom adapters

Plugin authors can register their own adapter by importing the
`adapterRegistry` and calling `register(adapter)`. The CLI will pick the adapter
up when it's reachable from a `speck.config.yaml` or the registry at startup.

## API

v0.1.0 symbols (`parseFrontmatter`, `parseAll`, `aggregate`,
`calculateMilestoneProgress`, `renderDashboard`) continue to work and are
additive with the new multi-convention API:

```ts
import {
  resolveAndLoad,
  renderCanonicalGraph,
} from '@quicio/speck';

const graph = await resolveAndLoad('/path/to/workspace');
const dashboard = renderCanonicalGraph(graph);
```

The new types (`CanonicalArtifact`, `Relation`, `Diagnostic`, `CanonicalGraph`)
live in `src/canonical/` and are re-exported from the package root.

## Conventions file

Declare which conventions apply in a workspace by adding a `speck.config.yaml`:

```yaml
conventions:
  - id: speck-native
    enabled: true
  - id: github-spec-kit
    enabled: true
  - id: openspec
    enabled: true
```

Override the config path with the `SPECK_CONFIG_PATH` environment variable.
See [`examples/speck.config.yaml`](examples/speck.config.yaml) for a more
detailed example.

## CLI flags

| Flag                      | Description                                                          |
|--------------------------|----------------------------------------------------------------------|
| `--convention=<id>`       | Restrict detection to a single adapter (built-in ids shown by `--help`). |
| `--json`                  | Print the canonical graph as JSON instead of the ASCII dashboard.    |
| `-h, --help`              | Show the help block.                                                 |

Exit code is `0` when no error-diagnostics are present, `1` otherwise.

## License

MIT.

## Frontmatter schema

Every spec, ADR, milestone, and task is a Markdown file with a YAML frontmatter block. The schema is the same across all four document types.

### Required fields (all doc types)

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

### Type-specific fields

| Type | Extra required fields | Status enum |
|---|---|---|
| `spec` | `milestone` (M1), `related: [adr-0001]` | `draft`, `approved`, `in_progress`, `stable`, `deprecated` |
| `spec` (Domain) | `kind: domain` | same as `spec` |
| `spec` (Implementation) | `kind: implementation`, `related: [<domain-spec>]` | same as `spec` |
| `adr` | none | `proposed`, `accepted`, `superseded`, `rejected` |
| `milestone` | none | `planned`, `active`, `shipped`, `cancelled` |
| `task` | `milestone`, `related: [spec-0001]` | `todo`, `doing`, `done`, `blocked`, `cancelled` |

### Optional: implementation progress (specs and tasks only)

```yaml
impl_progress: 0     # 0..100, integer
```

### Optional: domain vs implementation kind (specs only)

```yaml
kind: domain             # Domain Spec: language-agnostic, defines behavior
kind: implementation     # Implementation Spec: TypeScript-specific, specializes a Domain Spec
```

If absent, defaults to `implementation` (backward compatible).

## Hierarchy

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

Lower layers MUST be derivable from higher layers. Lower layers MUST NOT contradict higher layers.

## Conventions

- Filenames: kebab-case, must match the frontmatter `id` (e.g. `spec-0001-vocabulary-schema.md` ↔ `id: spec-0001`).
- Specs reference each other via `related: [id-1, id-2, ...]`. Cross-references are validated at dashboard render time.
- The dashboard calculates `M%` progress as the average `impl_progress` of Implementation Specs in the milestone (Domain Specs are excluded).

## Why "speck"?

It's a unit of measurement for specs. Short, unique, easy to type (`pnpm speck`).

## License

MIT
