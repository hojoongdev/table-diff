import { describe, expect, it } from 'vitest';
import { runCli, type CliIO } from '../src/run.js';

const OLD_CSV = 'id,name,price\n1,Widget,9.99\n2,Gadget,3.50\n';
const NEW_CSV = 'id,name,price\n2,Gadget,3.50\n1,Widget,12.50\n';

function makeIO(
  files: Record<string, string>,
  opts: { stdin?: string; isTTY?: boolean; env?: Record<string, string | undefined> } = {},
) {
  const out: string[] = [];
  const err: string[] = [];
  const io: CliIO = {
    stdout: (t) => out.push(t),
    stderr: (t) => err.push(t),
    readFile: (path) => {
      const content = files[path];
      if (content === undefined) throw new Error(`ENOENT: no such file or directory, open '${path}'`);
      return content;
    },
    readStdin: () => opts.stdin ?? '',
    isTTY: opts.isTTY ?? false,
    env: opts.env ?? {},
  };
  return { io, out: () => out.join(''), err: () => err.join('') };
}

const FILES = { 'old.csv': OLD_CSV, 'new.csv': NEW_CSV };

describe('runCli', () => {
  it('exits 1 and prints a pretty report when tables differ', () => {
    const { io, out } = makeIO(FILES);
    const code = runCli(['old.csv', 'new.csv', '--key', 'id'], io);
    expect(code).toBe(1);
    expect(out()).toContain('~ id=1');
    expect(out()).toContain('price: 9.99 → 12.50');
  });

  it('exits 0 on identical tables', () => {
    const { io, out } = makeIO({ 'a.csv': OLD_CSV, 'b.csv': OLD_CSV });
    const code = runCli(['a.csv', 'b.csv', '-k', 'id'], io);
    expect(code).toBe(0);
    expect(out()).toContain('✓ no differences');
  });

  it('supports composite keys via comma and repeated flags', () => {
    const csv = 'a,b,v\n1,2,x\n';
    const { io: io1 } = makeIO({ 'x.csv': csv, 'y.csv': csv });
    expect(runCli(['x.csv', 'y.csv', '--key', 'a,b'], io1)).toBe(0);
    const { io: io2 } = makeIO({ 'x.csv': csv, 'y.csv': csv });
    expect(runCli(['x.csv', 'y.csv', '-k', 'a', '-k', 'b'], io2)).toBe(0);
  });

  it('emits JSON labelled with the file paths', () => {
    const { io, out } = makeIO(FILES);
    const code = runCli(['old.csv', 'new.csv', '-k', 'id', '-f', 'json'], io);
    expect(code).toBe(1);
    const parsed = JSON.parse(out()) as { before: string; after: string; summary: { changed: number } };
    expect(parsed.before).toBe('old.csv');
    expect(parsed.after).toBe('new.csv');
    expect(parsed.summary.changed).toBe(1);
  });

  it('emits markdown and a one-line summary', () => {
    const md = makeIO(FILES);
    runCli(['old.csv', 'new.csv', '-k', 'id', '--format', 'markdown'], md.io);
    expect(md.out()).toContain('#### ~ Changed (1)');
    const sum = makeIO(FILES);
    runCli(['old.csv', 'new.csv', '-k', 'id', '--format', 'summary'], sum.io);
    expect(sum.out().trim()).toBe('added=0 removed=0 changed=1 unchanged=1');
  });

  it('--quiet prints nothing but still answers via exit code', () => {
    const { io, out, err } = makeIO(FILES);
    expect(runCli(['old.csv', 'new.csv', '-k', 'id', '--quiet'], io)).toBe(1);
    expect(out()).toBe('');
    expect(err()).toBe('');
  });

  it('requires --key and lists the available columns', () => {
    const { io, err } = makeIO(FILES);
    expect(runCli(['old.csv', 'new.csv'], io)).toBe(2);
    expect(err()).toContain('--key is required');
    expect(err()).toContain('id, name, price');
  });

  it('rejects an unknown key column with the available columns', () => {
    const { io, err } = makeIO(FILES);
    expect(runCli(['old.csv', 'new.csv', '-k', 'nope'], io)).toBe(2);
    expect(err()).toContain('Key column "nope" not found in "old.csv"');
    expect(err()).toContain('Available columns: id, name, price');
  });

  it('explains duplicate keys in file/flag terms', () => {
    const files = { 'dup.csv': 'id,v\n1,a\n1,b\n', 'one.csv': 'id,v\n1,b\n' };
    const { io, err } = makeIO(files);
    expect(runCli(['dup.csv', 'one.csv', '-k', 'id'], io)).toBe(2);
    expect(err()).toContain('duplicate key ["1"] in "dup.csv" (data row 2)');
    expect(err()).toContain('--duplicates keep-first');
    const retry = makeIO(files);
    expect(runCli(['dup.csv', 'one.csv', '-k', 'id', '--duplicates', 'keep-last'], retry.io)).toBe(0);
  });

  it('reads stdin for "-" with an explicit input format', () => {
    const { io, out } = makeIO({ 'new.csv': NEW_CSV }, { stdin: OLD_CSV });
    expect(runCli(['-', 'new.csv', '-k', 'id'], io)).toBe(1);
    expect(out()).toContain('~ id=1');
  });

  it('rejects stdin on both sides', () => {
    const { io, err } = makeIO({}, { stdin: OLD_CSV });
    expect(runCli(['-', '-', '-k', 'id'], io)).toBe(2);
    expect(err()).toContain('only one of the two inputs can be "-"');
  });

  it('diffs across formats (CSV vs JSON) when values match as strings', () => {
    const files = {
      'old.csv': 'id,name\n1,Widget\n',
      'new.json': '[{"id":"1","name":"Widget"}]',
    };
    const { io } = makeIO(files);
    expect(runCli(['old.csv', 'new.json', '-k', 'id'], io)).toBe(0);
  });

  it('fails helpfully on unknown extensions unless --input-format is given', () => {
    const files = { 'data.txt': OLD_CSV, 'new.csv': NEW_CSV };
    const bad = makeIO(files);
    expect(runCli(['data.txt', 'new.csv', '-k', 'id'], bad.io)).toBe(2);
    expect(bad.err()).toContain('--input-format');
    const good = makeIO(files);
    expect(runCli(['data.txt', 'new.csv', '-k', 'id', '--input-format', 'csv'], good.io)).toBe(1);
  });

  it('reports missing files with the side and path', () => {
    const { io, err } = makeIO({ 'new.csv': NEW_CSV });
    expect(runCli(['old.csv', 'new.csv', '-k', 'id'], io)).toBe(2);
    expect(err()).toContain('cannot read before input "old.csv"');
  });

  it('reports parse errors with the side and path', () => {
    const { io, err } = makeIO({ 'old.csv': 'a\n"broken\n', 'new.csv': NEW_CSV });
    expect(runCli(['old.csv', 'new.csv', '-k', 'a'], io)).toBe(2);
    expect(err()).toContain('before input "old.csv"');
    expect(err()).toContain('unterminated quoted field');
  });

  it('warns when --ignore names a column that exists nowhere', () => {
    const { io, err } = makeIO(FILES);
    expect(runCli(['old.csv', 'new.csv', '-k', 'id', '--ignore', 'updated_at'], io)).toBe(1);
    expect(err()).toContain('warning: --ignore column "updated_at" does not exist');
  });

  it('makes churn invisible with --ignore', () => {
    const files = {
      'old.csv': 'id,v,updated_at\n1,a,t1\n',
      'new.csv': 'id,v,updated_at\n1,a,t2\n',
    };
    const { io } = makeIO(files);
    expect(runCli(['old.csv', 'new.csv', '-k', 'id', '--ignore', 'updated_at'], io)).toBe(0);
  });

  it('validates flag values', () => {
    for (const args of [
      ['old.csv', 'new.csv', '-k', 'id', '-f', 'yaml'],
      ['old.csv', 'new.csv', '-k', 'id', '--duplicates', 'merge'],
      ['old.csv', 'new.csv', '-k', 'id', '--limit', '-1'],
      ['old.csv', 'new.csv', '-k', 'id', '--input-format', 'xlsx'],
    ]) {
      const { io } = makeIO(FILES);
      expect(runCli(args, io)).toBe(2);
    }
  });

  it('prints usage on unknown flags and wrong arity', () => {
    const bad = makeIO(FILES);
    expect(runCli(['old.csv', 'new.csv', '--nope'], bad.io)).toBe(2);
    expect(bad.err()).toContain('Usage');
    const arity = makeIO(FILES);
    expect(runCli(['old.csv'], arity.io)).toBe(2);
    expect(arity.err()).toContain('expected exactly two inputs');
  });

  it('honors --help and --version', () => {
    const help = makeIO({});
    expect(runCli(['--help'], help.io)).toBe(0);
    expect(help.out()).toContain('Usage');
    const ver = makeIO({});
    expect(runCli(['--version'], ver.io)).toBe(0);
    expect(ver.out().trim()).toMatch(/^\d+\.\d+\.\d+$/);
  });

  it('colors only when appropriate', () => {
    const plain = makeIO(FILES);
    runCli(['old.csv', 'new.csv', '-k', 'id'], plain.io);
    expect(plain.out()).not.toContain('\u001b[');

    const tty = makeIO(FILES, { isTTY: true });
    runCli(['old.csv', 'new.csv', '-k', 'id'], tty.io);
    expect(tty.out()).toContain('\u001b[');

    const noColorEnv = makeIO(FILES, { isTTY: true, env: { NO_COLOR: '1' } });
    runCli(['old.csv', 'new.csv', '-k', 'id'], noColorEnv.io);
    expect(noColorEnv.out()).not.toContain('\u001b[');

    const forced = makeIO(FILES);
    runCli(['old.csv', 'new.csv', '-k', 'id', '--color'], forced.io);
    expect(forced.out()).toContain('\u001b[');

    const mdNoColor = makeIO(FILES, { isTTY: true });
    runCli(['old.csv', 'new.csv', '-k', 'id', '-f', 'markdown'], mdNoColor.io);
    expect(mdNoColor.out()).not.toContain('\u001b[');
  });
});
