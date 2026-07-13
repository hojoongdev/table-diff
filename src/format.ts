import { palette, type Palette } from './colors.js';
import type { TableDiffResult } from './diff.js';
import type { Row } from './types.js';

export interface FormatOptions {
  /** Emit ANSI colors (pretty format only). Default: false. */
  color?: boolean;
  /** Max rows rendered per section (removed/added/changed). 0 or undefined = all. */
  limit?: number;
  /** Labels for the two inputs — typically the file paths. */
  beforeLabel?: string;
  afterLabel?: string;
}

const MAX_VALUE = 80;
const MAX_PREVIEW_FIELDS = 6;

/** One value, rendered short and unambiguous: `(empty)` vs `(missing)`, ISO dates, JSON for the rest. */
function compactValue(value: unknown): string {
  if (value === undefined) return '(missing)';
  if (value === null) return 'null';
  if (value instanceof Date) return value.toISOString();
  let s: string;
  if (typeof value === 'string') {
    if (value === '') return '(empty)';
    s = /[\n\r\t]/.test(value) ? JSON.stringify(value) : value;
  } else if (typeof value === 'object') {
    try {
      s = JSON.stringify(value);
    } catch {
      s = String(value);
    }
  } else {
    s = String(value);
  }
  return s.length > MAX_VALUE ? `${s.slice(0, MAX_VALUE - 1)}…` : s;
}

function fmtCount(n: number): string {
  return n.toLocaleString('en-US');
}

/** `id=42`, or `store=SEA, sku=A101` for composite keys. */
function keyLabel(key: unknown, keys: string[]): string {
  if (key !== null && typeof key === 'object') {
    return Object.entries(key as Row)
      .map(([k, v]) => `${k}=${compactValue(v)}`)
      .join(', ');
  }
  return `${keys[0]}=${compactValue(key)}`;
}

function rowKeyLabel(row: Row, keys: string[]): string {
  return keys.map((k) => `${k}=${compactValue(row[k])}`).join(', ');
}

/** The non-key fields of a row, first few only: `name=Widget, price=1.99, …+3 more`. */
function rowPreview(row: Row, keys: string[]): string {
  const rest = Object.entries(row).filter(([k]) => !keys.includes(k));
  const shown = rest.slice(0, MAX_PREVIEW_FIELDS).map(([k, v]) => `${k}=${compactValue(v)}`);
  if (rest.length > MAX_PREVIEW_FIELDS) shown.push(`…+${rest.length - MAX_PREVIEW_FIELDS} more`);
  return shown.join(', ');
}

function cap<T>(items: readonly T[], limit: number | undefined): { shown: readonly T[]; hidden: number } {
  if (!limit || limit <= 0 || items.length <= limit) return { shown: items, hidden: 0 };
  return { shown: items.slice(0, limit), hidden: items.length - limit };
}

function summaryLine(result: TableDiffResult, c: Palette): string {
  const s = result.summary;
  return [
    c.green(`+${fmtCount(s.added)} added`),
    c.red(`-${fmtCount(s.removed)} removed`),
    c.yellow(`~${fmtCount(s.changed)} changed`),
    c.dim(`${fmtCount(s.unchanged)} unchanged`),
  ].join('  ');
}

/** One grep-friendly line: `added=1 removed=1 changed=3 unchanged=1204`. */
export function formatSummary(result: TableDiffResult): string {
  const s = result.summary;
  return `added=${s.added} removed=${s.removed} changed=${s.changed} unchanged=${s.unchanged}`;
}

/** Git-style colored report for the terminal. */
export function formatPretty(result: TableDiffResult, options: FormatOptions = {}): string {
  const c = palette(options.color ?? false);
  const before = options.beforeLabel ?? 'before';
  const after = options.afterLabel ?? 'after';
  const lines: string[] = [];

  lines.push(`${c.bold(before)} ${c.dim('→')} ${c.bold(after)}   ${c.dim(`key: ${result.key.join(', ')}`)}`);
  if (result.columnsAdded.length > 0) {
    lines.push(`  ${c.green(`columns added: ${result.columnsAdded.join(', ')}`)}`);
  }
  if (result.columnsRemoved.length > 0) {
    lines.push(`  ${c.red(`columns removed: ${result.columnsRemoved.join(', ')}`)}`);
  }
  lines.push('');

  if (result.same) {
    lines.push(`${c.green('✓ no differences')} ${c.dim(`(${fmtCount(result.summary.unchanged)} matched rows compared)`)}`);
    return lines.join('\n');
  }

  const removed = cap(result.removed, options.limit);
  for (const row of removed.shown) {
    const preview = rowPreview(row, result.key);
    lines.push(`${c.red(`- ${rowKeyLabel(row, result.key)}`)}${preview ? `   ${c.dim(preview)}` : ''}`);
  }
  if (removed.hidden > 0) lines.push(c.dim(`  … ${fmtCount(removed.hidden)} more removed (use --limit 0 to show all)`));

  const added = cap(result.added, options.limit);
  for (const row of added.shown) {
    const preview = rowPreview(row, result.key);
    lines.push(`${c.green(`+ ${rowKeyLabel(row, result.key)}`)}${preview ? `   ${c.dim(preview)}` : ''}`);
  }
  if (added.hidden > 0) lines.push(c.dim(`  … ${fmtCount(added.hidden)} more added (use --limit 0 to show all)`));

  const changed = cap(result.changed, options.limit);
  for (const change of changed.shown) {
    lines.push(c.yellow(`~ ${keyLabel(change.key, result.key)}`));
    for (const [field, { from, to }] of Object.entries(change.fields)) {
      lines.push(`    ${c.cyan(field)}: ${c.red(compactValue(from))} ${c.dim('→')} ${c.green(compactValue(to))}`);
    }
  }
  if (changed.hidden > 0) lines.push(c.dim(`  … ${fmtCount(changed.hidden)} more changed (use --limit 0 to show all)`));

  lines.push('');
  lines.push(summaryLine(result, c));
  return lines.join('\n');
}

