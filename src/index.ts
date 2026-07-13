/**
 * table-diff — diff two tables (CSV, TSV, JSON, JSONL) by key.
 *
 * The library surface behind the `table-diff` CLI: parse table text into
 * `{ columns, rows }`, diff two tables with rowset-diff (order-independent,
 * composite keys, ignore volatile columns), and render the result as a
 * colored terminal report, Markdown for PR comments, JSON, or a one-line
 * summary. No Node built-ins are imported here, so everything works in any
 * JS runtime.
 */

export type { Row, Table } from './types.js';
export { parseCsv, type ParseCsvOptions } from './csv.js';
export {
  inferFormat,
  parseJsonTable,
  parseJsonl,
  parseTable,
  type InputFormat,
} from './parse.js';
export {
  tableDiff,
  type TableDiffOptions,
  type TableDiffResult,
  type TableDiffSummary,
} from './diff.js';
export {
  formatJson,
  formatMarkdown,
  formatPretty,
  formatSummary,
  type FormatOptions,
} from './format.js';
export type { FieldChange, RowChange, RowsetDiffOptions, RowsetDiffResult } from 'rowset-diff';
