import chalk from "chalk";
import type { Aggregated, MilestoneGroup } from "./aggregator.js";
import { calculateMilestoneProgress } from "./aggregator.js";
import type { CanonicalArtifact, CanonicalGraph } from "./canonical/index.js";

const BAR_WIDTH = 10;

function progressBar(pct: number): string {
  const safePct = Math.min(100, Math.max(0, pct));
  const filled = Math.round((safePct / 100) * BAR_WIDTH);
  const empty = BAR_WIDTH - filled;
  return chalk.green("▓".repeat(filled)) + chalk.gray("░".repeat(empty));
}

/** Map a status string to a colored icon. Convention-specific defaults cover
 *  speck-native and a small set of common Spec Kit / OpenSpec values. */
function statusIcon(status: string, conventionId: string): string {
  void conventionId;
  switch (status.toLowerCase()) {
    case "draft":
    case "planned":
    case "todo":
    case "proposed":
      return chalk.gray("○");
    case "approved":
    case "doing":
    case "in_progress":
    case "active":
      return chalk.yellow("◐");
    case "stable":
    case "shipped":
    case "done":
    case "accepted":
      return chalk.green("✓");
    case "deprecated":
    case "superseded":
    case "cancelled":
    case "rejected":
    case "blocked":
      return chalk.red("✗");
    default:
      return " ";
  }
}

function formatPct(pct: number): string {
  return `${String(Math.round(pct)).padStart(3)}%`;
}

/**
 * @deprecated Use `renderCanonicalGraph(graph)` instead. Removal
 * scheduled for 0.4.0.
 */
export function renderDashboard(agg: Aggregated): string {
  const lines: string[] = [];
  const date = new Date().toISOString().slice(0, 10);

  lines.push("");
  lines.push(
    chalk.bold.cyan(
      "═══════════════════════════════════════════════════════════════",
    ),
  );
  lines.push(chalk.bold.cyan(`  STRATUM  ·  Dashboard  ·  ${date}`));
  lines.push(
    chalk.bold.cyan(
      "═══════════════════════════════════════════════════════════════",
    ),
  );
  lines.push("");

  const milestones = Object.values(agg.milestones).sort((a, b) =>
    a.milestone.frontmatter.id.localeCompare(b.milestone.frontmatter.id),
  );

  for (const group of milestones) {
    const fm = group.milestone.frontmatter;
    const pct = calculateMilestoneProgress(group);
    lines.push(
      `${chalk.bold(fm.id)} — ${fm.title.padEnd(28)} [${progressBar(pct)}]  ${String(pct).padStart(3)}%   ${chalk.cyan(fm.status)}`,
    );
    for (const spec of group.specs.sort((a, b) =>
      a.frontmatter.id.localeCompare(b.frontmatter.id),
    )) {
      lines.push(
        `    ${statusIcon(spec.frontmatter.status, "speck-native")} ${spec.frontmatter.id}  ${spec.frontmatter.title.padEnd(40)}   ${chalk.cyan(spec.frontmatter.status)}`,
      );
    }
    for (const task of group.tasks.sort((a, b) =>
      a.frontmatter.created.localeCompare(b.frontmatter.created),
    )) {
      lines.push(
        `    ${statusIcon(task.frontmatter.status, "speck-native")} ${chalk.gray(task.frontmatter.id)}  ${chalk.gray(task.frontmatter.title)}`,
      );
    }
    lines.push("");
  }

  if (agg.adrs.length > 0) {
    lines.push(chalk.bold("  ADR (decisiones arquitectónicas)"));
    for (const adr of agg.adrs.sort((a, b) =>
      a.frontmatter.id.localeCompare(b.frontmatter.id),
    )) {
      lines.push(
        `    ${statusIcon(adr.frontmatter.status, "speck-native")} ${adr.frontmatter.id}  ${adr.frontmatter.title.padEnd(40)}   ${chalk.cyan(adr.frontmatter.status)}`,
      );
    }
    lines.push("");
  }

  if (agg.orphans.length > 0) {
    lines.push(
      chalk.yellow(
        `  ⚠ ${agg.orphans.length} orphan(s) (specs/tasks without milestone):`,
      ),
    );
    for (const o of agg.orphans) {
      lines.push(`    ${o.frontmatter.id}  ${o.frontmatter.title}`);
    }
  }

  lines.push(
    chalk.bold.cyan(
      "═══════════════════════════════════════════════════════════════",
    ),
  );
  return lines.join("\n");
}

/**
 * Render a CanonicalGraph as the ASCII dashboard. Three layouts:
 *  - `speck-native` only → mirrors `renderDashboard` output (modulo date
 *    and any diagnostic block).
 *  - `github-spec-kit` only or present → "Features" section.
 *  - `openspec` only or present → "Changes" + "Long-lived specs" sections.
 *  - mixed → one labeled section per convention, separated by rules.
 */
