#!/usr/bin/env node
/**
 * CLI entry point.
 *
 * pnpm speck — render the ASCII dashboard for the current workspace.
 *
 * Flags:
 *   --convention=<id>   Limit detection to a single adapter.
 *   --json              Print the CanonicalGraph JSON to stdout; suppress the
 *                       dashboard. Exit code is 0 when no error-diagnostics
 *                       are present, 1 otherwise.
 *
 * Environment:
 *   SPECK_CONFIG_PATH   Override the path to `speck.config.yaml`.
 */
import { access, writeFile, mkdir } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { resolveAndLoad } from './adapter-resolver.js';
import { loadConfig, type SourceConfig } from './config/source.js';
import { adapterRegistry } from './adapters/index.js';
import { renderCanonicalGraph } from './renderer.js';

const REQUIRED_PATHS_NATIVE = [
  'pnpm-workspace.yaml',
  'specs',
  'adr',
  'milestones',
  'tasks',
] as const;

interface CliOptions {
  convention?: string;
  json: boolean;
  help: boolean;
}

function parseArgs(argv: string[]): CliOptions {
  const opts: CliOptions = { json: false, help: false };
  for (const arg of argv) {
    if (arg === '--help' || arg === '-h') opts.help = true;
    else if (arg === '--json') opts.json = true;
    else if (arg.startsWith('--convention=')) {
      opts.convention = arg.slice('--convention='.length);
    } else if (!arg.startsWith('-')) {
      // Positional argument ignored for now; reserved for future subcommands.
    }
  }
  return opts;
}

function printHelp(): void {
  const ids = adapterRegistry.ids().join(', ');
  process.stdout.write(`@quicio/speck — multi-convention dashboard

Usage:
  speck [options]

Options:
  --convention=<id>   Restrict detection to one adapter. Built-in ids:
                      ${ids}
  --json              Print the canonical graph as JSON to stdout.
  -h, --help          Show this message.

Environment:
  SPECK_CONFIG_PATH   Override the path of speck.config.yaml.

The CLI walks up from the current directory looking for a workspace
(\`pnpm-workspace.yaml\` plus tracked directories by default) and
renders the dashboard. Use speck.config.yaml to declare additional
or alternative conventions.
`);
}

/**
 * Locate the speck-native workspace root by walking up. Used as a
 * backward-compat fallback when --convention is not set and the
 * auto-detect chain would otherwise miss a v0.1.0 workspace.
 */
async function isWorkspaceRoot(directory: string): Promise<boolean> {
  try {
    await Promise.all(
      REQUIRED_PATHS_NATIVE.map((p) => access(join(directory, p))),
    );
    return true;
  } catch {
    return false;
  }
}

async function findWorkspaceRoot(start: string): Promise<string | null> {
  let cursor = resolve(start);
  // Walk up looking for a Stratum-style workspace root.
  while (true) {
    if (await isWorkspaceRoot(cursor)) return cursor;
    const parent = dirname(cursor);
    if (parent === cursor) break;
    cursor = parent;
  }
  return null; // Walk-up did not find a speck-native layout.
}

async function isMultiConventionRoot(cwd: string): Promise<boolean> {
  // Cheap heuristic for non-native conventions.
  if (await accessOk(join(cwd, 'pnpm-workspace.yaml'))) return true;
  if (await accessOk(join(cwd, 'openspec'))) return true;
  if (await accessOk(join(cwd, '.specify'))) return true;
  return false;
}

async function accessOk(p: string): Promise<boolean> {
  try {
    await access(p);
    return true;
  } catch {
    return false;
  }
}

async function main(): Promise<void> {
  const opts = parseArgs(process.argv.slice(2));

  if (opts.help) {
    printHelp();
    return;
  }

  const cwd = resolve(process.cwd());
  const walkedRoot = await findWorkspaceRoot(cwd);
  let root: string;
  if (walkedRoot !== null) {
    root = walkedRoot;
  } else if (await isMultiConventionRoot(cwd)) {
    root = cwd;
  } else if (opts.convention !== undefined) {
    // --convention flag set: respect the user's intent even when no
    // workspace heuristic matches; run from CWD and let the resolver
    // surface "no adapter detected".
    root = cwd;
  } else {
    process.stderr.write('Could not locate the Stratum workspace root\n');
    process.exitCode = 1;
    return;
  }

  try {
    const configResult = await loadConfig(root);
    if (configResult.diagnostics.length > 0) {
      // Propagate config diagnostics to stderr but keep going.
      for (const d of configResult.diagnostics) {
        process.stderr.write(`${d.code}: ${d.message}\n`);
      }
    }
    const graph = await resolveAndLoad(root, {
      config: configResult.config,
      cliFlag: opts.convention,
    });

    if (graph.diagnostics.length > 0) {
      // Surface every error-diagnostic on stderr even in --json mode,
      // so CI / hooks see the same context as the ASCII dashboard.
      for (const d of graph.diagnostics) {
        if (d.severity === 'error') {
          process.stderr.write(`${d.code}: ${d.message}\n`);
        }
      }
    }

    if (opts.json) {
      const payload = {
        artifacts: graph.artifacts,
        relations: graph.relations,
        diagnostics: graph.diagnostics,
      };
      process.stdout.write(`${JSON.stringify(payload, null, 2)}\n`);
    } else {
      process.stdout.write(`${renderCanonicalGraph(graph)}\n`);
    }
    if (graph.diagnostics.some((d) => d.severity === 'error')) {
      process.exitCode = 1;
    }
  } catch (err) {
    if (err instanceof AggregateError) {
      for (const cause of err.errors) process.stderr.write(`${String(cause)}\n`);
    } else {
      process.stderr.write(`${err instanceof Error ? err.message : String(err)}\n`);
    }
    process.exitCode = 1;
  }
}

// Touch mkdir / writeFile to avoid tree-shaking complaints — both
// are reserved hooks the next iteration may need for `speck init`.
// (Kept here so the CLI import surface stays stable.)
void mkdir;
void writeFile;

main();
