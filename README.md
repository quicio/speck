# @quicio/speck

Multi-convention documentation dashboard. Reads Markdown from Speck-native,
GitHub Spec Kit, and OpenSpec sources and renders a single ASCII dashboard.
Speck is a **read-only indexer/validator/visualizer** — it never modifies your
documents.

`@quicio/speck` is language- and domain-agnostic. It does not know about your
project's content — it knows about your project's **structure**: how the three
built-in conventions organize documents, and how those documents relate to
each other.

## Install

```bash
pnpm add -D @quicio/speck
```

Requires Node ≥ 22.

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

See [`docs/conventions.md`](docs/conventions.md) for the layout details of
each built-in convention, the `speck.config.yaml` reference, and the
authoring guide for custom adapters.

## Conventions

| Convention id        | Layout it indexes                                                                          |
|----------------------|-------------------------------------------------------------------------------------------|
| `speck-native`       | v0.1.0 Speck schema (the bundled `pnpm-workspace.yaml` + `specs/adr/milestones/tasks` tree) |
| `github-spec-kit`    | Spec Kit: `specs/[###-feature]/{spec,plan,tasks}.md` + `.specify/memory/constitution.md`   |
| `openspec`           | OpenSpec: `openspec/changes/<name>/...` + `openspec/specs/<capability>/spec.md`            |

Each convention is implemented as an `Adapter` (see
[`src/adapters`](src/adapters)). All adapters run by default; restrict with
`--convention=<id>` or a `speck.config.yaml` file.

The Speck-native frontmatter schema (required fields, status enums, the
ADR → Domain Spec → Implementation Spec hierarchy) lives in
[`docs/conventions.md`](docs/conventions.md#speck-native-frontmatter).

## Custom adapters

Plugin authors can register their own adapter by importing the
`adapterRegistry` and calling `register(adapter)`. The CLI picks up
everything reachable from the registry at startup. A working example
lives under [`examples/custom-adapter/`](examples/custom-adapter/) and
is covered by `tests/external-adapter.test.ts`.

> **Note:** the CLI does not currently load adapter modules listed in
> `speck.config.yaml`. You must `import` the adapter file from somewhere
> reachable (a wrapper script, a top-level ESM `import`, etc.) before
> `resolveAndLoad` runs. Dynamic config-driven loading is tracked as a
> follow-up.

## API

The current API uses `resolveAndLoad` + `renderCanonicalGraph`:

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

### Legacy API (deprecated)

The v0.1.0 symbols (`parseFrontmatter`, `parseAll`, `aggregate`,
`calculateMilestoneProgress`, `renderDashboard`) are still exported for
backward compatibility but are marked `@deprecated`. Errors are
reported through thrown `Error` instances (or `AggregateError` from
`parseAll`) instead of `Diagnostic` records. Removal is scheduled for
**0.4.0**; migrate by replacing:

```ts
const docs = await parseAll(root);
const agg = aggregate(docs);
const pct = calculateMilestoneProgress(agg.milestones['M1']);
const dash = renderDashboard(agg);
```

with:

```ts
import { resolveAndLoad, renderCanonicalGraph } from '@quicio/speck';

const graph = await resolveAndLoad(root);
const dash = renderCanonicalGraph(graph);
const m1 = graph.artifacts.find((a) => a.id === 'M1');
const pct = (m1?.data as { progress?: number } | undefined)?.progress ?? 0;
```

The canonical graph merges artifacts from every detected convention;
filter by `conventionId === 'speck-native'` when you only want the
native ones.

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

## Development

- Toolchain: Node ≥ 22, pnpm ≥ 9.
- Checks: `pnpm lint`, `pnpm typecheck`, `pnpm test`, `pnpm build`.
- Contribution guide: [CONTRIBUTING.md](CONTRIBUTING.md).
- Branch and push policy: [docs/workflow.md](docs/workflow.md).
- Release process: [docs/releasing.md](docs/releasing.md).

## License

MIT