export function renderCanonicalGraph(graph: CanonicalGraph): string {
  const lines: string[] = [];
  const date = new Date().toISOString().slice(0, 10);

  lines.push("");
  lines.push(
    chalk.bold.cyan(
      "═══════════════════════════════════════════════════════════════",
    ),
  );
  lines.push(chalk.bold.cyan(`  STRATUM  ·  Dashboard  ·  ${date}`));
  lines.push(
    chalk.bold.cyan(
      "═══════════════════════════════════════════════════════════════",
    ),
  );
  lines.push("");

  const byConvention = new Map<string, CanonicalArtifact[]>();
  for (const a of graph.artifacts) {
    const arr = byConvention.get(a.conventionId) ?? [];
    arr.push(a);
    byConvention.set(a.conventionId, arr);
  }
  const conventionOrder: string[] = [
    "speck-native",
    "github-spec-kit",
    "openspec",
  ]
    .filter((c) => byConvention.has(c))
    .concat(
      [...byConvention.keys()].filter(
        (c) => !["speck-native", "github-spec-kit", "openspec"].includes(c),
      ),
    );

  for (const cId of conventionOrder) {
    const artifacts = byConvention.get(cId) ?? [];
    if (cId === "speck-native") {
      renderSpeckNativeSection(lines, artifacts);
    } else if (cId === "github-spec-kit") {
      renderSpecKitSection(lines, artifacts);
    } else if (cId === "openspec") {
      renderOpenSpecSection(lines, artifacts);
    } else {
      renderGenericSection(lines, cId, artifacts);
    }
    lines.push("");
  }

  if (graph.diagnostics.length > 0) {
    lines.push(chalk.bold("  Diagnostics"));
    for (const d of graph.diagnostics) {
      const loc = d.location?.path ? ` (${d.location.path})` : "";
      const sev =
        d.severity === "error"
          ? chalk.red("error")
          : d.severity === "warning"
            ? chalk.yellow("warning")
            : chalk.gray("info");
      lines.push(
        `    ${sev.padEnd(20)} ${d.adapterId}/${chalk.cyan(d.code)} ${d.message}${loc}`,
      );
    }
    lines.push("");
  }

  lines.push(
    chalk.bold.cyan(
      "═══════════════════════════════════════════════════════════════",
    ),
  );
  return lines.join("\n");
}

/** Speck-native section — split by kind into Milestones / Specs / Tasks / ADRs. */
function renderSpeckNativeSection(
  lines: string[],
  artifacts: CanonicalArtifact[],
): void {
  const milestones = artifacts.filter((a) => a.kind === "milestone");
  const specs = artifacts.filter((a) => a.kind === "spec");
  const tasks = artifacts.filter((a) => a.kind === "task");
  const adrs = artifacts.filter((a) => a.kind === "adr");

  const sortedMs = milestones.slice().sort((a, b) => a.id.localeCompare(b.id));
  for (const m of sortedMs) {
    const linked = specs.filter((s) => (s.data as { milestone?: string }).milestone === m.id);
    const linkedTasks = tasks.filter((t) => (t.data as { milestone?: string }).milestone === m.id);
    const progress =
      typeof (m.data as { progress?: number }).progress === 'number'
        ? ((m.data as { progress?: number }).progress as number)
        : computeSpeckNativeMsProgress(linked);
    lines.push(
      `${chalk.bold(m.id)} — ${m.title.padEnd(28)} [${progressBar(progress)}]  ${formatPct(progress)}   ${chalk.cyan(m.status)}`,
    );
    for (const s of linked.slice().sort((a, b) => a.id.localeCompare(b.id))) {
      const impl = typeof s.implProgress === "number" ? s.implProgress : 0;
      lines.push(
        `    ${statusIcon(s.status, "speck-native")} ${s.id}  ${s.title.padEnd(40)}   ${chalk.cyan(s.status)}`,
      );
      void impl;
    }
    for (const t of linkedTasks
      .slice()
      .sort((a, b) => a.id.localeCompare(b.id))) {
      lines.push(
        `    ${statusIcon(t.status, "speck-native")} ${chalk.gray(t.id)}  ${chalk.gray(t.title)}`,
      );
    }
    lines.push("");
  }
  if (adrs.length > 0) {
    lines.push(chalk.bold("  ADR (decisiones arquitectónicas)"));
    for (const a of adrs.slice().sort((a, b) => a.id.localeCompare(b.id))) {
      lines.push(
        `    ${statusIcon(a.status, "speck-native")} ${a.id}  ${a.title.padEnd(40)}   ${chalk.cyan(a.status)}`,
      );
    }
    lines.push("");
  }
}

