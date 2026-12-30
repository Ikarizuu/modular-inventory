export interface SheetLink {
  version: string;
  spreadsheet_id: string;
  spreadsheet_title: string;
  connected_at: string;
  last_synced_at: string | null;
}

export type Cell = string | number | boolean | null;
export type Grid = Cell[][];
export type Tabs = { items: number; stock: number; ledger: number };
export type SheetState = {
  tabs: Tabs;
  columns: { key: string; title: string }[];
  rows: Grid;
};

export type SheetReview = {
  fingerprint: string;
  initial: boolean;
  itemCount: number;
  stockCount: number;
  ledgerCount: number;
  newRows: number;
  imports: { row: number; name: string; field: string; before: Cell; after: Cell }[];
  exports: number;
  issues: string[];
};
