import { describe, expect, it } from 'vitest';
import { parseCsv } from '../src/csv.js';
import { tableDiff } from '../src/diff.js';

const BEFORE = parseCsv('id,name,price,updated_at\n1,Widget,9.99,t1\n2,Gadget,3.50,t1\n3,Doodad,1.00,t1\n');
const AFTER = parseCsv('id,name,price,updated_at\n3,Doodad,1.00,t2\n1,Widget,12.50,t2\n4,Thing,5.00,t2\n');

describe('tableDiff', () => {
  it('reports added, removed, and field-level changes, order-independently', () => {
    const result = tableDiff(BEFORE, AFTER, { key: 'id', ignore: ['updated_at'] });
    expect(result.summary).toEqual({ added: 1, removed: 1, changed: 1, unchanged: 1 });
    expect(result.added.map((r) => r.id)).toEqual(['4']);
    expect(result.removed.map((r) => r.id)).toEqual(['2']);
    expect(result.changed).toHaveLength(1);
    expect(result.changed[0]!.key).toBe('1');
    expect(result.changed[0]!.fields).toEqual({ price: { from: '9.99', to: '12.50' } });
    expect(result.same).toBe(false);
  });

  it('is a clean pass when only ignored columns differ', () => {
    const result = tableDiff(
      parseCsv('id,v,updated_at\n1,a,t1\n'),
      parseCsv('id,v,updated_at\n1,a,t2\n'),
      { key: 'id', ignore: ['updated_at'] },
    );
    expect(result.same).toBe(true);
    expect(result.summary.unchanged).toBe(1);
  });

  it('supports composite keys', () => {
    const before = parseCsv('store,sku,qty\nSEA,A1,5\nPDX,A1,7\n');
    const after = parseCsv('store,sku,qty\nPDX,A1,7\nSEA,A1,6\n');
    const result = tableDiff(before, after, { key: ['store', 'sku'] });
    expect(result.changed).toHaveLength(1);
    expect(result.changed[0]!.key).toEqual({ store: 'SEA', sku: 'A1' });
  });

  it('validates the key against both headers, naming the side', () => {
    expect(() => tableDiff(BEFORE, AFTER, { key: 'nope', beforeLabel: '"old.csv"' })).toThrow(
      /Key column "nope" not found in "old.csv"\. Available columns: id, name, price, updated_at/,
    );
  });

  it('tracks column-level adds and removes', () => {
    const before = parseCsv('id,price\n1,9.99\n');
    const after = parseCsv('id,discount\n1,0.10\n');
    const result = tableDiff(before, after, { key: 'id' });
    expect(result.columns).toEqual(['id', 'price', 'discount']);
    expect(result.columnsAdded).toEqual(['discount']);
    expect(result.columnsRemoved).toEqual(['price']);
    // price went missing, discount appeared — both are field changes on row 1
    expect(result.changed[0]!.fields).toEqual({
      price: { from: '9.99', to: undefined },
      discount: { from: undefined, to: '0.10' },
    });
  });

  it('throws on duplicate keys by default, collapses with keep-last', () => {
    const dup = parseCsv('id,v\n1,a\n1,b\n');
    const one = parseCsv('id,v\n1,b\n');
    expect(() => tableDiff(dup, one, { key: 'id' })).toThrow(/duplicate key/);
    const result = tableDiff(dup, one, { key: 'id', duplicates: 'keep-last' });
    expect(result.same).toBe(true);
    expect(result.summary.unchanged).toBe(1); // unique keys, not raw row count
  });

  it('rejects an empty key list', () => {
    expect(() => tableDiff(BEFORE, AFTER, { key: [] })).toThrow(/at least one column/);
  });
});