function mdCell(value: unknown): string {
  return compactValue(value)
    .replace(/\\/g, '\\\\')
    .replace(/\|/g, '\\|')
    .replace(/\r?\n/g, '<br>');
}

function mdTable(header: string[], rows: string[][]): string[] {
  return [
    `| ${header.join(' | ')} |`,
    `| ${header.map(() => '---').join(' | ')} |`,
    ...rows.map((cells) => `| ${cells.join(' | ')} |`),
  ];
}

/** Key first, then the remaining columns — the column order for full-row tables. */
function orderedColumns(result: TableDiffResult): string[] {
  return [...result.key, ...result.columns.filter((col) => !result.key.includes(col))];
}

function keyCells(key: unknown, keys: string[]): string[] {
  if (key !== null && typeof key === 'object') {
    return keys.map((k) => mdCell((key as Row)[k]));
  }
  return [mdCell(key)];
}

/** Markdown report — made for PR comments and `$GITHUB_STEP_SUMMARY`. */
export function formatMarkdown(result: TableDiffResult, options: FormatOptions = {}): string {
  const before = options.beforeLabel ?? 'before';
  const after = options.afterLabel ?? 'after';
  const s = result.summary;
  const lines: string[] = [];

  lines.push(`### \`${before}\` → \`${after}\``, '');

  const meta: string[] = [`key: \`${result.key.join(', ')}\``];
  if (result.columnsAdded.length > 0) meta.push(`columns added: \`${result.columnsAdded.join('`, `')}\``);
  if (result.columnsRemoved.length > 0) meta.push(`columns removed: \`${result.columnsRemoved.join('`, `')}\``);

  if (result.same) {
    lines.push(`✅ **No differences** — ${fmtCount(s.unchanged)} matched rows compared. ${meta.join(' · ')}`);
    return lines.join('\n');
  }

  lines.push(
    `**+${fmtCount(s.added)} added · −${fmtCount(s.removed)} removed · ~${fmtCount(s.changed)} changed · ${fmtCount(s.unchanged)} unchanged** — ${meta.join(' · ')}`,
    '',
  );

  const columns = orderedColumns(result);

  const removed = cap(result.removed, options.limit);
  if (result.removed.length > 0) {
    lines.push(`#### − Removed (${fmtCount(result.removed.length)})`, '');
    lines.push(...mdTable(columns, removed.shown.map((row) => columns.map((col) => mdCell(row[col])))));
    if (removed.hidden > 0) lines.push('', `_…and ${fmtCount(removed.hidden)} more removed rows — rerun with \`--limit 0\` for the full list._`);
    lines.push('');
  }

  const added = cap(result.added, options.limit);
  if (result.added.length > 0) {
    lines.push(`#### + Added (${fmtCount(result.added.length)})`, '');
    lines.push(...mdTable(columns, added.shown.map((row) => columns.map((col) => mdCell(row[col])))));
    if (added.hidden > 0) lines.push('', `_…and ${fmtCount(added.hidden)} more added rows — rerun with \`--limit 0\` for the full list._`);
    lines.push('');
  }

  const changed = cap(result.changed, options.limit);
  if (result.changed.length > 0) {
    lines.push(`#### ~ Changed (${fmtCount(result.changed.length)})`, '');
    const header = [...result.key, 'column', 'before', 'after'];
    const rows: string[][] = [];
    for (const change of changed.shown) {
      for (const [field, { from, to }] of Object.entries(change.fields)) {
        rows.push([...keyCells(change.key, result.key), mdCell(field), mdCell(from), mdCell(to)]);
      }
    }
    lines.push(...mdTable(header, rows));
    if (changed.hidden > 0) lines.push('', `_…and ${fmtCount(changed.hidden)} more changed rows — rerun with \`--limit 0\` for the full list._`);
  }

  while (lines[lines.length - 1] === '') lines.pop();
  return lines.join('\n');
}

/** Full machine-readable report. `undefined` (a missing column) is emitted as `null`. */
export function formatJson(result: TableDiffResult, options: FormatOptions = {}): string {
  const payload = {
    before: options.beforeLabel ?? 'before',
    after: options.afterLabel ?? 'after',
    key: result.key,
    same: result.same,
    summary: result.summary,
    columns: result.columns,
    columnsAdded: result.columnsAdded,
    columnsRemoved: result.columnsRemoved,
    added: result.added,
    removed: result.removed,
    changed: result.changed,
  };
  return JSON.stringify(payload, (_k, v: unknown) => (v === undefined ? null : v), 2);
}
