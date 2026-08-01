import { type SpawnSyncReturns, spawnSync } from "node:child_process";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
/**
 * Cross-convention integration tests against a persistent mixed
 * fixture (tests/fixtures/mixed-workspace/) that contains speck-native,
 * GitHub Spec Kit, and OpenSpec content side-by-side.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  type CanonicalGraph,
  renderCanonicalGraph,
  resolveAndLoad,
} from "../src/index.js";

const HERE = dirname(fileURLToPath(import.meta.url));
const MIXED = resolve(HERE, "fixtures/mixed-workspace");
const DIST_CLI = resolve(HERE, "../dist/cli.js");

interface ResultShape extends SpawnSyncReturns<string> {
  stdout: string;
  stderr: string;
}

function runCli(args: string[], cwd: string): ResultShape {
  return spawnSync("node", [DIST_CLI, ...args], {
    cwd,
    encoding: "utf-8",
    env: { ...process.env, NO_COLOR: "1", FORCE_COLOR: "0" },
  }) as ResultShape;
}

beforeAll(() => {
  // Sanity: the fixture exists on disk.
  mkdirSync(MIXED, { recursive: true });
});

afterAll(() => {
  // Best-effort cleanup of the tmp broken-file injected by 'reports
  // diagnostics for broken files across conventions'.
  for (const p of [
    join(MIXED, "specs/9999-broken.md"),
    join(MIXED, "openspec/specs/broken/spec.md"),
    join(MIXED, "specs/009-no-spec"),
    join(MIXED, "specs/009-no-spec/spec.md"),
  ]) {
    rmSync(p, { force: true });
  }
  for (const d of [
    join(MIXED, "openspec/specs/broken"),
    join(MIXED, "specs/009-no-spec"),
  ]) {
    rmSync(d, { recursive: true, force: true });
  }
});

describe("mixed-workspace: resolveAndLoad + renderCanonicalGraph", () => {
  it("loads artifacts from all three conventions", async () => {
    const g = await resolveAndLoad(MIXED);
    const conventions = new Set(g.artifacts.map((a) => a.conventionId));
    expect(conventions.has("speck-native")).toBe(true);
    expect(conventions.has("github-spec-kit")).toBe(true);
    expect(conventions.has("openspec")).toBe(true);
    // No error-diagnostics on a clean tree.
    expect(g.diagnostics.filter((d) => d.severity === "error")).toEqual([]);
  });

  it("emits every visible artifact kind in the dashboard", async () => {
    const g: CanonicalGraph = await resolveAndLoad(MIXED);
    const out = renderCanonicalGraph(g);
    // speck-native anchors
    expect(out).toContain("M1");
    expect(out).toContain("spec-0001");
    expect(out).toContain("task-2026-07-18-spec-0001");
    expect(out).toContain("adr-0001");
    // Spec Kit anchors
    expect(out).toContain("gh-spec-kit/001-multi-convention");
    // OpenSpec anchors
    expect(out).toContain("OpenSpec changes");
    expect(out).toMatch(/openspec\/roadmap-1\.0/);
    // Header
    expect(out).toContain("STRATUM");
  });
});

describe("cross-convention CLI integration", () => {
  it("renders the STRATUM header with three sections", () => {
    const result = runCli([], MIXED);
    expect(result.status).toBe(0);
    expect(result.stdout).toContain("STRATUM");
    expect(result.stdout).toContain("openspec/roadmap-1.0");
    expect(result.stdout).toContain("gh-spec-kit/001-multi-convention");
    expect(result.stdout).toContain("M1");
  });

  it("--json output round-trips all three conventions", () => {
    const result = runCli(["--json"], MIXED);
    expect(result.status).toBe(0);
    const parsed = JSON.parse(result.stdout) as {
      artifacts: Array<{ conventionId: string }>;
      relations: Array<unknown>;
      diagnostics: Array<unknown>;
    };
    const counts = parsed.artifacts.reduce<Record<string, number>>((acc, a) => {
      acc[a.conventionId] = (acc[a.conventionId] ?? 0) + 1;
      return acc;
    }, {});
    expect(counts['speck-native']).toBeGreaterThan(0);
    expect(counts['github-spec-kit']).toBeGreaterThan(0);
    // biome-ignore lint/complexity/useLiteralKeys: TS strict requires brackets.
    expect(counts['openspec']).toBeGreaterThan(0);
    expect(parsed.relations.length).toBeGreaterThan(0);
    expect(parsed.diagnostics).toEqual([]);
  });

  it("--convention=speck-native hides Spec Kit + OpenSpec from the dashboard", () => {
    const r = runCli(["--convention=speck-native"], MIXED);
    expect(r.status).toBe(0);
    expect(r.stdout).toContain("M1");
    expect(r.stdout).not.toContain("gh-spec-kit/001-multi-convention");
    expect(r.stdout).not.toContain("openspec/roadmap-1.0");
  });

  it("--convention=github-spec-kit hides speck-native + OpenSpec", () => {
    const r = runCli(["--convention=github-spec-kit"], MIXED);
    expect(r.status).toBe(0);
    expect(r.stdout).toContain("gh-spec-kit/001-multi-convention");
    expect(r.stdout).not.toContain("M1");
    expect(r.stdout).not.toContain("openspec/roadmap-1.0");
  });

  it("--convention=openspec hides speck-native + Spec Kit", () => {
    const r = runCli(["--convention=openspec"], MIXED);
    expect(r.status).toBe(0);
    expect(r.stdout).toContain("openspec/roadmap-1.0");
    expect(r.stdout).not.toContain("M1");
    expect(r.stdout).not.toContain("gh-spec-kit/001-multi-convention");
  });

  it("reports diagnostics for broken files across conventions", () => {
    // 1) Break a speck-native spec.
    writeFileSync(
      join(MIXED, "specs/9999-broken.md"),
      `---
id: spec-9999
type: spec
title: "Broken"
status: not_a_real_status
version: 0.2.0
owner: speck
created: 2026-07-18
updated: 2026-07-18
milestone: M1
related: []
impl_progress: 0
tags: []
---

# broken
`,
    );
    const r = runCli(["--json"], MIXED);
    expect(r.status).not.toBe(0);
    const stderr = r.stderr;
    expect(stderr).toContain("speck-native/invalid-status");
  });
});
