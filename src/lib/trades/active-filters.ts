import { formatMoney } from "@/lib/format/money";
import { ORDER_TYPE_LABELS } from "./order-labels";

// The Trades page's URL parameters: which ones a link must carry, and which
// ones show as removable chips. The URL is the only state the filters have.

export interface TradesSearchParams {
  folder?: string;
  status?: string;
  q?: string;
  strategy?: string;
  market?: string;
  emotion?: string;
  direction?: string;
  orderType?: string;
  plMin?: string;
  plMax?: string;
  riskMin?: string;
  riskMax?: string;
  fieldKey?: string;
  fieldValue?: string;
  sort?: string;
  dir?: string;
  page?: string;
}

const PARAMS: (keyof TradesSearchParams)[] = [
  "folder", "status", "q", "strategy", "market", "emotion", "direction", "orderType", "plMin", "plMax",
  "riskMin", "riskMax", "fieldKey", "fieldValue", "sort", "dir",
];

/** A /trades link with some parameters changed; `undefined` drops one. */
export function tradesHref(params: TradesSearchParams, overrides: Partial<TradesSearchParams>): string {
  const next = { ...params, ...overrides };
  const query = new URLSearchParams();
  for (const key of PARAMS) {
    const value = next[key];
    if (value) query.set(key, value);
  }
  if (next.page && next.page !== "1") query.set("page", next.page);
  const qs = query.toString();
  return qs ? `/trades?${qs}` : "/trades";
}

export const SORT_OPTIONS: { value: string; label: string }[] = [
  { value: "created_at:desc", label: "Newest first" },
  { value: "created_at:asc", label: "Oldest first" },
  { value: "ticker:asc", label: "Ticker A-Z" },
  { value: "dollar_pl:desc", label: "P/L: high to low" },
  { value: "dollar_pl:asc", label: "P/L: low to high" },
  { value: "entry_date:desc", label: "Entry date: newest" },
];
export const DEFAULT_SORT = SORT_OPTIONS[0].value;

export interface FilterChip {
  key: string;
  label: string;
  /** The parameters that removing this chip clears. */
  clears: (keyof TradesSearchParams)[];
}

type Named = { id: string; name: string };

/** One chip per filter in force. Status is left out: its tabs show it. */
export function activeFilterChips(
  params: TradesSearchParams,
  lookup: { folders: Named[]; strategies: Named[]; fields: { key: string; label: string }[] },
): FilterChip[] {
  const chips: FilterChip[] = [];
  const add = (key: string, label: string, ...clears: (keyof TradesSearchParams)[]) => chips.push({ key, label, clears });
  const nameOf = (list: Named[], id: string) => list.find((x) => x.id === id)?.name ?? "not found";
  const money = (v: string) => formatMoney(Number(v));

  if (params.q) add("q", `Search: ${params.q}`, "q");
  if (params.folder) add("folder", `Folder: ${nameOf(lookup.folders, params.folder)}`, "folder");
  if (params.strategy) add("strategy", `Strategy: ${nameOf(lookup.strategies, params.strategy)}`, "strategy");
  if (params.market) add("market", `Market: ${params.market}`, "market");
  if (params.emotion) add("emotion", `Emotion: ${params.emotion}`, "emotion");
  if (params.direction) add("direction", `Direction: ${params.direction}`, "direction");
  if (params.orderType === "unset") add("orderType", "Order type: not set", "orderType");
  else if (params.orderType && params.orderType in ORDER_TYPE_LABELS) {
    add("orderType", `Order type: ${ORDER_TYPE_LABELS[params.orderType as keyof typeof ORDER_TYPE_LABELS]}`, "orderType");
  }
  if (params.plMin) add("plMin", `P/L from ${money(params.plMin)}`, "plMin");
  if (params.plMax) add("plMax", `P/L up to ${money(params.plMax)}`, "plMax");
  if (params.riskMin) add("riskMin", `Risk from ${params.riskMin}%`, "riskMin");
  if (params.riskMax) add("riskMax", `Risk under ${params.riskMax}%`, "riskMax");
  if (params.fieldKey && params.fieldValue) {
    const label = lookup.fields.find((f) => f.key === params.fieldKey)?.label ?? params.fieldKey;
    add("field", `${label}: ${params.fieldValue}`, "fieldKey", "fieldValue");
  }
  const sort = SORT_OPTIONS.find((o) => o.value === `${params.sort}:${params.dir ?? "desc"}`);
  if (sort && sort.value !== DEFAULT_SORT) add("sort", `Sort: ${sort.label}`, "sort", "dir");
  return chips;
}
