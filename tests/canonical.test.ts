import { describe, it, expect } from 'vitest';
import {
  parseCanonical,
  parseRelation,
  CanonicalSchemaError,
  compareDiagnostics,
  createGraphBuilder,
  mergeGraphs,
  findArtifactById,
  artifactsOfKind,
  artifactsOfConvention,
  error,
  warning,
  info,
  SEVERITY_RANK,
  type CanonicalArtifact,
  type Relation,
  type Diagnostic,
} from '../src/canonical/index.js';

const diagError = error;

const baseArtifact = (overrides: Partial<CanonicalArtifact> = {}): CanonicalArtifact => ({
  id: 'spec-0001',
  kind: 'spec',
  conventionId: 'speck-native',
  title: 'Sample',
  status: 'draft',
  path: '/tmp/spec.md',
  data: {},
  body: 'body',
  ...overrides,
});

const baseRelation = (overrides: Partial<Relation> = {}): Relation => ({
  from: 'M1',
  to: 'spec-0001',
  kind: 'parent-of',
  ...overrides,
});

describe('canonical/diagnostics', () => {
  it('compareDiagnostics orders by severity desc, then adapter/code/path deterministic', () => {
    const a = warning('z', 'w', 'b', { path: 'b', line: 1 });
    const b = warning('a', 'w', 'a', { path: 'a', line: 1 });
    const c = diagError('a', 'e', 'err');
    const arr = [a, b, c].sort(compareDiagnostics);
    expect(arr[0]).toBe(c); // error first
    expect(arr[1]).toBe(b); // warning with adapterId 'a' before 'z'
    expect(arr[2]).toBe(a);
  });

  it('compareDiagnostics uses MAX_SAFE_INTEGER as the absent-line sentinel', () => {
    const a = warning('x', 'y', 'm', { path: 'p', line: 5 });
    const b = warning('x', 'y', 'm', { path: 'p' });
    const arr = [a, b].sort(compareDiagnostics);
    expect(arr[0]).toBe(a); // line=5 sorts before line=undefined (missing)
  });

  it('compareDiagnostics pushes later-missing path to the end', () => {
    const a = warning('x', 'y', 'm');
    const b = warning('x', 'y', 'm', { path: 'a' });
    const arr = [a, b].sort(compareDiagnostics);
    expect(arr[0]).toBe(b);
    expect(arr[1]).toBe(a);
  });

  it('severity helpers drop the location key when undefined', () => {
    const e1 = diagError('a', 'b', 'c');
    expect(e1.location).toBeUndefined();
    const e2 = diagError('a', 'b', 'c', { path: 'p' });
    expect(e2.location).toEqual({ path: 'p' });
  });

  it('CanonicalSchemaError reports the issue count in the message', () => {
    const err = new CanonicalSchemaError([{ path: ['x'], message: 'bad' }, { path: ['y'], message: 'worse' }]);
    expect(err.name).toBe('CanonicalSchemaError');
    expect(err.message).toContain('2 issues');
    expect(err.issues).toHaveLength(2);
  });

  it('CanonicalSchemaError uses singular grammar for exactly one issue', () => {
    const err = new CanonicalSchemaError([{ path: ['x'], message: 'bad' }]);
    expect(err.message).toContain('1 issue');
    expect(err.message).not.toContain('1 issues');
  });

  it('SEVERITY_RANK preserves the documented error > warning > info order', () => {
    expect(SEVERITY_RANK.error).toBeGreaterThan(SEVERITY_RANK.warning);
    expect(SEVERITY_RANK.warning).toBeGreaterThan(SEVERITY_RANK.info);
  });

  it('info / warning / error helpers return severity-tagged diagnostics', () => {
    expect(info('x', 'y', 'z').severity).toBe('info');
    expect(warning('x', 'y', 'z').severity).toBe('warning');
    expect(diagError('x', 'y', 'z').severity).toBe('error');
  });
});

describe('canonical/artifact', () => {
  it('parseCanonical accepts a valid artifact shape', () => {
    const a = parseCanonical(baseArtifact());
    expect(a.id).toBe('spec-0001');
    expect(a.kind).toBe('spec');
  });

  it('parseCanonical rejects an unknown kind with a CanonicalSchemaError', () => {
    expect(() =>
      parseCanonical({ ...baseArtifact(), kind: 'not-a-kind' }),
    ).toThrow(CanonicalSchemaError);
  });

  it('parseCanonical rejects implProgress outside 0..100', () => {
    expect(() =>
      parseCanonical({ ...baseArtifact(), implProgress: 150 }),
    ).toThrow(CanonicalSchemaError);
  });

  it('parseCanonical accepts implProgress on the boundary', () => {
    const a = parseCanonical({ ...baseArtifact(), implProgress: 0 });
    const b = parseCanonical({ ...baseArtifact(), implProgress: 100 });
    expect(a.implProgress).toBe(0);
    expect(b.implProgress).toBe(100);
  });

  it('parseRelation accepts all relation kinds', () => {
    const kinds = [
      'parent-of',
      'requires',
      'realizes',
      'groups',
      'supersedes',
      'related',
      'satisfies',
    ] as const;
    for (const k of kinds) {
      const r = parseRelation(baseRelation({ kind: k }));
      expect(r.kind).toBe(k);
    }
  });

  it('parseRelation rejects unknown kind', () => {
    expect(() => parseRelation({ ...baseRelation(), kind: 'unknown' })).toThrow(
      CanonicalSchemaError,
    );
  });
});

