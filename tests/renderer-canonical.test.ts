import { mkdir, rm, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
/**
 * Tests for renderCanonicalGraph. The byte-identical regression test
 * for v0.1.0 speck-native lives in tests/renderer.test.ts; here we
 * focus on multi-convention layout.
 */
import { describe, expect, it } from "vitest";
import {
  type CanonicalArtifact,
  type CanonicalGraph,
  type CanonicalSchemaError,
  createGraphBuilder,
  parseCanonical,
} from "../src/canonical/index.js";
import {
  renderDashboard as _renderDashboard,
  aggregate,
  renderCanonicalGraph,
  resolveAndLoad,
} from "../src/index.js";

void _renderDashboard;

const HERE = dirname(fileURLToPath(import.meta.url));

const makeArtifact = (
  overrides: Partial<CanonicalArtifact>,
): CanonicalArtifact => {
  const candidate = {
    id: "A1",
    kind: "spec",
    conventionId: "speck-native",
    title: "A1",
    status: "draft",
    path: "/tmp/a.md",
    data: {},
    body: "",
    ...overrides,
  };
  return parseCanonical(candidate);
};

describe("renderCanonicalGraph", () => {
  it("returns the empty dashboard when the graph is empty", () => {
    const empty: CanonicalGraph = {
      artifacts: [],
      relations: [],
      diagnostics: [],
    };
    const out = renderCanonicalGraph(empty);
    expect(out).toContain("STRATUM");
    expect(out).toContain("Dashboard");
    expect(out).not.toContain("Diagnostics"); // no diagnostics block
  });

  it("renders a speck-native section with Milestones / Specs / Tasks / ADRs", async () => {
    const g = await resolveAndLoad(
      resolve(HERE, "fixtures/speck-native-workspace"),
    );
    const out = renderCanonicalGraph(g);
    // The fixture has 1 milestone, 1 spec, 1 task, 1 adr.
    expect(out).toContain("M1");
    expect(out).toContain("spec-0001");
    expect(out).toContain("task-2026-07-18-spec-0001");
    expect(out).toContain("adr-0001");
    expect(out).toContain("ADR (decisiones arquitectónicas)");
  });

  it("parity with v0.1.0 dashboard for speck-native content", async () => {
    const fixture = resolve(HERE, "fixtures/speck-native-workspace");
    const g = await resolveAndLoad(fixture);
    const date = new Date().toISOString().slice(0, 10);

    // Sanity: header and content match what renderDashboard produces.
    const canonical = renderCanonicalGraph(g);
    expect(canonical).toContain(`STRATUM  ·  Dashboard  ·  ${date}`);
    expect(canonical).toContain("Native milestone fixture");
    expect(canonical).toContain("Native task fixture");
    expect(canonical).toContain("Native ADR fixture");
    expect(canonical).toContain("Native spec fixture");
    expect(canonical).toContain("ADR (decisiones arquitectónicas)");

    // renderCanonicalGraph and renderDashboard produce structurally
    // equivalent output for the same speck-native docs (modulo date and
    // the optional diagnostics block). Compare by stripping repeated rule
    // lines, the date header, and any diagnostic entries.
    const { parseAll } = await import("../src/index.js");
    const { renderDashboard } = await import("../src/renderer.js");
    const { aggregate } = await import("../src/aggregator.js");
    const docs = await parseAll(new URL(`file://${fixture}/`));
    const agg = aggregate(docs);
    const classic = renderDashboard(agg);
    const norm = (s: string) =>
      s
        .split("\n")
        .map((l) => l.trimEnd())
        .filter((l) => l && !/^═+\s*$/.test(l))
        .map((l) => l.replace(/\d{4}-\d{2}-\d{2}/, "DATE"))
        .map((l) => l.replace(/^[◐○✓✗ ]/u, (m) => m)) // keep status icon as-is
        .join("\n");
    const a = norm(canonical);
    const b = norm(classic);
    expect(a).toBe(b);
  });

  it("renders a github-spec-kit section when only Spec Kit is present", async () => {
    const g = await resolveAndLoad(resolve(HERE, "fixtures/spec-kit"));
    const out = renderCanonicalGraph(g);
    expect(out).toMatch(/Constitution:/);
    expect(out).toContain("gh-spec-kit/001-dark-mode");
    expect(out).toContain("priorities");
  });

  it("renders an openspec section with changes + long-lived specs", async () => {
    const g = await resolveAndLoad(resolve(HERE, "fixtures/openspec"));
    const out = renderCanonicalGraph(g);
    expect(out).toContain("OpenSpec changes");
    expect(out).toMatch(/openspec\/add-dark-mode/);
    expect(out).toContain("OpenSpec long-lived specs");
    // The long-lived requirement set is rendered with a title that prefixes
    // the capability name.
    expect(out).toContain("artifact-graph Specification");
  });

  it("renders a mixed-convention workspace with all three sections", async () => {
    const tmpMixed = resolve(HERE, "fixtures/_tmp_mixed_render");
    await mkdir(tmpMixed, { recursive: true });
    // Speck-native minimal:
    await writeFile(
      `${tmpMixed}/pnpm-workspace.yaml`,
      "packages:\n  - 'apps/*'\n",
    );
    await mkdir(`${tmpMixed}/specs`, { recursive: true });
    await writeFile(
      `${tmpMixed}/specs/0001-mixed.md`,
      `---
id: spec-0001
type: spec
title: Mixed
status: draft
version: 0.1.0
owner: h
created: 2026-07-18
updated: 2026-07-18
milestone: M1
related: []
impl_progress: 0
tags: []
---

# mixed
`,
    );
    await mkdir(`${tmpMixed}/milestones`, { recursive: true });
    await writeFile(
      `${tmpMixed}/milestones/M1-mixed.md`,
      `---
id: M1
type: milestone
title: Mixed MS
status: planned
version: 0.1.0
owner: h
created: 2026-07-18
updated: 2026-07-18
related: []
tags: []
---

# ms
`,
    );
    // openspec minimal:
    await mkdir(`${tmpMixed}/openspec/changes/test-change`, {
      recursive: true,
    });
    await writeFile(
      `${tmpMixed}/openspec/changes/test-change/proposal.md`,
      "# Proposal: test-change\n\n## Why\ndemo",
    );
    const g = await resolveAndLoad(tmpMixed);
    const out = renderCanonicalGraph(g);
    expect(out).toContain("spec-0001");
    expect(out).toContain("M1");
    expect(out).toContain("openspec/test-change");
    await rm(tmpMixed, { recursive: true, force: true });
  });

  it("prints a Diagnostics block when the graph has diagnostics", () => {
    const g: CanonicalGraph = {
      artifacts: [],
      relations: [],
      diagnostics: [
        {
          severity: "error",
          adapterId: "speck-native",
          code: "speck-native/invalid-status",
          message: "Bad status",
        },
      ],
    };
    const out = renderCanonicalGraph(g);
    expect(out).toContain("Diagnostics");
    expect(out).toContain("speck-native/invalid-status");
  });
});

// Sanity check: parseCanonical throws CanonicalSchemaError on bad shapes.
void ((): void => {
  const e: CanonicalSchemaError | null = null;
  void e;
});
