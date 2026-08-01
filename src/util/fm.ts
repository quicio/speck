/**
 * Tiny frontmatter extractor for adapters.
 *
 * Speck v0.1.0 used gray-matter, but its YAML engine and language hooks
 * are not needed by the canonical pipeline (which validates each
 * document with the adapter's own schema). This helper just splits
 * the leading `---\n...\n---\n` block and parses the YAML with `js-yaml`.
 *
 * CRLF line endings and BOM-prefixed files are tolerated. Files
 * without frontmatter return `{ data: {}, body: input }`.
 */
import { load } from 'js-yaml';

export interface FrontmatterResult {
  data: Record<string, unknown>;
  body: string;
}

const FENCE = /^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/;

export function extractFrontmatter(raw: string): FrontmatterResult {
  // Strip optional UTF-8 BOM.
  const text = raw.charCodeAt(0) === 0xfeff ? raw.slice(1) : raw;
  const m = FENCE.exec(text);
  if (!m) return { data: {}, body: text };
  const yaml = m[1] ?? '';
  const body = text.slice(m[0].length);
  let data: Record<string, unknown> = {};
  try {
    const parsed = load(yaml);
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      data = parsed as Record<string, unknown>;
    }
  } catch {
    data = {};
  }
  return { data, body };
}