describe('canonical/graph', () => {
  it('createGraphBuilder.addArtifact rejects duplicate ids without throwing', () => {
    const builder = createGraphBuilder();
    builder.addArtifact(baseArtifact());
    builder.addArtifact(baseArtifact({ kind: 'task' })); // same id, different kind
    const graph = builder.finalize();
    expect(graph.artifacts).toHaveLength(1);
    const codes = graph.diagnostics.map((d) => d.code);
    expect(codes).toContain('canonical/duplicate-id');
  });

  it('integrityCheck flags dangling edges on missing endpoints', () => {
    const builder = createGraphBuilder();
    builder.addArtifact(baseArtifact({ id: 'A' }));
    builder.addRelation(baseRelation({ from: 'A', to: 'ghost' }));
    const builder2 = createGraphBuilder();
    for (const a of builder.finalize().artifacts) builder2.addArtifact(a);
    builder2.addRelation(baseRelation({ from: 'A', to: 'ghost' }));
    const diags = builder2.integrityCheck('test');
    expect(diags.some((d: Diagnostic) => d.code === 'dangling-edge')).toBe(true);
  });

  it('integrityCheck forbids self-loop on parent-of and supersedes', () => {
    const builder = createGraphBuilder();
    builder.addArtifact(baseArtifact({ id: 'X' }));
    builder.addRelation(baseRelation({ from: 'X', to: 'X', kind: 'parent-of' }));
    const diags = builder.integrityCheck('test');
    expect(diags.some((d) => d.code === 'self-loop-forbidden')).toBe(true);
  });

  it('integrityCheck allows self-loop on related', () => {
    const builder = createGraphBuilder();
    builder.addArtifact(baseArtifact({ id: 'X' }));
    builder.addRelation(baseRelation({ from: 'X', to: 'X', kind: 'related' }));
    const diags = builder.integrityCheck('test');
    expect(diags.some((d) => d.code === 'self-loop-forbidden')).toBe(false);
  });

  it('integrityCheck flags duplicate edges on the same kind+from+to triple', () => {
    const builder = createGraphBuilder();
    builder.addArtifact(baseArtifact({ id: 'A' }));
    builder.addArtifact(baseArtifact({ id: 'B', kind: 'task' }));
    builder.addRelation(baseRelation({ from: 'A', to: 'B', kind: 'related' }));
    builder.addRelation(baseRelation({ from: 'A', to: 'B', kind: 'related' }));
    const diags = builder.integrityCheck('test');
    expect(diags.some((d) => d.code === 'duplicate-edge')).toBe(true);
  });

  it('finalize freezes the returned arrays', () => {
    const builder = createGraphBuilder();
    builder.addArtifact(baseArtifact());
    const graph = builder.finalize();
    expect(() => {
      (graph.artifacts as unknown as CanonicalArtifact[]).push(baseArtifact());
    }).toThrow();
  });

  it('mergeGraphs concatenates artifacts and surfaces duplicate id', () => {
    const g1 = createGraphBuilder();
    g1.addArtifact(baseArtifact());
    g1.addRelation(baseRelation());
    const g2 = createGraphBuilder();
    g2.addArtifact(baseArtifact({ kind: 'task' })); // duplicate id, different kind
    const graph = mergeGraphs([g1.finalize(), g2.finalize()]);
    const dupDiag = graph.diagnostics.find((d) => d.code === 'canonical/duplicate-id');
    expect(dupDiag).toBeDefined();
    expect(graph.artifacts).toHaveLength(1);
  });

  it('findArtifactById returns the artifact by id', () => {
    const builder = createGraphBuilder();
    builder.addArtifact(baseArtifact({ id: 'Z' }));
    builder.addArtifact(baseArtifact({ id: 'Y', kind: 'task' }));
    const graph = builder.finalize();
    expect(findArtifactById(graph, 'Z')?.id).toBe('Z');
    expect(findArtifactById(graph, 'missing')).toBeUndefined();
  });

  it('artifactsOfKind and artifactsOfConvention filter as advertised', () => {
    const builder = createGraphBuilder();
    builder.addArtifact(baseArtifact({ id: 'S1', kind: 'spec', conventionId: 'speck-native' }));
    builder.addArtifact(baseArtifact({ id: 'T1', kind: 'task', conventionId: 'speck-native' }));
    builder.addArtifact(
      baseArtifact({
        id: 'openspec-1',
        kind: 'openspec-change',
        conventionId: 'openspec',
      }),
    );
    const graph = builder.finalize();
    expect(artifactsOfKind(graph, 'spec')).toHaveLength(1);
    expect(artifactsOfKind(graph, 'task')).toHaveLength(1);
    expect(artifactsOfConvention(graph, 'openspec')).toHaveLength(1);
    expect(artifactsOfConvention(graph, 'speck-native')).toHaveLength(2);
  });
});
