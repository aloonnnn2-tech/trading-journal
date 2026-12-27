import type { ImportTarget } from "./import";
import { EDITABLE_CORE_FIELDS } from "./types";

// Which column of a pasted or uploaded table is which. Pure and shared by the
// file picker and the paste box, so both read a table the same way.

export interface ImportTable {
  headers: string[];
  rows: Record<string, string>[];
}

/** What a trade can't be written down without. An open one has no exit yet. */
export const EXPECTED_COLUMNS: { key: ImportTarget; label: string }[] = [
  { key: "ticker", label: "Symbol" },
  { key: "direction", label: "Side" },
  { key: "entry_date", label: "Entry date" },
  { key: "entry_price", label: "Entry price" },
  { key: "exit_date", label: "Exit date" },
  { key: "exit_price", label: "Exit price" },
];

/** Other names spreadsheets and broker exports use. Compared with spaces,
 *  case and punctuation removed. A name that could mean two things ("Price",
 *  "Date", "Amount") is left out: the user says which it is. */
const NAMES: Partial<Record<ImportTarget, string[]>> = {
  ticker: ["symbol", "stock", "instrument", "stocksymbol", "tickersymbol", "underlying"],
  company_name: ["company", "companyname"],
  direction: ["side", "longshort", "positiontype", "tradetype", "tradeside", "buysell", "longorshort"],
  entry_date: [
    "opendate", "openingdate", "openeddate", "dateopened", "buydate", "datein", "entrytime", "opentime", "entrydatetime",
    "dateofentry", "openedat", "purchasedate", "dateacquired",
  ],
  exit_date: [
    "closedate", "closingdate", "closeddate", "dateclosed", "selldate", "dateout", "exittime", "closetime", "exitdatetime",
    "dateofexit", "closedat", "saledate", "datesold", "solddate",
  ],
  entry_price: [
    "entry", "buyprice", "openprice", "openingprice", "avgentry", "avgentryprice", "averageentryprice", "averageentry",
    "pricein", "avgbuyprice", "purchaseprice",
  ],
  exit_price: [
    "exit", "sellprice", "closeprice", "closingprice", "avgexit", "avgexitprice", "averageexitprice", "averageexit",
    "priceout", "avgsellprice", "saleprice",
  ],
  shares: ["quantity", "qty", "size", "units", "volume", "numberofshares", "noofshares", "contracts", "shareqty", "positionsizeshares"],
  lots: ["lot", "lotsize"],
  stop_loss: ["stop", "sl", "stopprice", "initialstop", "stoplossprice"],
  take_profit: ["target", "tp", "targetprice", "profittarget", "takeprofitprice"],
  commission: ["commissions", "comm", "fee", "fees", "totalfees", "commissionfee", "ibcommission"],
  rules_followed: ["followedrules", "followedplan", "followedyourrules"],
  risk_amount: ["risk", "riskusd"],
  risk_percent: ["riskpercentage", "riskpct"],
  setup: ["setuptag", "strategy", "playbook", "pattern", "setupname", "strategyname"],
  notes: ["note", "comment", "comments", "remarks", "tradenotes"],
};

/** Columns the app works out for itself, so leaving them out loses nothing. */
const CALCULATED = new Set([
  "dollarpl", "percentreturn", "rmultiple", "riskrewardratio", "pl", "pnl", "profit", "profitloss", "netpl", "netpnl",
  "return", "realizedpl", "realizedpnl", "gainloss", "r",
]);

const plain = (name: string) => name.trim().toLowerCase().replace(/%/g, "percent").replace(/[^\p{L}\p{N}]+/gu, "");

const LOOKUP = new Map<string, ImportTarget>([
  ...EDITABLE_CORE_FIELDS.map((key) => [plain(key), key] as const),
  ["setup", "setup"],
  ["notes", "notes"],
  ...Object.entries(NAMES).flatMap(([key, names = []]) => names.map((n) => [n, key as ImportTarget] as const)),
]);

export function guessColumn(header: string): ImportTarget {
  return LOOKUP.get(plain(header)) ?? "ignore";
}

export function isCalculated(header: string): boolean {
  return CALCULATED.has(plain(header));
}

/** "Entry Time" beside "Entry Date" is only the hour. */
const isTime = (header: string) => /time$/.test(plain(header)) && !/date/.test(plain(header));

/** A guess for every column. Two columns can't fill one field: the first wins,
 *  but a date column beats a time. */
export function guessMapping(headers: string[], custom: { id: string; key: string; label: string }[] = []): Record<string, ImportTarget> {
  const owner = new Map<ImportTarget, string>();
  const mapping: Record<string, ImportTarget> = {};
  for (const header of headers) {
    let target = guessColumn(header);
    if (target === "ignore") {
      // The journal's own export carries the user's fields under their labels.
      const field = custom.find((f) => plain(f.label) === plain(header) || plain(f.key) === plain(header));
      if (field && plain(header)) target = `custom:${field.id}`;
    }
    const before = owner.get(target);
    if (target !== "ignore" && before !== undefined) {
      if (isTime(before) && !isTime(header)) mapping[before] = "ignore";
      else target = "ignore";
    }
    mapping[header] = target;
    if (target !== "ignore") owner.set(target, header);
  }
  return mapping;
}

export function missingColumns(mapping: Record<string, ImportTarget>): string[] {
  const mapped = new Set(Object.values(mapping));
  return EXPECTED_COLUMNS.filter((c) => !mapped.has(c.key)).map((c) => c.label);
}

/** Columns nothing will be read from, other than ones the app calculates. */
export function unusedColumns(table: ImportTable, mapping: Record<string, ImportTarget>): string[] {
  return table.headers.filter(
    (h) => (mapping[h] ?? "ignore") === "ignore" && !isCalculated(h) && table.rows.some((r) => r[h]?.trim()),
  );
}

const HEADER_SEARCH = 20;

/**
 * Rows of cells to a table. Broker exports often open with an account line or
 * two, so the header is the first of the top rows with three names we know;
 * failing that, the first row, unless it holds numbers: then there is no
 * header and the columns are numbered.
 */
export function toTable(cells: string[][]): ImportTable {
  const lines = cells.filter((line) => line.some((c) => c.trim() !== ""));
  if (lines.length === 0) return { headers: [], rows: [] };

  let at = lines
    .slice(0, HEADER_SEARCH)
    .findIndex((line) => new Set(line.map(guessColumn).filter((t) => t !== "ignore")).size >= 3);
  if (at === -1) at = lines[0].some((c) => /^\W*\d/.test(c)) ? -1 : 0;

  const width = Math.max(...lines.map((l) => l.length));
  const seen = new Map<string, number>();
  const headers = Array.from({ length: width }, (_, i) => {
    const name = (at === -1 ? "" : (lines[at][i] ?? "").trim()) || `Column ${i + 1}`;
    const count = (seen.get(name) ?? 0) + 1;
    seen.set(name, count);
    return count === 1 ? name : `${name} (${count})`;
  });
  const rows = lines.slice(at + 1).map((line) => Object.fromEntries(headers.map((h, i) => [h, (line[i] ?? "").trim()])));
  return { headers, rows };
}
