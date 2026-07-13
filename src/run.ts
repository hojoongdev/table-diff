import { readFileSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { version } from '../package.json';
import { resolveColor } from './colors.js';
import { tableDiff, type TableDiffResult } from './diff.js';
import { formatJson, formatMarkdown, formatPretty, formatSummary } from './format.js';
import { inferFormat, parseTable, type InputFormat } from './parse.js';
import type { Table } from './types.js';

/** Everything the CLI touches in the outside world — injectable for tests. */
export interface CliIO {
  stdout(text: string): void;
  stderr(text: string): void;
  readFile(path: string): string;
  readStdin(): string;
  isTTY: boolean;
  env: Record<string, string | undefined>;
}

export function defaultIO(): CliIO {
  return {
    stdout: (text) => process.stdout.write(text),
    stderr: (text) => process.stderr.write(text),
    readFile: (path) => readFileSync(path, 'utf8'),
    readStdin: () => readFileSync(0, 'utf8'),
    isTTY: process.stdout.isTTY === true,
    env: process.env,
  };
}

const USAGE = `table-diff — diff two tables (CSV, TSV, JSON, JSONL) by key

Usage
  table-diff <before> <after> --key <columns>

  <before> and <after> are file paths, or "-" for stdin (one side only).
  The format is inferred from the extension; override with --input-format.

Options
  -k, --key <cols>          key column(s); comma-separate for a composite key   (required)
      --ignore <cols>       columns to exclude from comparison (e.g. updated_at)
      --fields <cols>       compare only these columns
  -f, --format <fmt>        pretty | markdown | json | summary      [default: pretty]
      --input-format <fmt>  csv | tsv | json | jsonl    (default: by extension; stdin: csv)
      --duplicates <mode>   throw | keep-first | keep-last          [default: throw]
      --limit <n>           rows shown per section, 0 = unlimited   [default: 20]
  -q, --quiet               print nothing; the exit code is the answer
      --color, --no-color   force colors on/off                     [default: auto]
  -h, --help                show this help
  -v, --version             print the version

Exit code
  0  tables match      1  differences found      2  error

Examples
  table-diff old.csv new.csv --key id
  table-diff old.csv new.csv --key store_id,sku --ignore updated_at
  table-diff before.json after.json --key id -f markdown >> "$GITHUB_STEP_SUMMARY"
  psql -c 'select * from users' --csv | table-diff - snapshot.csv --key user_id`;

const OUTPUT_FORMATS = ['pretty', 'markdown', 'md', 'json', 'summary'] as const;
const INPUT_FORMATS: readonly InputFormat[] = ['csv', 'tsv', 'json', 'jsonl'];
const DUPLICATE_MODES = ['throw', 'keep-first', 'keep-last'] as const;

function parseCliArgs(argv: string[]) {
  return parseArgs({
    args: argv,
    allowPositionals: true,
    options: {
      key: { type: 'string', short: 'k', multiple: true },
      ignore: { type: 'string', multiple: true },
      fields: { type: 'string', multiple: true },
      format: { type: 'string', short: 'f' },
      'input-format': { type: 'string' },
      duplicates: { type: 'string' },
      limit: { type: 'string' },
      quiet: { type: 'boolean', short: 'q' },
      color: { type: 'boolean' },
      'no-color': { type: 'boolean' },
      help: { type: 'boolean', short: 'h' },
      version: { type: 'boolean', short: 'v' },
    },
  });
}

/** Flatten repeatable, comma-separated flag values into one clean list. */
function splitList(values: string[] | undefined): string[] | undefined {
  if (!values) return undefined;
  const items = values
    .flatMap((v) => v.split(','))
    .map((s) => s.trim())
    .filter((s) => s !== '');
  return items.length > 0 ? items : undefined;
}

/** Run the CLI. Returns the process exit code; never throws. */
export function runCli(argv: string[], io: CliIO = defaultIO()): number {
  try {
    return main(argv, io);
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    io.stderr(`table-diff: ${message}\n`);
    return 2;
  }
}

function main(argv: string[], io: CliIO): number {
  let parsed: ReturnType<typeof parseCliArgs>;
  try {
    parsed = parseCliArgs(argv);
  } catch (err) {
    throw new Error(`${(err as Error).message}\n\n${USAGE}`);
  }
  const { values, positionals } = parsed;

  if (values.help) {
    io.stdout(`${USAGE}\n`);
    return 0;
  }
  if (values.version) {
    io.stdout(`${version}\n`);
    return 0;
  }

  if (positionals.length !== 2) {
    throw new Error(`expected exactly two inputs (<before> <after>), got ${positionals.length}.\n\n${USAGE}`);
  }
  const [beforePath, afterPath] = positionals as [string, string];
  if (beforePath === '-' && afterPath === '-') {
    throw new Error('only one of the two inputs can be "-" (stdin).');
  }

  const format = values.format ?? 'pretty';
  if (!(OUTPUT_FORMATS as readonly string[]).includes(format)) {
    throw new Error(`unknown --format "${format}" (expected pretty | markdown | json | summary).`);
  }

  const duplicates = values.duplicates ?? 'throw';
  if (!(DUPLICATE_MODES as readonly string[]).includes(duplicates)) {
    throw new Error(`unknown --duplicates "${duplicates}" (expected throw | keep-first | keep-last).`);
  }

  const limit = Number(values.limit ?? '20');
  if (!Number.isInteger(limit) || limit < 0) {
    throw new Error('--limit must be a non-negative integer (0 = unlimited).');
  }

  let inputFormat: InputFormat | undefined;
  if (values['input-format'] !== undefined) {
    const raw = values['input-format'];
    const normalized = raw === 'ndjson' ? 'jsonl' : raw;
    if (!INPUT_FORMATS.includes(normalized as InputFormat)) {
      throw new Error(`unknown --input-format "${raw}" (expected csv | tsv | json | jsonl).`);
    }
    inputFormat = normalized as InputFormat;
  }

  const loadSide = (path: string, label: string): Table => {
    const fmt = inputFormat ?? (path === '-' ? 'csv' : inferFormat(path));
    if (!fmt) {
      throw new Error(`cannot infer the format of "${path}" from its extension — pass --input-format csv|tsv|json|jsonl.`);
    }
    let text: string;
    try {
      text = path === '-' ? io.readStdin() : io.readFile(path);
    } catch (err) {
      throw new Error(`cannot read ${label} "${path}": ${(err as Error).message}`);
    }
    try {
      return parseTable(text, fmt);
    } catch (err) {
      throw new Error(`${label} "${path}": ${(err as Error).message}`);
    }
  };

  const before = loadSide(beforePath, 'before input');
  const after = loadSide(afterPath, 'after input');

  const keys = splitList(values.key);
  if (!keys) {
    const available = before.columns.length > 0 ? before.columns.join(', ') : '(none)';
    throw new Error(`--key is required. Columns in "${beforePath}": ${available}`);
  }

  const ignore = splitList(values.ignore);
  const fields = splitList(values.fields);
  for (const [flag, cols] of [
    ['--ignore', ignore],
    ['--fields', fields],
  ] as const) {
    if (!cols) continue;
    for (const col of cols) {
      if (!before.columns.includes(col) && !after.columns.includes(col)) {
        io.stderr(`table-diff: warning: ${flag} column "${col}" does not exist in either input.\n`);
      }
    }
  }

  let result: TableDiffResult;
  try {
    result = tableDiff(before, after, {
      key: keys,
      ignore,
      fields,
      duplicates: duplicates as (typeof DUPLICATE_MODES)[number],
      beforeLabel: `"${beforePath}"`,
      afterLabel: `"${afterPath}"`,
    });
  } catch (err) {
    // Re-shape the engine's duplicate-key error into file/flag terms.
    const m = /duplicate key (.+) in `(before|after)` \(index (\d+)\)/.exec((err as Error).message);
    if (m) {
      const path = m[2] === 'before' ? beforePath : afterPath;
      throw new Error(
        `duplicate key ${m[1]} in "${path}" (data row ${Number(m[3]) + 1}) — the key (${keys.join(', ')}) is not unique there. ` +
          'Pass --duplicates keep-first (or keep-last) to collapse duplicates.',
      );
    }
    throw err;
  }

  if (!values.quiet) {
    const color = resolveColor({ color: values.color, noColor: values['no-color'] }, io.env, io.isTTY);
    const formatOptions = { color, limit, beforeLabel: beforePath, afterLabel: afterPath };
    const text =
      format === 'json'
        ? formatJson(result, formatOptions)
        : format === 'markdown' || format === 'md'
          ? formatMarkdown(result, formatOptions)
          : format === 'summary'
            ? formatSummary(result)
            : formatPretty(result, formatOptions);
    io.stdout(`${text}\n`);
  }

  return result.same ? 0 : 1;
}
