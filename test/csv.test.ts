import { describe, expect, it } from 'vitest';
import { parseCsv } from '../src/csv.js';

describe('parseCsv', () => {
  it('parses a header and rows into keyed records', () => {
    const table = parseCsv('id,name,price\n1,Widget,9.99\n2,Gadget,3.50\n');
    expect(table.columns).toEqual(['id', 'name', 'price']);
    expect(table.rows).toEqual([
      { id: '1', name: 'Widget', price: '9.99' },
      { id: '2', name: 'Gadget', price: '3.50' },
    ]);
  });

  it('handles quoted fields: embedded delimiters, escaped quotes, embedded newlines', () => {
    const table = parseCsv('id,note\n1,"a,b"\n2,"say ""hi"""\n3,"line1\nline2"\n');
    expect(table.rows).toEqual([
      { id: '1', note: 'a,b' },
      { id: '2', note: 'say "hi"' },
      { id: '3', note: 'line1\nline2' },
    ]);
  });

  it('handles CRLF line endings and no trailing newline', () => {
    const table = parseCsv('id,name\r\n1,Widget\r\n2,Gadget');
    expect(table.rows).toEqual([
      { id: '1', name: 'Widget' },
      { id: '2', name: 'Gadget' },
    ]);
  });

  it('strips a leading UTF-8 BOM', () => {
    const table = parseCsv('﻿id,name\n1,Widget\n');
    expect(table.columns).toEqual(['id', 'name']);
  });

  it('skips fully blank lines', () => {
    const table = parseCsv('id,name\n\n1,Widget\n\n\n2,Gadget\n\n');
    expect(table.rows).toHaveLength(2);
  });

  it('keeps a quoted empty field as a real value', () => {
    const table = parseCsv('a\n""\n');
    expect(table.rows).toEqual([{ a: '' }]);
  });

  it('keeps empty unquoted fields, including a trailing one', () => {
    const table = parseCsv('a,b,c\n1,,\n');
    expect(table.rows).toEqual([{ a: '1', b: '', c: '' }]);
  });

  it('supports TSV via the delimiter option', () => {
    const table = parseCsv('id\tname\n1\tWidget\n', { delimiter: '\t' });
    expect(table.rows).toEqual([{ id: '1', name: 'Widget' }]);
  });

  it('keeps a column literally named __proto__ as plain data', () => {
    const table = parseCsv('id,__proto__\n1,evil\n');
    expect(table.rows[0]!['__proto__']).toBe('evil');
    expect(Object.keys(table.rows[0]!)).toEqual(['id', '__proto__']);
  });

  it('throws on duplicate header names', () => {
    expect(() => parseCsv('id,id\n1,2\n')).toThrow(/duplicate column name "id"/);
  });

  it('throws on ragged rows with the row number', () => {
    expect(() => parseCsv('a,b\n1,2\n3\n')).toThrow(/data row 2 has 1 field\(s\), expected 2/);
  });

  it('throws on an unterminated quoted field', () => {
    expect(() => parseCsv('a\n"oops\n')).toThrow(/unterminated quoted field/);
  });

  it('throws on text after a closing quote', () => {
    expect(() => parseCsv('a\n"x"y\n')).toThrow(/after a closing '"'/);
  });

  it('throws on a quote opening mid-field', () => {
    expect(() => parseCsv('a\nx"y"\n')).toThrow(/unexpected '"'/);
  });

  it('throws on empty input', () => {
    expect(() => parseCsv('')).toThrow(/empty/);
    expect(() => parseCsv('\n\n')).toThrow(/empty/);
  });

  it('throws on an invalid delimiter', () => {
    expect(() => parseCsv('a\n1\n', { delimiter: ',,' })).toThrow(/single character/);
    expect(() => parseCsv('a\n1\n', { delimiter: '"' })).toThrow(/single character/);
  });
});