/** Mirror of calculateMilestoneProgress but operating on canonical artifacts. */
function computeSpeckNativeMsProgress(specs: CanonicalArtifact[]): number {
  const impls = specs.filter((s) => {
    const dataAny = s.data as Record<string, unknown>;
    return dataAny['kind'] !== 'domain';
  });
  if (impls.length === 0) return 0;
  const sum = impls.reduce(
    (acc, s) => acc + (typeof s.implProgress === 'number' ? s.implProgress : 0),
    0,
  );
  return Math.round(sum / impls.length);
}

/** Spec Kit section — one row per feature, with status + priorities + tasks progress. */
function renderSpecKitSection(
  lines: string[],
  artifacts: CanonicalArtifact[],
): void {
  const features = artifacts.filter((a) => a.kind === "spec-kit-feature-spec");
  const constitution = artifacts.find(
    (a) => a.kind === "spec-kit-constitution",
  );
  if (constitution) {
    lines.push(
      chalk.bold(
        `  Constitution: ${constitution.title} (${chalk.cyan(constitution.status)})`,
      ),
    );
    lines.push("");
  }
  for (const f of features.slice().sort((a, b) => a.id.localeCompare(b.id))) {
    const priorities = (
      (f.data as unknown as { priorities?: string[] }).priorities ?? []
    ).join(', ');
    const tasksRow = `${f.id}/tasks`;
    const planRow = `${f.id}/plan`;
    const tasksArtifact = artifacts.find((a) => a.id === tasksRow);
    const planArtifact = artifacts.find((a) => a.id === planRow);
    const progress =
      typeof tasksArtifact?.implProgress === "number"
        ? tasksArtifact.implProgress
        : 0;
    const bits: string[] = [];
    if (planArtifact) bits.push(`plan ${chalk.cyan(planArtifact.status)}`);
    if (tasksArtifact)
      bits.push(`tasks ${progressBar(progress)} ${formatPct(progress)}`);
    const meta = bits.length > 0 ? `  [${bits.join(", ")}]` : "";
    lines.push(
      `  ${statusIcon(f.status, "github-spec-kit")} ${chalk.bold(f.id)} — ${f.title} (${chalk.cyan(f.status)})${meta}`,
    );
    if (priorities) lines.push(`      priorities: ${priorities}`);
  }
}

/** OpenSpec section — changes grouped, then long-lived specs. */
function renderOpenSpecSection(
  lines: string[],
  artifacts: CanonicalArtifact[],
): void {
  const changes = artifacts.filter((a) => a.kind === "openspec-change");
  const reqSets = artifacts.filter(
    (a) => a.kind === "openspec-requirement-set",
  );
  const longLived = reqSets.filter((a) => {
    // Long-lived ids look like openspec/specs/<capability>/... — the first
    // segment after openspec/ is 'specs'. In-change ids look like
    // openspec/<change>/specs/<capability>/... — the first segment is the
    // change folder.
    const tail = a.id.slice('openspec/'.length);
    return tail.startsWith('specs/');
  });
  const inChanges = reqSets.filter((a) => !longLived.includes(a));

  if (changes.length > 0) {
    lines.push(chalk.bold("  OpenSpec changes"));
    for (const c of changes.slice().sort((a, b) => a.id.localeCompare(b.id))) {
      const progress = typeof c.implProgress === "number" ? c.implProgress : 0;
      lines.push(
        `    ${statusIcon(c.status, "openspec")} ${chalk.bold(c.id)} — ${c.title}  ${progressBar(progress)} ${formatPct(progress)}  ${chalk.cyan(c.status)}`,
      );
      const linked = inChanges.filter((r) => (r.data as { changeId?: string }).changeId === c.id);
      for (const r of linked.slice().sort((a, b) => a.id.localeCompare(b.id))) {
        lines.push(
          `        ${chalk.gray(r.id.split("/").slice(-1)[0])}  ${r.title}`,
        );
      }
    }
    lines.push("");
  }

  if (longLived.length > 0) {
    lines.push(chalk.bold("  OpenSpec long-lived specs"));
    for (const r of longLived
      .slice()
      .sort((a, b) => a.id.localeCompare(b.id))) {
      lines.push(
        `    ${statusIcon(r.status, "openspec")} ${r.title}  ${chalk.cyan(r.status)}`,
      );
    }
    lines.push("");
  }
}

/** Catch-all for unknown conventions. */
function renderGenericSection(
  lines: string[],
  cId: string,
  artifacts: CanonicalArtifact[],
): void {
  lines.push(chalk.bold(`  ${cId}`));
  for (const a of artifacts.slice().sort((a, b) => a.id.localeCompare(b.id))) {
    const ip = typeof a.implProgress === "number" ? a.implProgress : undefined;
    const pct = ip !== undefined ? `  ${formatPct(ip)}` : "";
    lines.push(
      `    ${statusIcon(a.status, cId)} ${a.id}  ${a.title}  ${chalk.cyan(a.status)}${pct}`,
    );
  }
}

/* (helpers remain available for future use via direct imports) */
