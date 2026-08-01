/**
 * Tests for the GitHubSpecKitAdapter.
 * Fixtures: tests/fixtures/spec-kit/ (a one-feature Spec Kit workspace).
 */
import { describe, it, expect } from 'vitest';
import { resolve, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  gitHubSpecKitAdapter,
  hasSpecKitLayout,
  isNumberedFeatureDir,
  parseSpecKitStatus,
  parseSpecKitPriorities,
  countTasksProgress,
} from '../src/adapters/github-spec-kit.js';
import { adapterRegistry } from '../src/adapters/contract.js';

const HERE = dirname(fileURLToPath(import.meta.url));
const FIXTURE_ROOT = resolve(HERE, 'fixtures/spec-kit');

const fixtureFile = (p: string): string => join(FIXTURE_ROOT, p);

describe('GitHubSpecKitAdapter / helpers', () => {
  it('isNumberedFeatureDir matches only the convention', () => {
    expect(isNumberedFeatureDir('001-dark-mode')).toBe(true);
    expect(isNumberedFeatureDir('042-add-thing')).toBe(true);
    expect(isNumberedFeatureDir('dark-mode')).toBe(false);
    expect(isNumberedFeatureDir('1-dark-mode')).toBe(false); // exactly 3 digits
  });

  it('parseSpecKitStatus picks the status line if present', () => {
    expect(parseSpecKitStatus('**Status**: Approved')).toBe('Approved');
    expect(parseSpecKitStatus('Some text\n**Status**: In Review\nMore text')).toBe('In Review');
  });

  it('parseSpecKitStatus defaults to Draft', () => {
    expect(parseSpecKitStatus('no status line at all')).toBe('Draft');
  });

  it('parseSpecKitPriorities parses User Story headings', () => {
    const body = `
### User Story 1 - One (Priority: P1)
### User Story 2 - Two (Priority: P3)
`;
    expect(parseSpecKitPriorities(body)).toEqual(['P1', 'P3']);
  });

  it('countTasksProgress computes checked ratio', () => {
    const body = '- [x] one\n- [ ] two\n- [X] three\n- [ ] four';
    expect(countTasksProgress(body)).toBe(50);
  });

  it('countTasksProgress returns 0 with no tasks', () => {
    expect(countTasksProgress('no checkboxes')).toBe(0);
  });
});

describe('GitHubSpecKitAdapter / detect & load', () => {
  it('detects the workspace via .specify/', async () => {
    const r = await hasSpecKitLayout(FIXTURE_ROOT);
    expect(r.detected).toBe(true);
  });

  it('detect() on the registered adapter returns true', async () => {
    expect(await gitHubSpecKitAdapter.detect(FIXTURE_ROOT, {})).toBe(true);
  });

  it('detect() returns false on a non-Spec-Kit folder', async () => {
    expect(await gitHubSpecKitAdapter.detect('/tmp', {})).toBe(false);
  });

  it('loads 5 artifacts: 1 constitution + 1 feature + 1 plan + 2 (no: feature spec + plan + tasks + constitution = 4) – counts', async () => {
    const result = await gitHubSpecKitAdapter.load(FIXTURE_ROOT, {});
    const kinds = result.artifacts.map((a) => a.kind).sort();
    expect(kinds).toEqual(['spec-kit-constitution', 'spec-kit-feature-spec', 'spec-kit-plan', 'spec-kit-tasks']);
    expect(result.artifacts).toHaveLength(4);
  });

  it('feature spec carries the **Status** value and priorities list', async () => {
    const result = await gitHubSpecKitAdapter.load(FIXTURE_ROOT, {});
    const feature = result.artifacts.find((a) => a.kind === 'spec-kit-feature-spec');
    expect(feature?.status).toBe('Approved');
    expect((feature?.data as { priorities?: string[] }).priorities).toEqual(['P1', 'P3']);
  });

  it('tasks progress is 2 of 5 = 40', async () => {
    const result = await gitHubSpecKitAdapter.load(FIXTURE_ROOT, {});
    const tasks = result.artifacts.find((a) => a.kind === 'spec-kit-tasks');
    expect(tasks?.implProgress).toBe(40);
  });

  it('plan stays at Draft when no Status line is present', async () => {
    const result = await gitHubSpecKitAdapter.load(FIXTURE_ROOT, {});
    const plan = result.artifacts.find((a) => a.kind === 'spec-kit-plan');
    expect(plan?.status).toBe('Draft');
  });

  it('emits spec → plan (requires), spec → tasks (realizes), spec → constitution (satisfies)', async () => {
    const result = await gitHubSpecKitAdapter.load(FIXTURE_ROOT, {});
    const featureId = 'gh-spec-kit/001-dark-mode';
    expect(result.relations.find((r) => r.kind === 'requires' && r.from === featureId && r.to === `${featureId}/plan`)).toBeDefined();
    expect(result.relations.find((r) => r.kind === 'realizes' && r.from === featureId && r.to === `${featureId}/tasks`)).toBeDefined();
    expect(result.relations.find((r) => r.kind === 'satisfies' && r.from === featureId && r.to === 'gh-spec-kit/constitution')).toBeDefined();
  });

  it('registers itself in the global registry', () => {
    expect(adapterRegistry.has('github-spec-kit')).toBe(true);
  });

  it('skips a feature directory without spec.md and emits a warning', async () => {
    const r = await gitHubSpecKitAdapter.load(FIXTURE_ROOT, {});
    // This is implicit — the fixture has only one feature with spec.md present.
    // To exercise this we mount a tmp dir.
    const { mkdir, writeFile, rm } = await import('node:fs/promises');
    const tmp = join(FIXTURE_ROOT, '_tmp_no_spec');
    await mkdir(join(tmp, 'specs/009-empty'), { recursive: true });
    const r2 = await gitHubSpecKitAdapter.load(tmp, {});
    expect(r2.diagnostics.some((d) => d.code === 'github-spec-kit/missing-spec')).toBe(true);
    await rm(tmp, { recursive: true, force: true });
    void r;
  });
});
