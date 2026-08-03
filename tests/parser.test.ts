import { describe, it, expect } from 'vitest';
import { parseFrontmatter, parseAll } from '../src/parser.js';
import { extractFrontmatter } from '../src/util/fm.js';

const validSpecPath = new URL('./fixtures/specs/0001-sample.md', import.meta.url);
const missingIdPath = new URL('./invalid-fixtures/spec-missing-id.md', import.meta.url);

describe('parseFrontmatter', () => {
  it('returns typed record with all required fields for a spec', async () => {
    const result = await parseFrontmatter(validSpecPath);

    expect(result.frontmatter.id).toBe('spec-0001');
    expect(result.frontmatter.type).toBe('spec');
    expect(result.frontmatter.title).toBe('Sample spec');
    expect(result.frontmatter.status).toBe('draft');
    expect(result.frontmatter.milestone).toBe('M1');
    expect(result.body).toContain('# Sample spec');
  });

  it('throws on missing required field id', async () => {
    await expect(parseFrontmatter(missingIdPath)).rejects.toThrow(/id/);
  });

  it('throws with the "Invalid frontmatter in" prefix on schema failure', async () => {
    await expect(parseFrontmatter(missingIdPath)).rejects.toThrow(/^Invalid frontmatter in/);
  });
});

describe('parseFrontmatter edge cases (golden, post-swap)', () => {
  // ponytail: one fixture file per shape, captured as the canonical
  // output of the post-swap (js-yaml-only) implementation. The pre-swap
  // gray-matter output was the reference; these tests pin the new
  // behavior so a future refactor doesn't drift.

  it('tolerates CRLF line endings', () => {
    const raw = '---\r\nid: x\r\ntype: spec\r\ntitle: t\r\nstatus: draft\r\nversion: 0.1.0\r\nowner: o\r\ncreated: 2026-01-01\r\nupdated: 2026-01-01\r\nmilestone: M1\r\nrelated: []\r\ntags: []\r\n---\r\nbody\r\n';
    const fm = extractFrontmatter(raw);
    expect(fm.data['id']).toBe('x');
    expect(fm.data['title']).toBe('t');
    expect(fm.body).toBe('body\r\n');
  });

  it('tolerates a UTF-8 BOM at the start of the file', () => {
    const raw = '\uFEFF---\nid: y\ntype: spec\n---\nbody\n';
    const fm = extractFrontmatter(raw);
    expect(fm.data['id']).toBe('y');
    expect(fm.body).toBe('body\n');
  });

  it('returns empty data + whole input as body when there is no fence', () => {
    const raw = 'no frontmatter here\n';
    const fm = extractFrontmatter(raw);
    expect(fm.data).toEqual({});
    expect(fm.body).toBe(raw);
  });

  it('preserves the body of a frontmatter-only file as empty', () => {
    const raw = '---\nid: z\n---\n';
    const fm = extractFrontmatter(raw);
    expect(fm.data['id']).toBe('z');
    expect(fm.body).toBe('');
  });
});

describe('parseAll', () => {
  it('discovers and parses all .md files under a root', async () => {
    const root = new URL('./fixtures/', import.meta.url);
    const docs = await parseAll(root);
    expect(docs.length).toBe(4);
    const types = docs.map(d => d.frontmatter.type).sort();
    expect(types).toEqual(['adr', 'milestone', 'spec', 'task']);
  });

  it('ignores explicitly named templates', async () => {
    const root = new URL('./fixtures/', import.meta.url);
    const docs = await parseAll(root);
    expect(docs.some(doc => doc.filepath.endsWith('_template.md'))).toBe(false);
  });
});
