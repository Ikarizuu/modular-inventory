export interface SheetLink {
  version: string;
  spreadsheet_id: string;
  spreadsheet_title: string;
  connected_at: string;
  last_synced_at: string | null;
  daily_enabled: boolean;
}

export type SheetRun = {
  id: string;
  started_at: string;
  daily_date: string | null;
  status: "running" | "success" | "review" | "failed";
  conflicts: number;
  issues: number;
};

export type Cell = string | number | boolean | null;
export type Grid = Cell[][];
export type Tabs = { items: number; stock: number; ledger: number };
export type SheetState = {
  tabs: Tabs;
  columns: { key: string; title: string }[];
  rows: Grid;
};

export type Resolution = "app" | "sheet";
export type Choices = Record<string, Resolution>;
export type FieldDiff = {
  key: string;
  row: number;
  name: string;
  field: string;
  app: Cell;
  sheet: Cell;
  previous: Cell;
  action: "import" | "export" | "conflict";
};
export type SheetIssue = {
  row: number | null;
  field: string;
  name?: string;
  message: string;
  value?: Cell;
};

export type SheetReview = {
  fingerprint: string;
  initial: boolean;
  itemCount: number;
  stockCount: number;
  ledgerCount: number;
  newRows: number;
  fields: FieldDiff[];
  issues: SheetIssue[];
  units: { id: string; row: number; name: string; purchase: Cell; factor: Cell }[];
};
