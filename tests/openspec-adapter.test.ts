/**
 * Tests for the OpenSpecAdapter.
 * Fixtures: tests/fixtures/openspec/ — one active change
 * (add-dark-mode), one archived change (2026-08-01-add-dark-mode),
 * one long-lived spec (artifact-graph), and a config.yaml.
 */
import { describe, it, expect } from 'vitest';
import { dirname, resolve, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  openSpecAdapter,
  hasOpenSpecLayout,
  parseOpenSpecRequirement,
  parseOpenSpecScenario,
  computeChangeProgress,
} from '../src/adapters/openspec.js';
import { adapterRegistry } from '../src/adapters/contract.js';

const HERE = dirname(fileURLToPath(import.meta.url));
const FIXTURE_ROOT = resolve(HERE, 'fixtures/openspec');

describe('OpenSpecAdapter / helpers', () => {
  it('parseOpenSpecRequirement splits body into Requirements and their Scenarios', () => {
    const body = `## ADDED Requirements

### Requirement: Theme selection

The app SHALL let users switch.

#### Scenario: Toggle dark mode

- WHEN clicked

#### Scenario: System preference

- WHEN prefers-color-scheme is dark

### Requirement: Persistence

The choice SHALL persist.

#### Scenario: Reload keeps theme
`;
    const reqs = parseOpenSpecRequirement(body);
    expect(reqs.map((r) => r.name)).toEqual(['Theme selection', 'Persistence']);
    expect(reqs[0]?.scenarios.map((s) => s.name)).toEqual([
      'Toggle dark mode',
      'System preference',
    ]);
    expect(reqs[1]?.scenarios.map((s) => s.name)).toEqual(['Reload keeps theme']);
  });

  it('parseOpenSpecRequirement yields empty for body without headings', () => {
    expect(parseOpenSpecRequirement('')).toEqual([]);
    expect(parseOpenSpecRequirement('no headings here')).toEqual([]);
  });

  it('parseOpenSpecScenario yields scenarios within a single block', () => {
    const body = `#### Scenario: one
body one
#### Scenario: two
body two`;
    expect(parseOpenSpecScenario(body).map((s) => s.name)).toEqual(['one', 'two']);
  });

  it('computeChangeProgress rounds checked / total', () => {
    const md = '- [x] a\n- [ ] b\n- [x] c\n- [ ] d';
    expect(computeChangeProgress(md)).toBe(50);
  });

  it('computeChangeProgress returns 0 with no tasks', () => {
    expect(computeChangeProgress('')).toBe(0);
  });
});

describe('OpenSpecAdapter / detect & load', () => {
  it('detects the workspace', async () => {
    expect(await hasOpenSpecLayout(FIXTURE_ROOT)).toBe(true);
  });

  it('detect() on the registered adapter returns true', async () => {
    expect(await openSpecAdapter.detect(FIXTURE_ROOT, {})).toBe(true);
  });

  it('detect() returns false on a non-openspec folder', async () => {
    expect(await openSpecAdapter.detect('/tmp', {})).toBe(false);
  });

  it('loads active + archived + long-lived artifacts', async () => {
    const r = await openSpecAdapter.load(FIXTURE_ROOT, {});
    const kinds = new Set(r.artifacts.map((a) => a.kind));
    expect(kinds.has('openspec-change')).toBe(true);
    expect(kinds.has('openspec-capability')).toBe(true);
    expect(kinds.has('openspec-requirement-set')).toBe(true);
    expect(kinds.has('openspec-scenario')).toBe(true);
    // Long-lived specs/artifact-graph produces requirements of its own.
    expect(r.artifacts.some((a) => a.kind === 'openspec-requirement-set' && a.id.endsWith('/Schema Loading'))).toBe(true);
  });

  it('active change tasks progress is 50 (3 of 6)', async () => {
    const r = await openSpecAdapter.load(FIXTURE_ROOT, {});
    const change = r.artifacts.find((a) => a.id === 'openspec/add-dark-mode');
    expect(change).toBeDefined();
    expect(change?.implProgress).toBe(50);
  });

  it('archived change supersedes the live change', async () => {
    const r = await openSpecAdapter.load(FIXTURE_ROOT, {});
    expect(r.relations.some(
      (rel) => rel.kind === 'supersedes'
        && rel.from === 'openspec/2026-08-01-add-dark-mode'
        && rel.to === 'openspec/add-dark-mode',
    )).toBe(true);
  });

  it('change artifact groups proposal/design/tasks via `groups` edges', async () => {
    const r = await openSpecAdapter.load(FIXTURE_ROOT, {});
    const cid = 'openspec/add-dark-mode';
    expect(r.relations.some((rel) => rel.kind === 'groups' && rel.from === cid && rel.to === `${cid}/proposal`)).toBe(true);
    expect(r.relations.some((rel) => rel.kind === 'groups' && rel.from === cid && rel.to === `${cid}/design`)).toBe(true);
    expect(r.relations.some((rel) => rel.kind === 'groups' && rel.from === cid && rel.to === `${cid}/tasks`)).toBe(true);
  });

  it('scenarios are parent-of inside the change requirements', async () => {
    const r = await openSpecAdapter.load(FIXTURE_ROOT, {});
    const reqId = 'openspec/add-dark-mode/specs/dark-mode/Theme selection';
    expect(r.relations.some((rel) => rel.kind === 'parent-of' && rel.from === reqId && rel.to === `${reqId}/User toggles dark mode`)).toBe(true);
  });

  it('reads openspec/config.yaml context without throwing', async () => {
    const r = await openSpecAdapter.load(FIXTURE_ROOT, {});
    expect(r.diagnostics.map((d) => d.code)).not.toContain('openspec/invalid-config');
  });

  it('records data.contextPresent on all artifacts when config.context is set', async () => {
    const r = await openSpecAdapter.load(FIXTURE_ROOT, {});
    expect(r.artifacts.length).toBeGreaterThan(0);
    for (const a of r.artifacts) {
      expect((a.data as { contextPresent?: boolean }).contextPresent).toBe(true);
    }
  });

  it('registers itself in the global registry', () => {
    expect(adapterRegistry.has('openspec')).toBe(true);
  });
});
