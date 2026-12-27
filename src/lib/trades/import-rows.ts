import { contractSizeFor, deriveLotMoney, isUnits, lotInstrument, oldSizeProblem, settleLots } from "./lots";
import type { ImportTarget } from "./import";
import { buildCore, MORE, ORDER_TYPE_OPTIONS, PRIMARY, type FormValues } from "./screenshot-form";
import { isBlankCell, readDate, readNumber, readSide, type DateOrder } from "./import-values";
import { blockedReason, missingForReport } from "./backfill";

// A table's rows as the review list shows them, and back again as what the
// import route is sent. Pure: the page holds the state.

export interface ImportedRow {
  values: FormValues;
  setup: string;
  notes: string;
  rulesFollowed: boolean | null;
  /** Mapped columns the list has no field for, sent on as written. */
  extras: Partial<Record<ImportTarget, string>>;
  /** Full timestamps behind the days shown, when the file gave them. */
  exact: Partial<Record<"entry_date" | "exit_date", string>>;
  /** Cells that couldn't be read: the field, and what the file says. */
  unread: Record<string, string>;
}

const FIELDS = new Map([...PRIMARY, ...MORE].map((f) => [f.key as string, f]));
const CHOICES: Record<string, string[]> = {
  order_type: ORDER_TYPE_OPTIONS.map(([value]) => value),
  time_in_force: ["gtc", "day"],
};
const STATUSES = new Set(["pending", "open", "closed", "expired"]);

const RESULTS: [RegExp, string][] = [
  [/^(w|win|won|winner|winning)$/i, "win"],
  [/^(l|loss|lost|lose|loser|losing)$/i, "loss"],
  [/^(be|b\/e|break[\s_-]?even|scratch)$/i, "break_even"],
  [/^open$/i, "open"],
];
/** 0 here is how MetaTrader and others write "none". */
const ZERO_IS_NONE = ["stop_loss", "take_profit", "limit_price"];

/** Fields a trade is wrong without, when the file did give a value. */
const MUST_READ = ["ticker", "direction", "entry_price", "exit_price", "entry_date", "exit_date", "shares"];

export function readRow(
  row: Record<string, string>,
  mapping: Record<string, ImportTarget>,
  order: DateOrder | null,
): ImportedRow {
  const out: ImportedRow = { values: {}, setup: "", notes: "", rulesFollowed: null, extras: {}, exact: {}, unread: {} };
  for (const [column, target] of Object.entries(mapping)) {
    const raw = row[column];
    if (target === "ignore" || isBlankCell(raw)) continue;
    const text = raw.trim();
    const unread = () => {
      out.unread[target] = text.slice(0, 40);
    };

    if (target === "setup") out.setup = text.slice(0, 80);
    else if (target === "notes") out.notes = text;
    else if (target === "rules_followed") {
      if (/^(yes|y|true|1)$/i.test(text)) out.rulesFollowed = true;
      else if (/^(no|n|false|0)$/i.test(text)) out.rulesFollowed = false;
    } else if (target === "ticker") out.values.ticker = text.toUpperCase();
    else if (target === "direction") {
      const side = readSide(text);
      if (side) out.values.direction = side;
      else unread();
    } else if (target === "status") {
      const status = text.toLowerCase();
      if (status === "expired") out.extras.status = status;
      else if (STATUSES.has(status)) out.values.status = status;
    } else if (target === "result") {
      // Anything else ("$120") says nothing the prices don't: worked out on saving.
      const result = RESULTS.find(([words]) => words.test(text))?.[1];
      if (result) out.extras.result = result;
    } else if (target === "mode") {
      if (/^(trade|investment)$/i.test(text)) out.extras.mode = text.toLowerCase();
    } else if (target === "entry_date" || target === "exit_date") {
      const date = readDate(text, order);
      if (!date) unread();
      else {
        out.values[target] = date.day;
        if (date.exact) out.exact[target] = date.exact;
      }
    } else if (target === "lots" || target === "commission" || target === "contract_size") {
      const n = readNumber(text);
      if (n === null) unread();
      // A minus sign on a size says "sold", as it does on shares.
      else out.extras[target] = String(target === "commission" ? n : Math.abs(n));
    } else if (FIELDS.get(target)?.type === "number") {
      const n = readNumber(text);
      if (n === null) unread();
      // A minus sign on a size says "sold"; the side is its own field.
      else if (n !== 0 || !ZERO_IS_NONE.includes(target)) out.values[target] = String(target === "shares" ? Math.abs(n) : n);
    } else if (FIELDS.has(target)) {
      const choices = CHOICES[target];
      const value = choices ? text.toLowerCase().replace(/[\s-]+/g, "_") : text;
      if (choices && !choices.includes(value)) unread();
      else out.values[target] = value;
    } else out.extras[target] = text;
  }

  // One size per row, in the box the list shows. A pair sized in lots takes
  // the file's lots over its units; anything else is counted in shares.
  const { lots } = out.extras;
  const contract = Number(out.extras.contract_size) || null;
  const inLots = lotInstrument(out.values.ticker) != null;
  delete out.extras.lots;
  if (lots && inLots) out.values.shares = lots;
  else if (!lots && inLots && out.values.shares && Object.values(mapping).includes("lots")) {
    // The file has a Lots column and left it blank: this size is units, as in
    // our own export of a trade from before lots. In the thousands is read as
    // units anyway, and half a unit can only have meant lots.
    const units = Number(out.values.shares);
    const meantLots = oldSizeProblem({ ticker: out.values.ticker, shares: units })?.kind === "tiny";
    if (!isUnits(units) && !meantLots) out.values.shares = String(units / (contractSizeFor(out.values.ticker) ?? 1));
  } else if (lots && !out.values.shares) out.values.shares = String(Number(lots) * (contract ?? 1));
  // Without lots beside it, it would resize units that are already right.
  if (!lots || !inLots || !contract) delete out.extras.contract_size;
  // Any sign of an exit means it finished. Without one it is still open.
  if (!out.values.status && !out.extras.status) {
    const exited = out.values.exit_price || out.values.exit_date || out.unread.exit_price || out.unread.exit_date;
    out.values.status = exited ? "closed" : "open";
  }
  if (out.extras.status) out.values.status = "closed";
  return out;
}

