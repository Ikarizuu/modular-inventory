import "server-only";

import { randomInt } from "node:crypto";
import type { Cell, Grid, Tabs } from "@/types/sync";
import { fileId } from "./client";
import { SheetError } from "./mapper";

const titles = { items: "Items", stock: "Stock on hand", ledger: "Transaction ledger" };
const keys = Object.keys(titles) as (keyof Tabs)[];
type Properties = { sheetId: number; title: string; gridProperties: { rowCount: number; columnCount: number } };
type Tab = {
  properties: Properties;
  protectedRanges?: { description?: string; protectedRangeId: number; requestingUserCanEdit?: boolean }[];
};
type GoogleCell = { userEnteredValue?: { stringValue?: string; numberValue?: number; boolValue?: boolean; formulaValue?: string } };
type Request = Record<string, unknown>;

async function google<T>(url: string, token: string, body?: unknown): Promise<T> {
  const response = await fetch(url, {
    method: body ? "POST" : "GET", cache: "no-store", redirect: "error", signal: AbortSignal.timeout(25000),
    headers: { Authorization: "Bearer " + token, "Content-Type": "application/json" },
    body: body ? JSON.stringify(body) : undefined,
  });
  if (!response.ok) throw new SheetError(response.status === 429
    ? "Google Sheets is busy. Wait a minute and review again."
    : "Could not access the managed tabs. Check Google permissions and review again.");
  return response.json();
}

function decode(cell: GoogleCell): Cell {
  const value = cell.userEnteredValue;
  return value?.stringValue || (value?.numberValue ?? value?.boolValue ?? null);
}

// Write literal types. A name, supplier or ledger note beginning with '=' must
// never be interpreted as a Google Sheets formula.
function encode(value: Cell) {
  if (value === null) return {};
  const input = typeof value === "string" ? { stringValue: value }
    : typeof value === "number" ? { numberValue: value } : { boolValue: value };
  return { userEnteredValue: input };
}

function appendGrid(requests: Request[], sheetId: number, grid: Grid, startRowIndex: number) {
  if (!grid.length) return;
  requests.push({ updateCells: {
    start: { sheetId, rowIndex: startRowIndex, columnIndex: 0 },
    rows: grid.map((row) => ({ values: row.map(encode) })), fields: "userEnteredValue",
  } });
}

function writeGrid(requests: Request[], key: keyof Tabs, sheetId: number, grid: Grid, existing: Tab | undefined, prior: Grid) {
  const width = grid[0]!.length;
  const height = Math.max(2, grid.length);
  if (!existing) {
    requests.push({ addSheet: { properties: {
      sheetId, title: titles[key], gridProperties: { rowCount: height, columnCount: width, frozenRowCount: 1 },
    } } });
  } else {
    const size = existing.properties.gridProperties;
    for (const [dimension, length] of [["ROWS", height - size.rowCount], ["COLUMNS", width - size.columnCount]] as const) {
      if (length > 0) requests.push({ appendDimension: { sheetId, dimension, length } });
    }
  }

  if (key === "items" && existing && JSON.stringify(prior[0]) === JSON.stringify(grid[0])) {
    // Leave unchanged cells alone, including any subsequent collaborator edits.
    for (let i = 1; i < Math.min(prior.length, grid.length); i++) {
      grid[i]!.forEach((value, columnIndex) => {
        if (value === (prior[i]?.[columnIndex] ?? null)) return;
        requests.push({ updateCells: {
          start: { sheetId, rowIndex: i, columnIndex }, rows: [{ values: [encode(value)] }], fields: "userEnteredValue",
        } });
      });
    }
    appendGrid(requests, sheetId, grid.slice(prior.length), prior.length);
  } else {
    // Only these three app-created tabs are managed. Clear obsolete exported
    // values in the same atomic batch without removing any other user tabs.
    requests.push({ updateCells: {
      range: { sheetId }, rows: grid.map((row) => ({ values: row.map(encode) })), fields: "userEnteredValue",
    } });
  }

  requests.push(
    { updateDimensionProperties: {
      range: { sheetId, dimension: "COLUMNS", startIndex: 0, endIndex: 1 },
      properties: { hiddenByUser: true }, fields: "hiddenByUser",
    } },
    { repeatCell: {
      range: { sheetId, startRowIndex: 0, endRowIndex: 1 },
      cell: { userEnteredFormat: { textFormat: { bold: true }, wrapStrategy: "WRAP" } },
      fields: "userEnteredFormat.textFormat.bold,userEnteredFormat.wrapStrategy",
    } },
  );
  if (!existing) requests.push({ autoResizeDimensions: {
    dimensions: { sheetId, dimension: "COLUMNS", startIndex: 1, endIndex: width },
  } });
}

