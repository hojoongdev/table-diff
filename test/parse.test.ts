import { describe, expect, it } from 'vitest';
import { inferFormat, parseJsonTable, parseJsonl, parseTable } from '../src/parse.js';

describe('inferFormat', () => {
  it('maps known extensions, case-insensitively', () => {
    expect(inferFormat('data.csv')).toBe('csv');
    expect(inferFormat('DATA.CSV')).toBe('csv');
    expect(inferFormat('data.tsv')).toBe('tsv');
    expect(inferFormat('data.tab')).toBe('tsv');
    expect(inferFormat('data.json')).toBe('json');
    expect(inferFormat('data.jsonl')).toBe('jsonl');
    expect(inferFormat('data.ndjson')).toBe('jsonl');
  });

  it('returns undefined for unknown or missing extensions', () => {
    expect(inferFormat('data.txt')).toBeUndefined();
    expect(inferFormat('data')).toBeUndefined();
    expect(inferFormat('archive.csv.gz')).toBeUndefined();
  });
});

describe('parseJsonTable', () => {
  it('parses an array of row objects and unions columns in first-appearance order', () => {
    const table = parseJsonTable('[{"id":1,"name":"a"},{"id":2,"price":9.99}]');
    expect(table.columns).toEqual(['id', 'name', 'price']);
    expect(table.rows).toHaveLength(2);
  });

  it('accepts an empty array', () => {
    expect(parseJsonTable('[]')).toEqual({ columns: [], rows: [] });
  });

  it('rejects non-array JSON', () => {
    expect(() => parseJsonTable('{"a":1}')).toThrow(/must be an array/);
  });

  it('rejects non-object elements with their index', () => {
    expect(() => parseJsonTable('[{"id":1}, 42]')).toThrow(/element 1 is not an object/);
  });

  it('reports JSON syntax errors', () => {
    expect(() => parseJsonTable('[{')).toThrow(/JSON parse error/);
  });
});

describe('parseJsonl', () => {
  it('parses one object per line and skips blank lines', () => {
    const table = parseJsonl('{"id":1}\n\n{"id":2,"name":"b"}\n');
    expect(table.columns).toEqual(['id', 'name']);
    expect(table.rows).toEqual([{ id: 1 }, { id: 2, name: 'b' }]);
  });

  it('reports the failing line number', () => {
    expect(() => parseJsonl('{"id":1}\nnot json\n')).toThrow(/line 2/);
    expect(() => parseJsonl('{"id":1}\n[1,2]\n')).toThrow(/line 2 is not an object/);
  });
});

describe('parseTable', () => {
  it('dispatches by format', () => {
    expect(parseTable('a,b\n1,2\n', 'csv').rows).toEqual([{ a: '1', b: '2' }]);
    expect(parseTable('a\tb\n1\t2\n', 'tsv').rows).toEqual([{ a: '1', b: '2' }]);
    expect(parseTable('[{"a":1}]', 'json').rows).toEqual([{ a: 1 }]);
    expect(parseTable('{"a":1}\n', 'jsonl').rows).toEqual([{ a: 1 }]);
  });
});
