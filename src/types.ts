import type { Row } from 'rowset-diff';

export type { Row };

/** A parsed table: the column names (header order) and the data rows. */
export interface Table {
  columns: string[];
  rows: Row[];
}