export function workbook(id: string, token: string, version: string) {
  const url = "https://sheets.googleapis.com/v4/spreadsheets/" + fileId.parse(id);
  const marker = "StockList " + version;
  // Existing workbooks keep the protection description from before the rename.
  const matchesMarker = ({ description }: { description?: string }) =>
    description === marker || description === "StockLedger " + version;
  async function read(tabs?: Tabs) {
    const formulas = new Set<string>();
    const book = await google<{ sheets: Tab[] }>(url +
      "?fields=sheets(properties(sheetId,title,gridProperties(rowCount,columnCount)),protectedRanges(protectedRangeId,description,requestingUserCanEdit))", token);
    const sheets = book.sheets;
    if (!tabs) {
      const collision = sheets.find(({ properties }) => keys.some((key) => titles[key].toLowerCase() === properties.title.toLowerCase()));
      if (collision) throw new SheetError("Rename the existing “" + collision.properties.title + "” tab first. Setup only creates new tabs.");
      return { sheets, grid: [] as Grid, formulas };
    }
    for (const key of keys) {
      const target = sheets.find(({ properties }) => properties.sheetId === tabs[key]);
      const protection = target?.protectedRanges?.find(matchesMarker);
      if (!protection?.requestingUserCanEdit) throw new SheetError("Restore the managed " + titles[key] + " tab and its protection before continuing.");
    }
    type Result = { sheets: { data?: { rowData?: { values?: GoogleCell[] }[] }[] }[] };
    const data = await google<Result>(url + ":getByDataFilter?fields=sheets(data(rowData(values(userEnteredValue))))", token,
      { dataFilters: [{ gridRange: { sheetId: tabs.items } }], includeGridData: true });
    const rows = data.sheets[0]?.data?.[0]?.rowData ?? [];
    const grid = rows.map(({ values }, index) => {
      const cells = (values ?? []).map((cell, column) => {
        if (cell.userEnteredValue?.formulaValue != null) {
          formulas.add(index + ":" + column);
          return "Formula";
        }
        return decode(cell);
      });
      while (cells.at(-1) === null) cells.pop();
      return cells;
    });
    while (grid.at(-1)?.length === 0) grid.pop();
    return { sheets, grid, formulas };
  }

  async function prepare(previous: Awaited<ReturnType<typeof read>>, existing: Tabs | undefined, grids: Record<keyof Tabs, Grid>) {
    const tabs = existing ?? { items: randomInt(1, 2 ** 30), stock: randomInt(1, 2 ** 30), ledger: randomInt(1, 2 ** 30) };
    const requests: Request[] = [];
    const account = await google<{ user: { emailAddress: string } }>(
      "https://www.googleapis.com/drive/v3/about?fields=user(emailAddress)", token);
    if (!account.user.emailAddress) throw new SheetError("Could not confirm the Google account.");
    for (const key of keys) {
      const sheetId = tabs[key];
      const old = existing && previous.sheets.find(({ properties }) => properties.sheetId === sheetId);
      writeGrid(requests, key, sheetId, grids[key], old, previous.grid);
      const protection = old?.protectedRanges?.find(matchesMarker);
      const protectedRange = {
        range: { sheetId }, description: marker, warningOnly: false, editors: { users: [account.user.emailAddress] },
        unprotectedRanges: key === "items" ? [{ sheetId, startRowIndex: 1, startColumnIndex: 1 }] : [],
      };
      requests.push(protection ? { updateProtectedRange: {
        protectedRange: { ...protectedRange, protectedRangeId: protection.protectedRangeId },
        fields: "range,warningOnly,editors,unprotectedRanges",
      } } : { addProtectedRange: { protectedRange } });
    }
    return { tabs, publish: () => google(url + ":batchUpdate?fields=spreadsheetId", token, { requests }) };
  }
  return { read, prepare };
}