const NAMES: Record<string, string> = {
  direction: "side",
  shares: "number of shares",
  entry_price: "entry price",
  exit_price: "exit price",
  entry_date: "entry date",
  exit_date: "exit date",
  stop_loss: "stop",
  take_profit: "target",
};
const nameOf = (field: string) => NAMES[field] ?? field.replace(/_/g, " ");

/** Cells that couldn't be read and haven't been filled in since. */
function stillUnread(row: ImportedRow, must: boolean): string[] {
  return Object.entries(row.unread)
    .filter(([field]) => MUST_READ.includes(field) === must && !row.values[field]?.trim())
    .map(([field, text]) => `Couldn't read the ${nameOf(field)}: "${text}".`);
}

/** Why a row can't be saved yet. Empty: it can. */
export function rowProblems(row: ImportedRow): string[] {
  const v = row.values;
  const problems = stillUnread(row, true);
  if (!v.ticker?.trim()) problems.push("Add the symbol.");
  else if (v.ticker.length > 32 || /[\u0000-\u001f\u007f<>{}`"\\;]/.test(v.ticker)) problems.push("That symbol can't be right. Check it.");
  if (!v.direction && !row.unread.direction && row.extras.mode?.toLowerCase() !== "investment") problems.push("Choose long or short.");
  if (!v.status) problems.push("Choose a status.");
  const order = blockedReason(v);
  if (order) problems.push(order);
  return problems;
}

/** Worth knowing, but the row can be saved. */
export function rowNotes(row: ImportedRow): string[] {
  return [
    row.values.status === "open" && !row.values.exit_price && !row.values.exit_date && "No exit in the file, so this is saved as an open trade.",
    row.extras.mode?.toLowerCase() === "investment" ? null : missingForReport(row.values),
    ...stillUnread(row, false).map((s) => `${s} It's left blank.`),
  ].filter((s): s is string => Boolean(s));
}

export interface ImportFields {
  /** Custom field ids the notes and the mistakes go to. Null: no such field. */
  notesFieldId: string | null;
  mistakesFieldId: string | null;
}

/** The row's core fields, sized by the file's own contract size when it has one. */
function coreOf(row: ImportedRow, accountBalance: number | null): Record<string, unknown> {
  const core = buildCore(row.values, accountBalance);
  if (core.lots == null) return core;
  const contract_size = Number(row.extras.contract_size) || core.contract_size;
  if (contract_size !== core.contract_size) {
    // Worked out for the usual size: drop what the file didn't say itself.
    for (const key of ["risk_amount", "risk_percent"] as const) if (!row.values[key]) delete core[key];
    const blank = {
      ticker: row.values.ticker, entry_price: null, stop_loss: null, shares: null, dollar_amount: null, risk_amount: null, risk_percent: null,
    };
    Object.assign(core, { contract_size }, deriveLotMoney(blank, { ...core, contract_size }, accountBalance));
  }
  return core;
}

/** One row for POST /api/trades/import: canonical names, plain values, no blanks. */
export function toImportRow(
  row: ImportedRow & { mistakes?: string[] },
  accountBalance: number | null,
  fields: ImportFields,
): Record<string, string> {
  const core = coreOf(row, accountBalance);
  for (const key of ["entry_date", "exit_date"] as const) {
    // Only while the day is still the file's.
    if (row.exact[key]?.slice(0, 10) === row.values[key]) core[key] = row.exact[key];
  }
  if (row.rulesFollowed !== null) core.rules_followed = row.rulesFollowed;
  const extras = { ...row.extras };
  delete extras.contract_size; // in core, with the lots it belongs to
  // "Expired" in the file stands only while the status is left alone.
  if (row.values.status !== "closed") delete extras.status;
  const out: Record<string, string> = {};
  for (const [key, value] of Object.entries({ ...core, ...extras })) {
    if (value != null && value !== "") out[key] = String(value);
  }
  if (row.setup.trim()) out.setup = row.setup.trim();
  if (row.notes && fields.notesFieldId) out[`custom:${fields.notesFieldId}`] = row.notes;
  if (row.rulesFollowed === false && row.mistakes?.length && fields.mistakesFieldId) {
    out[`custom:${fields.mistakesFieldId}`] = row.mistakes.join(";");
  }
  return out;
}

/** The row as the duplicate rule compares it: units, not lots. */
export function comparable(row: ImportedRow): Record<string, unknown> {
  const core = coreOf(row, null);
  if (core.lots != null) Object.assign(core, settleLots({}, core));
  return core;
}
