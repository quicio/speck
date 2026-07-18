# @quicio/speck

Spec/ADR/milestone/task dashboard for spec-driven projects. Reads Markdown files with a standardized frontmatter schema and renders an ASCII dashboard.

`@quicio/speck` is language- and domain-agnostic. It does not know about your project's content — it knows about your project's **structure**: specs, ADRs, milestones, tasks.

## Install

```bash
pnpm add -D @quicio/speck
```

## Usage

Once installed, run:

```bash
pnpm speck
```

The CLI walks up from the current directory looking for a Stratum-style workspace (a `pnpm-workspace.yaml` and a `specs/` directory). When found, it reads `specs/`, `adr/`, `milestones/`, and `tasks/` and renders the dashboard.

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
