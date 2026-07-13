import { describe, expect, it } from 'vitest';
import { parseCsv } from '../src/csv.js';
import { tableDiff } from '../src/diff.js';
import { formatJson, formatMarkdown, formatPretty, formatSummary } from '../src/format.js';

const result = tableDiff(
  parseCsv('id,name,price\n1,Widget,9.99\n2,Gadget,3.50\n3,Doodad,1.00\n'),
  parseCsv('id,name,price\n1,Widget,12.50\n3,Doodad,1.00\n4,Thing,5.00\n'),
  { key: 'id', beforeLabel: '"old.csv"', afterLabel: '"new.csv"' },
);
const labels = { beforeLabel: 'old.csv', afterLabel: 'new.csv' };

const sameResult = tableDiff(parseCsv('id,v\n1,a\n'), parseCsv('id,v\n1,a\n'), { key: 'id' });

describe('formatPretty', () => {
  it('renders removed/added/changed with key labels and a summary line', () => {
    const text = formatPretty(result, labels);
    expect(text).toContain('old.csv → new.csv   key: id');
    expect(text).toContain('- id=2   name=Gadget, price=3.50');
    expect(text).toContain('+ id=4   name=Thing, price=5.00');
    expect(text).toContain('~ id=1');
    expect(text).toContain('    price: 9.99 → 12.50');
    expect(text).toContain('+1 added  -1 removed  ~1 changed  1 unchanged');
  });

  it('contains no ANSI codes by default, and colors when asked', () => {
    expect(formatPretty(result, labels)).not.toContain('\u001b[');
    expect(formatPretty(result, { ...labels, color: true })).toContain('\u001b[31m');
  });

  it('caps each section at --limit and says how many were hidden', () => {
    const many = tableDiff(
      parseCsv('id\n1\n2\n3\n4\n'),
      parseCsv('id\n9\n'),
      { key: 'id' },
    );
    const text = formatPretty(many, { limit: 2 });
    expect(text).toContain('- id=1');
    expect(text).toContain('- id=2');
    expect(text).not.toContain('- id=3');
    expect(text).toContain('… 2 more removed (use --limit 0 to show all)');
  });

  it('renders the all-clear', () => {
    const text = formatPretty(sameResult, labels);
    expect(text).toContain('✓ no differences');
    expect(text).toContain('(1 matched rows compared)');
  });

  it('distinguishes empty strings from missing columns', () => {
    const r = tableDiff(parseCsv('id,a\n1,x\n'), parseCsv('id,b\n1,\n'), { key: 'id' });
    const text = formatPretty(r, {});
    expect(text).toContain('a: x → (missing)');
    expect(text).toContain('b: (missing) → (empty)');
  });
});

describe('formatMarkdown', () => {
  it('renders summary, sections, and tables', () => {
    const text = formatMarkdown(result, labels);
    expect(text).toContain('### `old.csv` → `new.csv`');
    expect(text).toContain('**+1 added · −1 removed · ~1 changed · 1 unchanged** — key: `id`');
    expect(text).toContain('#### − Removed (1)');
    expect(text).toContain('| 2 | Gadget | 3.50 |');
    expect(text).toContain('#### + Added (1)');
    expect(text).toContain('| 4 | Thing | 5.00 |');
    expect(text).toContain('#### ~ Changed (1)');
    expect(text).toContain('| id | column | before | after |');
    expect(text).toContain('| 1 | price | 9.99 | 12.50 |');
  });

  it('escapes pipes so values cannot break the table', () => {
    const r = tableDiff(parseCsv('id,v\n1,"a|b"\n'), parseCsv('id,v\n1,c\n'), { key: 'id' });
    expect(formatMarkdown(r, {})).toContain('a\\|b');
  });

  it('renders the all-clear as a single line', () => {
    const text = formatMarkdown(sameResult, labels);
    expect(text).toContain('✅ **No differences**');
    expect(text).not.toContain('####');
  });
});

describe('formatJson', () => {
  it('is machine-readable and maps missing values to null', () => {
    const r = tableDiff(parseCsv('id,a\n1,x\n'), parseCsv('id,b\n1,y\n'), { key: 'id' });
    const parsed = JSON.parse(formatJson(r, labels)) as {
      before: string;
      summary: { changed: number };
      changed: Array<{ fields: Record<string, { from: unknown; to: unknown }> }>;
    };
    expect(parsed.before).toBe('old.csv');
    expect(parsed.summary.changed).toBe(1);
    expect(parsed.changed[0]!.fields).toEqual({
      a: { from: 'x', to: null },
      b: { from: null, to: 'y' },
    });
  });
});

describe('formatSummary', () => {
  it('emits one grep-friendly line', () => {
    expect(formatSummary(result)).toBe('added=1 removed=1 changed=1 unchanged=1');
  });
});
