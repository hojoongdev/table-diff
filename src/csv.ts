import type { Row, Table } from './types.js';

export interface ParseCsvOptions {
  /** Field delimiter — a single character. Defaults to `,`; pass `\t` for TSV. */
  delimiter?: string;
}

/**
 * Parse RFC 4180 CSV text into a header + rows of string values.
 *
 * Handles quoted fields (embedded delimiters, newlines, `""` escapes), CRLF
 * and CR line endings, a leading UTF-8 BOM, and skips fully blank lines.
 * Strict where a diff must not guess: duplicate header names, ragged rows,
 * and malformed quoting are errors rather than silently repaired data.
 */
export function parseCsv(text: string, options: ParseCsvOptions = {}): Table {
  const delimiter = options.delimiter ?? ',';
  if (delimiter.length !== 1 || delimiter === '"' || delimiter === '\n' || delimiter === '\r') {
    throw new Error(`parseCsv: delimiter must be a single character other than '"' or a newline.`);
  }

  const src = text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;

  const records: string[][] = [];
  let record: string[] = [];
  let field = '';
  let inQuotes = false;
  let afterQuotes = false; // the current field just closed a quoted section
  let recordHadQuotes = false;

  const fail = (message: string, at: number): never => {
    throw new Error(`CSV parse error (record ${records.length + 1}, char ${at}): ${message}`);
  };

  const endField = () => {
    record.push(field);
    field = '';
    afterQuotes = false;
  };
  const endRecord = () => {
    endField();
    const blank = record.length === 1 && record[0] === '' && !recordHadQuotes;
    if (!blank) records.push(record);
    record = [];
    recordHadQuotes = false;
  };

  for (let i = 0; i < src.length; i++) {
    const ch = src[i]!;
    if (inQuotes) {
      if (ch === '"') {
        if (src[i + 1] === '"') {
          field += '"';
          i++;
        } else {
          inQuotes = false;
          afterQuotes = true;
        }
      } else {
        field += ch;
      }
      continue;
    }
    if (ch === '"') {
      if (field !== '' || afterQuotes) fail(`unexpected '"' inside an unquoted field`, i);
      inQuotes = true;
      recordHadQuotes = true;
    } else if (ch === delimiter) {
      endField();
    } else if (ch === '\n') {
      endRecord();
    } else if (ch === '\r') {
      if (src[i + 1] === '\n') i++;
      endRecord();
    } else {
      if (afterQuotes) fail(`unexpected character after a closing '"' (expected delimiter or newline)`, i);
      field += ch;
    }
  }
  if (inQuotes) {
    throw new Error(`CSV parse error: unterminated quoted field (record ${records.length + 1}).`);
  }
  if (field !== '' || record.length > 0 || afterQuotes) endRecord();

  if (records.length === 0) {
    throw new Error('CSV parse error: input is empty (no header row).');
  }

  const columns = records[0]!;
  const seen = new Set<string>();
  for (const name of columns) {
    if (seen.has(name)) {
      throw new Error(`CSV parse error: duplicate column name ${JSON.stringify(name)} in header.`);
    }
    seen.add(name);
  }

  const rows: Row[] = [];
  for (let r = 1; r < records.length; r++) {
    const rec = records[r]!;
    if (rec.length !== columns.length) {
      throw new Error(
        `CSV parse error: data row ${r} has ${rec.length} field(s), expected ${columns.length}.`,
      );
    }
    // Null prototype so a column literally named "__proto__" stays a plain field.
    const row: Row = Object.create(null);
    for (let c = 0; c < columns.length; c++) row[columns[c]!] = rec[c]!;
    rows.push(row);
  }

  return { columns, rows };
}
