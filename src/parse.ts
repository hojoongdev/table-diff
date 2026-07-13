import { parseCsv } from './csv.js';
import type { Row, Table } from './types.js';

export type InputFormat = 'csv' | 'tsv' | 'json' | 'jsonl';

const EXTENSIONS: Record<string, InputFormat> = {
  csv: 'csv',
  tsv: 'tsv',
  tab: 'tsv',
  json: 'json',
  jsonl: 'jsonl',
  ndjson: 'jsonl',
};

/** Guess the input format from a file path's extension; `undefined` when unknown. */
export function inferFormat(path: string): InputFormat | undefined {
  const m = /\.([a-z0-9]+)$/i.exec(path);
  return m ? EXTENSIONS[m[1]!.toLowerCase()] : undefined;
}

function stripBom(text: string): string {
  return text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
}

function isRowObject(value: unknown): value is Row {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** Column names in order of first appearance across the rows. */
function columnsOf(rows: Row[]): string[] {
  const columns: string[] = [];
  const seen = new Set<string>();
  for (const row of rows) {
    for (const key of Object.keys(row)) {
      if (!seen.has(key)) {
        seen.add(key);
        columns.push(key);
      }
    }
  }
  return columns;
}

/** Parse a JSON array of row objects. */
export function parseJsonTable(text: string): Table {
  let data: unknown;
  try {
    data = JSON.parse(stripBom(text));
  } catch (err) {
    throw new Error(`JSON parse error: ${(err as Error).message}`);
  }
  if (!Array.isArray(data)) {
    throw new Error('JSON input must be an array of row objects.');
  }
  data.forEach((value, i) => {
    if (!isRowObject(value)) throw new Error(`JSON input: element ${i} is not an object.`);
  });
  const rows = data as Row[];
  return { columns: columnsOf(rows), rows };
}

/** Parse JSON Lines / NDJSON — one row object per line, blank lines skipped. */
export function parseJsonl(text: string): Table {
  const rows: Row[] = [];
  stripBom(text)
    .split(/\r?\n/)
    .forEach((line, i) => {
      if (line.trim() === '') return;
      let value: unknown;
      try {
        value = JSON.parse(line);
      } catch (err) {
        throw new Error(`JSONL parse error at line ${i + 1}: ${(err as Error).message}`);
      }
      if (!isRowObject(value)) throw new Error(`JSONL input: line ${i + 1} is not an object.`);
      rows.push(value);
    });
  return { columns: columnsOf(rows), rows };
}

/** Parse table text in the given format. */
export function parseTable(text: string, format: InputFormat): Table {
  switch (format) {
    case 'csv':
      return parseCsv(text);
    case 'tsv':
      return parseCsv(text, { delimiter: '\t' });
    case 'json':
      return parseJsonTable(text);
    case 'jsonl':
      return parseJsonl(text);
  }
}
