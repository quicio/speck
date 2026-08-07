/**
 * Canonical artifact and edge model.
 *
 * Every adapter emits `CanonicalArtifact` objects; the renderer,
 * resolver, and CLI all consume them. Adapters preserve their native
 * fields in `data` so cross-convention consumers can inspect them
 * without round-tripping back to source.
 *
 * Status is preserved verbatim: Speck-native `draft` and Spec Kit
 * `Draft` both appear unchanged. A derived visual category is
 * available on `derivedCategory` when the adapter can map to one.
 */
import { z } from 'zod';
import { CanonicalSchemaError, type Diagnostic } from './diagnostics.js';

/** All artifact kinds currently emitted by built-in adapters. */
export const ARTIFACT_KINDS = [
  // Speck-native
  'spec',
  'adr',
  'milestone',
  'task',
  // GitHub Spec Kit
  'spec-kit-feature-spec',
  'spec-kit-plan',
  'spec-kit-tasks',
  'spec-kit-constitution',
  // OpenSpec
  'openspec-change',
  'openspec-capability',
  'openspec-requirement-set',
  'openspec-scenario',
  // Universal
  'external-code-ref',
  // Plugin examples
  'release-note',
] as const;

export type ArtifactKind = (typeof ARTIFACT_KINDS)[number];

/** Visual categories the renderer uses. */
export const VISUAL_CATEGORIES = ['spec', 'adr', 'milestone', 'task', 'other'] as const;
export type DerivedCategory = (typeof VISUAL_CATEGORIES)[number];

export interface CanonicalArtifact {
  /** Stable, adapter-unique id. See canonical-artifact-model spec §"Stable Id Generation". */
  id: string;
  kind: ArtifactKind;
  /** Stable adapter id (e.g. `speck-native`, `github-spec-kit`, `openspec`). */
  conventionId: string;
  title: string;
  /** Native status string, preserved as-is. May be empty when the convention has no notion of status. */
  status: string;
  /** Optional visual mapping the renderer can use. */
  derivedCategory?: DerivedCategory;
  /** Absolute path to the source file. */
  path: string;
  /** Optional deep-link for HTML output. Unused in v0.2.0 ASCII dashboard. */
  href?: string;
  /** Adapter-specific raw data (frontmatter or parsed body). Read only inside the originating adapter. */
  data: Readonly<Record<string, unknown>>;
  /** Markdown body, untouched. */
  body: string;
  /** 0..100 implementation progress when the convention carries the concept. `undefined` otherwise. */
  implProgress?: number;
}

/** Edge types between artifacts. */
export const RELATION_KINDS = [
  'parent-of',
  'requires',
  'realizes',
  'groups',
  'supersedes',
  'related',
  'satisfies',
] as const;

export type RelationKind = (typeof RELATION_KINDS)[number];

export interface Relation {
  /** Source artifact id. */
  from: string;
  /** Target artifact id. */
  to: string;
  kind: RelationKind;
}

/** Zod schema used by `parseCanonical`. */
export const artifactSchema = z.object({
  id: z.string().min(1),
  kind: z.enum(ARTIFACT_KINDS),
  conventionId: z.string().min(1),
  title: z.string(),
  status: z.string(),
  derivedCategory: z.enum(VISUAL_CATEGORIES).optional(),
  path: z.string().min(1),
  href: z.string().optional(),
  data: z.record(z.unknown()),
  body: z.string(),
  implProgress: z.number().int().min(0).max(100).optional(),
});

export const relationSchema = z.object({
  from: z.string().min(1),
  to: z.string().min(1),
  kind: z.enum(RELATION_KINDS),
});

/**
 * Validate an unknown as a CanonicalArtifact. Throws
 * `CanonicalSchemaError` on failure so the runtime can map to a
 * diagnostic via `runAdapter`.
 */
export function parseCanonical(input: unknown): CanonicalArtifact {
  const result = artifactSchema.safeParse(input);
  if (!result.success) {
    throw new CanonicalSchemaError(
      result.error.issues.map((i) => ({ path: i.path, message: i.message })),
    );
  }
  return result.data as CanonicalArtifact;
}

/**
 * Validate an unknown as a Relation. Throws `CanonicalSchemaError`.
 */
export function parseRelation(input: unknown): Relation {
  const result = relationSchema.safeParse(input);
  if (!result.success) {
    throw new CanonicalSchemaError(
      result.error.issues.map((i) => ({ path: i.path, message: i.message })),
    );
  }
  return result.data as Relation;
}

/** Throw a `CanonicalSchemaError` from a list of pre-built diagnostic issues. */
export function failCanonical(
  issues: ReadonlyArray<{ path: ReadonlyArray<string | number>; message: string }>,
): never {
  throw new CanonicalSchemaError(issues);
}

/** Convenience `Diagnostic` constructor adapter-specific prefix. */
export function adapterError(
  adapterId: string,
  code: string,
  message: string,
  err: unknown,
): Diagnostic {
  const detail = err instanceof Error ? err.message : String(err);
  return {
    severity: 'error',
    adapterId,
    code,
    message: `${message}: ${detail}`,
  };
}
