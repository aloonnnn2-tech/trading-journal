import Link from "next/link";
import { X } from "lucide-react";
import { Menu } from "@/components/ui/Menu";
import { PendingLinkHint } from "@/components/nav/pending-link-hint";
import { ORDER_TYPE_LABELS } from "@/lib/trades/order-labels";
import {
  activeFilterChips,
  SORT_OPTIONS,
  tradesHref,
  type TradesSearchParams,
} from "@/lib/trades/active-filters";

// Search, one Filters dropdown, and the filters in force as removable chips.
// A plain GET form: the URL holds the state, so a filtered list can be
// bookmarked and Back works.

const CONTROL =
  "w-full min-w-0 rounded-lg border border-zinc-300 bg-white px-3 py-1.5 text-sm text-zinc-900 outline-none focus:border-primary dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100";

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="flex min-w-0 flex-col gap-1 text-xs text-zinc-500 dark:text-zinc-400">
      {label}
      {children}
    </label>
  );
}

function Choice({
  name,
  label,
  all,
  value,
  options,
}: {
  name: keyof TradesSearchParams;
  label: string;
  all: string;
  value?: string;
  options: { value: string; label: string }[];
}) {
  return (
    <Field label={label}>
      {/* data-track: the options are the user's own names, so click analytics
          gets this fixed label instead of the text. See click-capture.ts. */}
      <select name={name} defaultValue={value ?? ""} data-track={`trades filter: ${name}`} className={CONTROL}>
        <option value="">{all}</option>
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
    </Field>
  );
}

const plain = (values: string[]) => values.map((v) => ({ value: v, label: v }));
const named = (items: { id: string; name: string }[]) => items.map((i) => ({ value: i.id, label: i.name }));

