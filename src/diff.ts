import { rowsetDiff } from 'rowset-diff';
import type { RowsetDiffOptions, RowsetDiffResult } from 'rowset-diff';
import type { Table } from './types.js';

export interface TableDiffOptions {
  /** Key column name, or several for a composite key. */
  key: string | string[];
  /** Columns excluded from comparison (volatile columns like `updated_at`). */
  ignore?: string[];
  /** Compare only these columns (the key is always excluded from comparison). */
  fields?: string[];
  /** What to do when one side repeats a key. Defaults to `'throw'`. */
  duplicates?: RowsetDiffOptions['duplicates'];
  /** Custom field equality — passed straight through to rowset-diff. */
  equals?: RowsetDiffOptions['equals'];
  /** Names used in error messages (e.g. the file paths). */
  beforeLabel?: string;
  afterLabel?: string;
}

export interface TableDiffSummary {
  added: number;
  removed: number;
  changed: number;
  /** Rows present on both sides with no differences. */
  unchanged: number;
}

export interface TableDiffResult extends RowsetDiffResult {
  key: string[];
  /** Union of both headers, before-side order first. */
  columns: string[];
  /** Columns that exist only in the after table. */
  columnsAdded: string[];
  /** Columns that exist only in the before table. */
  columnsRemoved: string[];
  summary: TableDiffSummary;
}

function uniqueKeyCount(table: Table, keys: string[]): number {
  const ids = new Set<string>();
  for (const row of table.rows) ids.add(JSON.stringify(keys.map((k) => row[k])));
  return ids.size;
}

/**
 * Diff two parsed tables by key. A thin, header-aware layer over
 * `rowsetDiff`: validates the key against both headers, tracks column-level
 * adds/removes, and returns counts ready for rendering.
 */
export function tableDiff(before: Table, after: Table, options: TableDiffOptions): TableDiffResult {
  const keys = (Array.isArray(options.key) ? options.key : [options.key]).filter((k) => k !== '');
  if (keys.length === 0) throw new Error('tableDiff: `key` must name at least one column.');

  const sides: Array<[string, Table]> = [
    [options.beforeLabel ?? 'the before table', before],
    [options.afterLabel ?? 'the after table', after],
  ];
  for (const [label, table] of sides) {
    for (const k of keys) {
      if (!table.columns.includes(k)) {
        const available = table.columns.length > 0 ? table.columns.join(', ') : '(none)';
        throw new Error(`Key column "${k}" not found in ${label}. Available columns: ${available}`);
      }
    }
  }

  const diff = rowsetDiff(before.rows, after.rows, keys, {
    ignore: options.ignore,
    fields: options.fields,
    duplicates: options.duplicates,
    equals: options.equals,
  });

  const columns = [...before.columns];
  for (const col of after.columns) if (!columns.includes(col)) columns.push(col);
  const columnsAdded = after.columns.filter((col) => !before.columns.includes(col));
  const columnsRemoved = before.columns.filter((col) => !after.columns.includes(col));

  // With keep-first/keep-last, duplicates collapse before matching — count
  // unique keys so `unchanged` stays honest.
  const beforeCount =
    options.duplicates && options.duplicates !== 'throw'
      ? uniqueKeyCount(before, keys)
      : before.rows.length;
  const unchanged = beforeCount - diff.removed.length - diff.changed.length;

  return {
    ...diff,
    key: keys,
    columns,
    columnsAdded,
    columnsRemoved,
    summary: {
      added: diff.added.length,
      removed: diff.removed.length,
      changed: diff.changed.length,
      unchanged,
    },
  };
}
