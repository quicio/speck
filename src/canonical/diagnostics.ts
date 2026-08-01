/**
 * Diagnostic model used across every adapter.
 *
 * A diagnostic is a structured, machine-greppable observation about a
 * source document (parse error, schema violation, suspicious pattern).
 * The renderer and the CLI surface diagnostics; aggregations of them
 * are the only way speck signals validation results to the user.
 *
 * Severity ordering is part of the public contract: error > warning > info.
 */
export type DiagnosticSeverity = 'error' | 'warning' | 'info';

export interface SourceLocation {
  /** Absolute or workspace-relative path. */
  path: string;
  /** 1-indexed line number, if known. */
  line?: number;
  /** 1-indexed column number, if known. */
  column?: number;
}

export interface Diagnostic {
  severity: DiagnosticSeverity;
  /** Codes are namespaced as `<adapterId>/<short-tag>` (see contract spec). */
  code: string;
  message: string;
  location?: SourceLocation;
  /** Adapter that emitted the diagnostic (e.g. "speck-native"). */
  adapterId: string;
}

/** Numeric rank: error=2, warning=1, info=0. Higher is more severe. */
export const SEVERITY_RANK: Readonly<Record<DiagnosticSeverity, number>> = {
  error: 2,
  warning: 1,
  info: 0,
};

/**
 * Comparator suitable for `Array.sort` that orders by severity desc,
 * with deterministic secondary keys: adapterId asc, code asc, path asc,
 * line asc, column asc. Missing keys sort last within their level.
 */
export function compareDiagnostics(a: Diagnostic, b: Diagnostic): number {
  const rank = SEVERITY_RANK[b.severity] - SEVERITY_RANK[a.severity];
  if (rank !== 0) return rank;
  const adapterCmp = a.adapterId.localeCompare(b.adapterId);
  if (adapterCmp !== 0) return adapterCmp;
  const codeCmp = a.code.localeCompare(b.code);
  if (codeCmp !== 0) return codeCmp;
  const maxPath = String.fromCharCode(0x10ffff);
  const aPath = a.location?.path ?? maxPath;
  const bPath = b.location?.path ?? maxPath;
  const pathCmp = aPath.localeCompare(bPath);
  if (pathCmp !== 0) return pathCmp;
  const aLine = a.location?.line ?? Number.MAX_SAFE_INTEGER;
  const bLine = b.location?.line ?? Number.MAX_SAFE_INTEGER;
  if (aLine !== bLine) return aLine - bLine;
  const aCol = a.location?.column ?? Number.MAX_SAFE_INTEGER;
  const bCol = b.location?.column ?? Number.MAX_SAFE_INTEGER;
  return aCol - bCol;
}

/** Convenience constructors. */
export const error = (
  adapterId: string,
  code: string,
  message: string,
  location?: SourceLocation,
): Diagnostic => ({
  severity: 'error',
  adapterId,
  code,
  message,
  ...(location !== undefined ? { location } : {}),
});

export const warning = (
  adapterId: string,
  code: string,
  message: string,
  location?: SourceLocation,
): Diagnostic => ({
  severity: 'warning',
  adapterId,
  code,
  message,
  ...(location !== undefined ? { location } : {}),
});

export const info = (
  adapterId: string,
  code: string,
  message: string,
  location?: SourceLocation,
): Diagnostic => ({
  severity: 'info',
  adapterId,
  code,
  message,
  ...(location !== undefined ? { location } : {}),
});

/**
 * Throw-style error used by `parseCanonical` so the runtime can convert
 * it into a diagnostic via `runAdapter`. Carries a list of zod-style
 * issues without forcing the caller to depend on zod.
 */
export class CanonicalSchemaError extends Error {
  readonly issues: ReadonlyArray<{ path: ReadonlyArray<string | number>; message: string }>;
  constructor(
    issues: ReadonlyArray<{ path: ReadonlyArray<string | number>; message: string }>,
  ) {
    super(
      `Canonical schema validation failed (${issues.length} issue${issues.length === 1 ? '' : 's'})`,
    );
    this.name = 'CanonicalSchemaError';
    this.issues = issues;
  }
}