export function TradeFilters({
  params,
  status,
  folders,
  strategies,
  markets,
  emotions,
  fields,
}: {
  params: TradesSearchParams;
  status?: string;
  folders: { id: string; name: string }[];
  strategies: { id: string; name: string }[];
  markets: string[];
  emotions: string[];
  fields: { key: string; label: string }[];
}) {
  const chips = activeFilterChips(params, { folders, strategies, fields });
  const dropdownCount = chips.filter((c) => c.key !== "q").length;
  const sort = `${params.sort ?? "created_at"}:${params.dir ?? "desc"}`;

  return (
    <div className="flex flex-col gap-3">
      {/* Keyed by the filters: the controls are uncontrolled, so removing a
          chip must remount them or they would still hold the old value. */}
      <form
        key={JSON.stringify({ ...params, page: undefined })}
        action="/trades"
        method="get"
        className="flex items-center gap-2"
      >
        {status && <input type="hidden" name="status" value={status} />}
        {params.sort && <input type="hidden" name="sort" value={params.sort} />}
        {params.dir && <input type="hidden" name="dir" value={params.dir} />}
        {/* Set by links from Insights; there is no control for them here. */}
        {(["direction", "riskMin", "riskMax"] as const).map(
          (key) => params[key] && <input key={key} type="hidden" name={key} value={params[key]} />,
        )}
        <input
          id="trade-search"
          data-tour-id="trades-search"
          type="search"
          name="q"
          aria-label="Search ticker or company"
          placeholder="Search ticker or company"
          defaultValue={params.q ?? ""}
          className={`${CONTROL} py-2 sm:max-w-64`}
        />
        <Menu
          label={dropdownCount > 0 ? `Filters (${dropdownCount})` : "Filters"}
          closeOnPick={false}
          panelClassName="w-[min(26rem,calc(100vw-2rem))] p-4 sm:left-0 sm:right-auto"
        >
          <div className="grid grid-cols-2 gap-3">
            {folders.length > 0 && (
              <Choice name="folder" label="Folder" all="All folders" value={params.folder} options={named(folders)} />
            )}
            {strategies.length > 0 && (
              <Choice name="strategy" label="Strategy" all="All strategies" value={params.strategy} options={named(strategies)} />
            )}
            <Choice name="market" label="Market" all="All markets" value={params.market} options={plain(markets)} />
            <Choice name="emotion" label="Emotion" all="All emotions" value={params.emotion} options={plain(emotions)} />
            <Choice
              name="orderType"
              label="Order type"
              all="All order types"
              value={params.orderType}
              options={[
                ...Object.entries(ORDER_TYPE_LABELS).map(([value, label]) => ({ value, label })),
                { value: "unset", label: "Not set" },
              ]}
            />
            <div className="grid grid-cols-2 gap-2">
              <Field label="Min P/L">
                <input type="number" step="any" name="plMin" defaultValue={params.plMin ?? ""} className={CONTROL} />
              </Field>
              <Field label="Max P/L">
                <input type="number" step="any" name="plMax" defaultValue={params.plMax ?? ""} className={CONTROL} />
              </Field>
            </div>
            {fields.length > 0 && (
              <>
                <Choice
                  name="fieldKey"
                  label="Custom field"
                  all="None"
                  value={params.fieldKey}
                  options={fields.map((f) => ({ value: f.key, label: f.label }))}
                />
                <Field label="Field value">
                  <input type="text" name="fieldValue" defaultValue={params.fieldValue ?? ""} className={CONTROL} />
                </Field>
              </>
            )}
          </div>
          <button
            type="submit"
            className="mt-4 w-full rounded-lg bg-primary px-4 py-2 text-sm font-medium text-white hover:bg-primary-hover dark:text-zinc-950"
          >
            Apply filters
          </button>
          <nav aria-label="Sort" className="mt-4 border-t border-zinc-200 pt-3 dark:border-subtle">
            <p className="mb-1 text-xs text-zinc-500 dark:text-zinc-400">Sort by</p>
            <div className="grid grid-cols-2 gap-x-3">
              {SORT_OPTIONS.map((opt) => {
                const [sortBy, dir] = opt.value.split(":");
                const active = opt.value === sort;
                return (
                  <Link
                    key={opt.value}
                    href={tradesHref(params, { sort: sortBy, dir, page: "1" })}
                    aria-current={active ? "true" : undefined}
                    className={`relative rounded-md px-2 py-1.5 text-sm hover:bg-zinc-100 dark:hover:bg-zinc-800 ${
                      active ? "font-medium text-zinc-900 dark:text-zinc-50" : "text-zinc-600 dark:text-zinc-400"
                    }`}
                  >
                    {opt.label}
                    <PendingLinkHint />
                  </Link>
                );
              })}
            </div>
          </nav>
        </Menu>
      </form>

      {chips.length > 0 && (
        <ul aria-label="Active filters" className="flex flex-wrap items-center gap-2">
          {chips.map((chip) => (
            <li key={chip.key} className="min-w-0 max-w-full">
              <Link
                href={tradesHref(params, { ...Object.fromEntries(chip.clears.map((k) => [k, undefined])), page: "1" })}
                // The label can hold a folder or strategy name -- user content.
                data-track="remove trades filter"
                aria-label={`Remove filter ${chip.label}`}
                className="relative flex max-w-72 items-center gap-1.5 rounded-lg border border-zinc-300 px-2.5 py-1 text-sm text-zinc-700 hover:border-zinc-500 dark:border-zinc-700 dark:text-zinc-200 dark:hover:border-zinc-500"
              >
                <span className="truncate">{chip.label}</span>
                <X aria-hidden className="h-3.5 w-3.5 shrink-0 text-zinc-500" strokeWidth={2} />
                <PendingLinkHint />
              </Link>
            </li>
          ))}
          {chips.length > 1 && (
            <li>
              <Link
                href={tradesHref({}, { status })}
                className="relative px-1 text-sm font-medium text-primary hover:underline"
              >
                Clear all
                <PendingLinkHint />
              </Link>
            </li>
          )}
        </ul>
      )}
    </div>
  );
}
