"use client";

import { tabClass } from "@/components/ui/choice";
import { Pane } from "@/components/ui/Pane";
import { hasTicker } from "@/lib/trades/ticker-label";
import { formatR, formatSigned } from "@/lib/format/figure";
import { Num } from "@/components/ui/Num";
import { useRouter } from "next/navigation";
import { useEffect, useId, useRef, useState } from "react";
import { flushSync } from "react-dom";
import {
  Info,
  CalendarDays,
  FolderOpen,
  ImagePlus,
  Calculator,
  NotebookPen,
  Target,
  AlertTriangle,
  CheckCircle2,
  type LucideIcon,
} from "lucide-react";
import { FieldInput } from "@/components/field-input";
import { Panel } from "@/components/ui/Panel";
import { FormError } from "@/components/form-error";
import { failureMessage } from "@/lib/api/failure-message";
import { InfoTip } from "@/components/ui/InfoTip";
import { ImageUploader } from "@/components/trade-card/ImageUploader";
import { PriceChart } from "@/components/trade-card/PriceChart";
import type { FieldDefinition } from "@/lib/fields/types";
import type { Folder } from "@/lib/folders/types";
import type { Strategy } from "@/lib/strategies/types";
import { useAutosaveTrade, type SaveStatus } from "@/lib/trades/use-autosave-trade";
import { newIdempotencyKey } from "@/lib/http/idempotency-key";
import { conflictFieldLabel } from "@/lib/trades/conflicts";
import { fieldLabel } from "@/lib/trades/save-refusal";
import { useAutoExecuteTrade } from "@/lib/trades/use-auto-execute";
import { isWatchable } from "@/lib/trades/auto-execute";
import { getMissingFields, type MissingField } from "@/lib/trades/missing-fields";
import { localToday } from "@/lib/trades/local-today";
import { deriveBatchedMoneyFields } from "@/lib/trades/derive-inputs";
import { pendingReason } from "@/lib/trades/pending-reason";
import { resultByPrice, resultFromPL } from "@/lib/trades/result";
import {
  deriveLotMoney,
  feeView,
  findInstrument,
  lotInstrument,
  oldSizeProblem,
  positionValue,
  pricedInUsd,
  rememberContractSize,
  rememberedContractSize,
  retypeTicker,
  sizeFromScan,
  type SizeBeforeTicker,
} from "@/lib/trades/lots";
import { entryPriceLabels } from "@/lib/trades/order-labels";
import { nextNumberFieldState } from "@/lib/trades/number-field-input";
import {
  matchCommissionRule,
  computeCommission,
  computeBreakevenPrice,
  computeEntryCoverPrice,
  feeLines,
} from "@/lib/commissions/calculate";
import type { CommissionRule } from "@/lib/commissions/types";
import type { EditableCoreField, Trade } from "@/lib/trades/types";
import { formatMoney } from "@/lib/format/money";
import { formatWorkedOutPrice } from "@/lib/format/price";
import { fillQuestion } from "@/lib/trades/fill-check";
import { FillPricePrompt } from "./FillPricePrompt";
import { PartialSellsPanel } from "./partial-sells-panel";
import { readPartialExits } from "@/lib/trades/partial-exits";
import { PanelTitle } from "@/components/ui/PanelTitle";

const inputClass =
  "w-full border px-3 py-2 text-sm text-zinc-900 dark:text-zinc-100 outline-none field rounded-md";
const labelClass = "mb-1 block text-xs font-medium text-zinc-500";

type ExtraId = "details" | "dates" | "folders" | "strategies" | "images" | "results" | "notes";

interface TradeImageItem {
  id: string;
  signedUrl: string;
  storagePath: string;
}

export function TradeCard({
  trade: initialTrade,
  fieldDefinitions,
  hiddenCoreFields = [],
  folders = [],
  initialFolderIds = [],
  initialImages = [],
  strategies = [],
  initialStrategyIds = [],
  strategyFieldDefinitions = {},
  commissionRules = [],
  accountBalance = null,
}: {
  trade: Trade;
  fieldDefinitions: FieldDefinition[];
  hiddenCoreFields?: EditableCoreField[];
  folders?: Folder[];
  initialFolderIds?: string[];
  initialImages?: TradeImageItem[];
  strategies?: Strategy[];
  initialStrategyIds?: string[];
  strategyFieldDefinitions?: Record<string, FieldDefinition[]>;
  commissionRules?: CommissionRule[];
  /** Funds the Risk % derivation; null when no deposits are recorded yet. */
  accountBalance?: number | null;
}) {
  const router = useRouter();
  const {
    trade,
    status,
    conflict,
    refused,
    updateCoreField,
    updateCustomField,
    updateStrategyField,
    flushNow,
    applyServerTrade,
    resolveConflict,
    undoRefused,
    savedIfRefused,
  } = useAutosaveTrade(initialTrade);
  const [feeSaving, setFeeSaving] = useState(false);
  // The chart's latest price, to prefill a partial sell.
  const [livePrice, setLivePrice] = useState<number | null>(null);
  const [feeError, setFeeError] = useState<string | null>(null);

  // Which fee this trade pays: automatic, a chosen one, or none. Pending
  // edits are saved first, so the fee is worked out from what's on screen.
  async function chooseFee(fee: string) {
    setFeeError(null);
    setFeeSaving(true);
    try {
      await flushNow();
      const res = await fetch(`/api/trades/${trade.id}/fee`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ fee }),
      });
      const body = (await res.json().catch(() => null)) as (Trade & { error?: string }) | null;
      if (!res.ok || !body) throw new Error(body?.error ?? "Couldn't change the fee. Try again.");
      applyServerTrade(body);
    } catch (err) {
      setFeeError(err instanceof Error ? err.message : "Couldn't change the fee. Try again.");
    } finally {
      setFeeSaving(false);
    }
  }
  const feeChoice = trade.commission_rule_id ?? (trade.commission_manual && trade.commission === 0 ? "none" : "auto");
  const [folderIds, setFolderIds] = useState(new Set(initialFolderIds));
  const [strategyIds, setStrategyIds] = useState(new Set(initialStrategyIds));
  const [imageCount, setImageCount] = useState(initialImages.length);
  const [activeExtra, setActiveExtra] = useState<ExtraId | null>(null);
  const [missingOpen, setMissingOpen] = useState(false);
  // Delete and duplicate used to report failure through window.alert(), which
  // is modal, unstyled, unannounced as part of this form, and on some mobile
  // browsers suppressible entirely -- in which case the action simply looked
  // like it did nothing. Rendered inline instead, beside the buttons that
  // failed, in the same treatment every other error in the app uses.
  const [actionError, setActionError] = useState<string | null>(null);
  const duplicating = useRef(false);
  // Namespaces the custom- and strategy-field ids below; the field keys are
  // user-defined, so two definitions could otherwise collide with anything
  // else on the page that happens to share a key.
  const fieldId = useId();
  const hidden = new Set(hiddenCoreFields);
  const isHidden = (field: EditableCoreField) => hidden.has(field);
  const isInvestment = trade.mode === "investment";

  // Only worth polling the live price when there's something for it to
  // trigger. isWatchable is the same function the server cron uses to
  // decide which trades to even fetch a price for -- calling it here
  // directly (rather than re-deriving an equivalent condition) means the
  // UI's "Watching..." indicator can't drift from what actually decides
  // whether to fire, the way it previously did (this used to omit
  // isWatchable's `direction` requirement for an open position, so a
  // trade with a stop but no direction showed the indicator and polled
  // Yahoo every 60s for something that could never actually auto-execute).
  const watchForAutoExecution = isWatchable(trade);

  const missingFields = getMissingFields(trade, isInvestment, hiddenCoreFields);

  // The "to fill" list is a way in, not a report: choosing an item scrolls to
  // its box and puts the cursor there. The dates live behind a chip, so that
  // panel is opened first (flushSync so the box exists, and is visible, by the
  // time it is looked up).
  const jumpToField = (key: EditableCoreField) => {
    flushSync(() => {
      setMissingOpen(false);
      if (key === "entry_date" || key === "exit_date") setActiveExtra("dates");
    });
    const box = document.querySelector<HTMLElement>(`[data-trade-field="${key}"]`);
    box?.scrollIntoView({ block: "center", behavior: "smooth" });
    box?.querySelector<HTMLElement>("input, select")?.focus({ preventScroll: true });
  };
  const isPending = trade.status === "pending";
  const priceLabels = entryPriceLabels(trade.order_type, isPending);

  // Entry-information fields that feed each other: typing a share count
  // fills in the dollar amount, a stop fills in the risk amount, and so on.
  // Without this every one of them was a box you had to work out yourself,
  // and a blank risk amount is why trades ended up with no R multiple.
  // Hidden fields are still derived -- hiding a field only takes it off the
  // form, and the values behind it still drive P/L and the analytics page.
  //
  // Takes a batch rather than one field so OCR's "apply detected fields"
  // (below) can run the same derivation a normal one-field-at-a-time edit
  // gets -- it previously bypassed this entirely via plain updateCoreField
  // calls, so a screenshot showing Entry/Stop/Shares but no explicit Risk
  // Amount saved with Risk Amount blank and no R Multiple, despite every
  // input needed to compute it having just been detected. Runs derivation
  // once per trigger field in the batch, each seeing the previous ones'
  // results -- the same as if they'd been typed in one at a time -- and
  // never lets a derived value overwrite a field that was *also* explicitly
  // provided in this same batch (e.g. OCR detecting a dollar amount
  // directly shouldn't have entry price x shares silently overwrite it).
  // Forex, gold and silver are sized in lots (src/lib/trades/lots.ts). The
  // columns come with migration 0084; until then this stays off.
  const instrument = !isInvestment && "lots" in trade ? lotInstrument(trade.ticker) : null;
  const contractSize = trade.contract_size ?? instrument?.contractSize ?? null;
  const applyLotEdits = (edits: Partial<Record<EditableCoreField, unknown>>) => {
    const before = {
      ticker: trade.ticker,
      contract_size: trade.contract_size,
      entry_price: savedIfRefused("entry_price", trade.entry_price),
      shares: savedIfRefused("shares", trade.shares),
      lots: savedIfRefused("lots", trade.lots),
      dollar_amount: savedIfRefused("dollar_amount", trade.dollar_amount),
      stop_loss: savedIfRefused("stop_loss", trade.stop_loss),
      risk_amount: savedIfRefused("risk_amount", trade.risk_amount),
      risk_percent: trade.risk_percent,
    };
    const all = { ...edits, ...deriveLotMoney(before, edits, accountBalance) };
    for (const [key, value] of Object.entries(all)) updateCoreField(key as EditableCoreField, value);
  };
  const updateLots = (lots: number | null) =>
    applyLotEdits({
      lots,
      // The size this user's broker uses for this symbol, if they ever set one.
      ...(trade.contract_size == null && lots != null
        ? { contract_size: rememberedContractSize(trade.ticker) ?? instrument?.contractSize }
        : {}),
    });
  // Changing what is traded changes what a lot is. Kept across keystrokes, so a
  // half-typed ticker doesn't cost the size (retypeTicker).
  const sizeBeforeTicker = useRef<SizeBeforeTicker | null>(null);
  const updateTicker = (ticker: string) => {
    if (!("lots" in trade) || isInvestment) return updateCoreField("ticker", ticker);
    const { edits, memory } = retypeTicker(trade, ticker, sizeBeforeTicker.current);
    sizeBeforeTicker.current = memory;
    if (edits) applyLotEdits({ ticker, ...edits });
    else updateCoreField("ticker", ticker);
  };
  // A pair saved without lots: what's wrong with its size, and the fix.
  const oldSize = "lots" in trade && !isInvestment ? oldSizeProblem(trade) : null;

  const applyMoneyFieldEdits = (edits: [EditableCoreField, unknown][]) => {
    if (instrument && trade.lots != null) return applyLotEdits(Object.fromEntries(edits));
    for (const [key, value] of edits) updateCoreField(key, value);
    // Worked out from saved values where the one on screen was refused by
    // the server: moving a stop must not save a risk amount for a share
    // count that never saved (use-autosave-trade.ts, savedIfRefused).
    const derived = deriveBatchedMoneyFields(
      edits,
      {
        entry_price: savedIfRefused("entry_price", trade.entry_price),
        shares: savedIfRefused("shares", trade.shares),
        dollar_amount: savedIfRefused("dollar_amount", trade.dollar_amount),
        stop_loss: savedIfRefused("stop_loss", trade.stop_loss),
        risk_amount: savedIfRefused("risk_amount", trade.risk_amount),
      },
      accountBalance,
    );
    for (const [field, derivedValue] of Object.entries(derived)) {
      updateCoreField(field as EditableCoreField, derivedValue);
    }
  };

  const updateMoneyField = (key: EditableCoreField, value: unknown) => {
    applyMoneyFieldEdits([[key, value]]);
  };

  // The fill of a stop-limit moves entry_price (to the limit leg), and that
  // must re-derive dollar amount and risk exactly as typing the price would;
  // every other change a fill makes is a plain field write.
  const applyAutoExecutionChange = (key: EditableCoreField, value: unknown) => {
    if (key === "entry_price") updateMoneyField(key, value);
    else updateCoreField(key, value);
  };
  const { handlePriceUpdate, autoExecutionMessage } = useAutoExecuteTrade(
    trade,
    isInvestment,
    applyAutoExecutionChange,
    flushNow,
    applyServerTrade,
  );

  // Computed client-side (rather than read off the saved row) so the chart's
  // break-even line and the fee readout track what's being typed, instead of
  // lagging a 600ms autosave round trip behind it. The server recomputes and
  // persists the authoritative value on save -- this is purely the live
  // preview of the same calculation.
  // "No fee" chosen on this trade means no fee anywhere: not in the total and
  // not in a fee-based break-even line on the chart either.
  const commissionRule = isInvestment || feeChoice === "none" ? null : matchCommissionRule(commissionRules, trade);
  const commissionPreview = computeCommission(commissionRule, trade);
  const breakevenPrice = isInvestment ? null : computeBreakevenPrice(commissionRule, trade);
  // The price that covers only the fee already paid to get in ($82.50 for one
  // share bought at $80 with a $2.50 fee) -- shown beside the full break-even
  // ($85.00, which also covers the exit fee still to come).
  const entryCoverPrice = isInvestment ? null : computeEntryCoverPrice(commissionRule, trade);
  // Per-line fees for a multi-line rule (commission, SEC fee, TAF...), so the
  // total isn't a black box.
  const feeTrade = feeView(trade);
  const feeBreakdown =
    commissionRule?.components && commissionRule.components.length > 1
      ? [
          ...feeLines(commissionRule, "entry", feeTrade.entry_price, feeTrade.shares, trade.direction, trade.order_type),
          ...(trade.status === "closed"
            ? feeLines(commissionRule, "exit", feeTrade.exit_price, feeTrade.shares, trade.direction, trade.order_type)
            : []),
        ]
          .reduce<{ label: string; fee: number }[]>((acc, l) => {
            const hit = acc.find((a) => a.label === l.label);
            if (hit) hit.fee += l.fee;
            else acc.push({ ...l });
            return acc;
          }, [])
          // Sub-cent lines (the CAT fee) would print as "$0.00" -- a false zero.
          .filter((l) => l.fee >= 0.005)
      : [];

  const pendingInputs = {
    entry_price: trade.entry_price,
    exit_price: trade.exit_price,
    shares: trade.shares,
    stop_loss: trade.stop_loss,
    take_profit: trade.take_profit,
    risk_amount: trade.risk_amount,
    status: trade.status,
    hasCommissionRule: commissionRule != null,
    inLots: instrument != null,
    noDollarRate: trade.lots != null && instrument != null && instrument.base !== "USD" && !pricedInUsd(trade.ticker),
  };

  async function handleDelete() {
    if (!confirm(`Delete trade ${hasTicker(trade.ticker) ? trade.ticker : "with no ticker yet"}? This cannot be undone.`)) return;
    setActionError(null);
    try {
      const res = await fetch(`/api/trades/${trade.id}`, { method: "DELETE" });
      if (!res.ok) {
        setActionError(await failureMessage(res, "Couldn't delete this trade. Nothing was changed."));
        return;
      }
      router.push("/trades");
    } catch {
      // Neither handler had a catch, so an offline click rejected into an
      // unhandled promise and the page sat there looking like the click had
      // not registered.
      setActionError("Couldn't delete this trade. Check your connection and try again.");
    }
  }

  async function handleDuplicate() {
    // A double click made two copies: there was no in-flight state at all.
    if (duplicating.current) return;
    duplicating.current = true;
    setActionError(null);
    try {
      const res = await fetch(`/api/trades/${trade.id}/duplicate`, {
        method: "POST",
        headers: { "Idempotency-Key": newIdempotencyKey() },
      });
      if (!res.ok) {
        setActionError(await failureMessage(res, "Couldn't duplicate this trade. Please try again."));
        duplicating.current = false;
        return;
      }
      const duplicate = (await res.json()) as Trade;
      router.push(`/trades/${duplicate.id}`);
    } catch {
      duplicating.current = false;
      setActionError("Couldn't duplicate this trade. Check your connection and try again.");
    }
  }

  // Mode switches which set of field_definitions the server fetches
  // (trade vs. investment), so it bypasses the autosave debounce and
  // refreshes the page immediately to pick up the new field set.
  // Mode change is special: updateCoreField updates local state instantly
  // (so the layout switches right away) but normally autosaves on a
  // debounce. Mode needs the save to land before refresh() re-fetches
  // field_definitions for the new entity_type, so it's flushed immediately.
  async function handleModeChange(mode: "trade" | "investment") {
    updateCoreField("mode", mode);
    await flushNow();
    router.refresh();
  }

  async function toggleFolder(folderId: string) {
    const previous = folderIds;
    const next = new Set(folderIds);
    if (next.has(folderId)) next.delete(folderId);
    else next.add(folderId);
    setFolderIds(next);

    const res = await fetch(`/api/trades/${trade.id}/folders`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ folderIds: Array.from(next) }),
    });
    if (!res.ok) setFolderIds(previous);
  }

  async function toggleStrategy(strategyId: string) {
    const previous = strategyIds;
    const next = new Set(strategyIds);
    if (next.has(strategyId)) next.delete(strategyId);
    else next.add(strategyId);
    setStrategyIds(next);

    const res = await fetch(`/api/trades/${trade.id}/strategies`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ strategyIds: Array.from(next) }),
    });
    if (!res.ok) setStrategyIds(previous);
  }

  const showDates = !isHidden("entry_date") || !isHidden("exit_date");
  const extras: { id: ExtraId; label: string; icon: LucideIcon; count?: number; show: boolean }[] = [
    { id: "details", label: "Details", icon: Info, show: true },
    { id: "dates", label: "Dates", icon: CalendarDays, show: showDates },
    { id: "folders", label: "Folders", icon: FolderOpen, count: folderIds.size, show: folders.length > 0 },
    { id: "strategies", label: "Strategies", icon: Target, count: strategyIds.size, show: strategies.length > 0 },
    { id: "images", label: "Images", icon: ImagePlus, count: imageCount, show: true },
    { id: "results", label: "Auto-calc", icon: Calculator, show: !isInvestment },
    {
      id: "notes",
      label: isInvestment ? "Investment details" : "Notes & fields",
      icon: NotebookPen,
      show: fieldDefinitions.length > 0,
    },
  ];

  const isCrypto = findInstrument(trade.ticker)?.kind === "crypto";
  // A trade from before lots shows the lots its units come to.
  const shownLots =
    trade.lots ??
    (instrument && contractSize && trade.shares != null
      ? Math.round((trade.shares / contractSize) * 1e8) / 1e8
      : null);

  const pl = trade.dollar_pl;
  // A closed trade with a P/L has its result decided by it, here and on the
  // server (settleClosedResult), so there is nothing to choose.
  const calculatedResult =
    trade.status !== "closed" ? null : pl != null ? resultFromPL(pl) : resultByPrice(trade);

  // A resting order filled: ask at what price (src/lib/trades/fill-check.ts).
  // A new price goes through the normal edit path (P/L and R recomputed);
  // the answer is recorded on its own route so it is asked only once.
  const fill = fillQuestion(trade);
  async function answerFill(price: number | null) {
    if (price != null) applyMoneyFieldEdits([["entry_price", price]]);
    await flushNow();
    const res = await fetch(`/api/trades/${trade.id}/fill-confirmed`, { method: "POST" });
    if (!res.ok) throw new Error("fill-confirmed failed");
    applyServerTrade((await res.json()) as Trade);
  }

  return (
    // Leaving a field saves what was typed in it now, not when the autosave
    // timer runs out. With nothing waiting to be saved, flushNow does nothing.
    <div className="panes flex flex-col" onBlur={() => void flushNow()}>
      {fill && <FillPricePrompt key={`${trade.id}-${fill.assumed}`} question={fill} onAnswer={answerFill} />}
      {autoExecutionMessage && (
        <div className="panel flex items-center gap-2 text-sm text-zinc-900 dark:text-zinc-100">
          <CheckCircle2 className="h-4 w-4 shrink-0" strokeWidth={2} />
          {autoExecutionMessage}
        </div>
      )}
      {conflict && (
        // A save refused because the same field changed elsewhere (another
        // tab, the background order check). Never a silent overwrite.
        <div
          role="alert"
          className="panel flex flex-col gap-2 border-l-2 border-amber-500 pl-3 text-sm text-zinc-900 dark:text-zinc-100 sm:flex-row sm:items-center sm:justify-between"
        >
          <p>
            This trade was changed somewhere else while you were editing
            {conflict.fields.length > 0 ? <> ({conflict.fields.map(conflictFieldLabel).join(", ")})</> : null}. Your
            change isn&apos;t saved yet.
          </p>
          <div className="flex shrink-0 gap-2">
            <button
              type="button"
              onClick={() => resolveConflict("theirs")}
              className="rounded-lg border border-amber-600/40 px-3 py-1.5 text-xs font-medium hover:bg-amber-500/10"
            >
              Use the saved version
            </button>
            <button
              type="button"
              onClick={() => resolveConflict("mine")}
              className="rounded-lg bg-primary px-3 py-1.5 text-xs font-medium text-white hover:brightness-110 dark:text-zinc-950"
            >
              Keep my change
            </button>
          </div>
        </div>
      )}
      {refused && (
        // A save the server refused, with its reason. It used to show as a
        // small "Save failed" and nothing else, while the refused value sat
        // on screen and blocked every later edit (save-refusal.ts).
        <div
          role="alert"
          className="panel flex flex-col gap-2 border-l-2 border-loss pl-3 text-sm text-zinc-900 dark:text-zinc-100 sm:flex-row sm:items-center sm:justify-between"
        >
          <p>
            <span className="font-medium">
              {refused.fields.map(fieldLabel).join(", ")} {refused.fields.length === 1 ? "isn't" : "aren't"} saved.
            </span>{" "}
            {refused.message} Change {refused.fields.length === 1 ? "it" : "them"}, or put the saved{" "}
            {refused.fields.length === 1 ? "value" : "values"} back.
          </p>
          <button
            type="button"
            onClick={undoRefused}
            className="shrink-0 rounded-lg border border-loss/40 px-3 py-1.5 text-xs font-medium hover:bg-loss/10"
          >
            Put the saved {refused.fields.length === 1 ? "value" : "values"} back
          </button>
        </div>
      )}
      <div className="flex min-h-12 flex-wrap items-center justify-between gap-3 px-4 py-2 sm:px-5">
        <SaveStatusBadge status={status} />
        <div className="flex flex-wrap items-center gap-2">
          <MissingFieldsIndicator
            missing={missingFields}
            open={missingOpen}
            onToggle={() => setMissingOpen((o) => !o)}
            onClose={() => setMissingOpen(false)}
            onPick={jumpToField}
          />
          <a
            href={`/api/trades/${trade.id}/export?format=json`}
            className="rounded-lg border border-zinc-300 dark:border-zinc-700 px-3.5 py-1.5 text-sm text-zinc-700 dark:text-zinc-200 hover:border-zinc-500"
          >
            Export
          </a>
          <button
            onClick={handleDuplicate}
            className="rounded-lg border border-zinc-300 dark:border-zinc-700 px-3.5 py-1.5 text-sm text-zinc-700 dark:text-zinc-200 hover:border-zinc-500"
          >
            Duplicate
          </button>
          <button
            onClick={handleDelete}
            className="rounded-lg border border-loss/40 px-3.5 py-1.5 text-sm text-loss hover:border-loss"
          >
            Delete
          </button>
        </div>
      </div>

      <FormError className="panel">{actionError}</FormError>

      {/* Hero: the fields you touch on every trade, plus live P/L. */}
      <Panel>
        <div
          data-tour-id="trade-detail-hero"
          className="flex flex-wrap items-start justify-between gap-x-8 gap-y-4"
        >
          {/* Two columns even on a phone: one field per row made the form four
              screens long. The P/L block moves above the fields there (below),
              instead of taking the right 40% of every row. */}
          <div className="grid min-w-0 flex-1 grid-cols-2 gap-3 lg:grid-cols-3 2xl:grid-cols-6">
            <Field label="Ticker" fieldKey="ticker">
              <input
                type="text"
                className={`${inputClass} text-base font-semibold uppercase`}
                value={trade.ticker}
                placeholder="AAPL"
                onChange={(e) => updateTicker(e.target.value)}
              />
            </Field>
            {!isInvestment && !isHidden("direction") && (
              <Field label="Direction" fieldKey="direction">
                <select
                  className={inputClass}
                  value={trade.direction ?? ""}
                  onChange={(e) => updateCoreField("direction", e.target.value || null)}
                >
                  <option value="">—</option>
                  <option value="long">Long</option>
                  <option value="short">Short</option>
                </select>
              </Field>
            )}
            <Field label="Status">
              <select
                className={inputClass}
                value={trade.status}
                onChange={(e) => {
                  const next = e.target.value as Trade["status"];
                  updateCoreField("status", next);
                  // Filling a resting order by hand: today, only when blank.
                  // Unlike the automatic fill (which always stamps the fill
                  // moment), a person flipping status is often BACKFILLING an
                  // old trade whose date they typed on purpose -- overwriting
                  // it put the entry after the exit. A wrong date is fixed
                  // from the chart ("Set as entry candle").
                  if (trade.status === "pending" && (next === "open" || next === "closed") && !trade.entry_date) {
                    updateCoreField("entry_date", localToday());
                  }
                  // Closing by hand, same rule: today, only when blank.
                  // Without an exit date a closed trade is counted as closed
                  // but left out of win rate and Analytics, which read as
                  // "Closed trades 1" next to "No closed trades yet". The
                  // Dates panel opens so the stamped date is seen, not
                  // assumed: a backfilled trade closed on another day.
                  if (next === "closed" && trade.status !== "closed" && !trade.exit_date) {
                    updateCoreField("exit_date", localToday());
                    if (!isHidden("exit_date")) setActiveExtra("dates");
                  }
                }}
              >
                <option value="pending">Pending Order</option>
                <option value="open">Open</option>
                <option value="closed">Closed</option>
                {/* A resting day order that never filled. Not "closed": it
                    never opened, so it has no entry, no exit and no P&L, and
                    every statistic in the app counts closed trades only. */}
                <option value="expired">Expired</option>
              </select>
            </Field>
            {!isInvestment && !isHidden("order_type") && (
              <Field label="Order type">
                <select
                  className={inputClass}
                  value={trade.order_type ?? ""}
                  onChange={(e) => updateCoreField("order_type", e.target.value || null)}
                >
                  <option value="">—</option>
                  <option value="market">Market</option>
                  <option value="limit">Limit</option>
                  <option value="stop">Stop</option>
                  <option value="stop_limit">Stop-limit</option>
                  <option value="trailing_stop">Trailing stop</option>
                  <option value="other">Other…</option>
                </select>
              </Field>
            )}
            {!isInvestment && trade.order_type === "other" && !isHidden("order_type_other") && (
              <Field label="Order type name">
                <input
                  type="text"
                  className={inputClass}
                  value={trade.order_type_other ?? ""}
                  placeholder="Whatever your broker calls it"
                  onChange={(e) => updateCoreField("order_type_other", e.target.value || null)}
                />
              </Field>
            )}
            {!isInvestment && !isHidden("time_in_force") && (
              <Field label="Time in force">
                <select
                  className={inputClass}
                  value={trade.time_in_force ?? "gtc"}
                  onChange={(e) => updateCoreField("time_in_force", e.target.value)}
                >
                  <option value="gtc">Good til cancelled</option>
                  <option value="day">Day</option>
                </select>
              </Field>
            )}
            {!isInvestment && (
              <Field
                label="Result"
                tooltip={
                  isPending
                    ? "A resting order has no result yet. This unlocks when the order fills."
                    : calculatedResult
                      ? pl != null
                        ? "Worked out from this trade's P/L, after fees."
                        : "Worked out from the entry and exit price. This pair has no dollar in it, so there is no P/L in dollars."
                      : trade.status === "closed"
                        ? "Pick it yourself for now. Once the trade has its prices and size, it's worked out from the P/L."
                        : undefined
                }
              >
                {isPending ? (
                  // The row keeps the enum's neutral "open" underneath; what
                  // the user sees follows the status, because "Open" on an
                  // order that has not filled reads as a live position.
                  <select className={inputClass} value="pending" disabled aria-label="Result: pending order">
                    <option value="pending">Pending order</option>
                  </select>
                ) : calculatedResult ? (
                  <p className="px-0.5 py-2 text-sm text-zinc-900 dark:text-zinc-100" data-testid="calculated-result">
                    {RESULT_LABELS[calculatedResult]}
                  </p>
                ) : (
                  <select
                    className={inputClass}
                    value={trade.result}
                    onChange={(e) => updateCoreField("result", e.target.value)}
                  >
                    {/* A closed trade can't be "open"; still listed for an
                        old row that says so, or the box would misreport it. */}
                    {(trade.status !== "closed" || trade.result === "open") && <option value="open">Open</option>}
                    <option value="win">Win</option>
                    <option value="loss">Loss</option>
                    <option value="break_even">Break Even</option>
                  </select>
                )}
              </Field>
            )}
            {/* Undefined until 0085 is applied: nowhere to save the answer. */}
            {!isInvestment && trade.status === "closed" && trade.rules_followed !== undefined && (
              <Field
                label="Followed your rules?"
                tooltip="Your own answer. If you have saved rules the app can check, their result counts instead."
              >
                <select
                  className={inputClass}
                  value={trade.rules_followed === null ? "" : trade.rules_followed ? "yes" : "no"}
                  onChange={(e) => updateCoreField("rules_followed", e.target.value === "" ? null : e.target.value === "yes")}
                >
                  <option value="">Not answered</option>
                  <option value="yes">Yes</option>
                  <option value="no">No</option>
                </select>
              </Field>
            )}
          </div>
          {!isInvestment && (
            <div className="shrink-0 text-right max-sm:order-first max-sm:w-full max-sm:text-left">
              <p className="text-xs font-medium text-zinc-500">
                Dollar P/L
              </p>
              <p className="mt-1 text-2xl font-semibold tracking-tight text-zinc-900 dark:text-zinc-50">
                <Num signed>{formatMoney(pl, { sign: "always" })}</Num>
              </p>
              <p className="mt-0.5 text-xs text-zinc-500">
                <Num signed>{formatR(trade.r_multiple)}</Num>
                {trade.percent_return !== null && (
                  <>
                    {" · "}
                    <Num signed>{formatSigned(trade.percent_return, { suffix: "%" })}</Num>
                  </>
                )}
              </p>
            </div>
          )}
        </div>

        {/* Everything secondary lives behind these chips. */}
        <div className="mt-6 flex gap-x-5 overflow-x-auto overflow-y-hidden border-b border-zinc-200 dark:border-subtle">
          {extras
            .filter((e) => e.show)
            .map((extra) => {
              const active = activeExtra === extra.id;
              return (
                <button
                  key={extra.id}
                  onClick={() => setActiveExtra(active ? null : extra.id)}
                  className={`-mb-px flex shrink-0 items-center gap-1.5 ${tabClass(active)}`}
                  aria-expanded={active}
                >
                  {extra.label}
                  {extra.count !== undefined && extra.count > 0 && (
                    <span
                      className="tnum font-mono text-xs text-zinc-500"
                    >
                      {extra.count}
                    </span>
                  )}
                </button>
              );
            })}
        </div>
      </Panel>

      {/* Expandable extra panels — kept mounted so uploader/input state
          survives collapsing; only visibility toggles. */}
      <Panel
       
       
        className={activeExtra === null ? "hidden" : ""}
      >
        <div className={activeExtra === "details" ? "grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4" : "hidden"}>
          <Field label="Mode">
            <select
              className={inputClass}
              value={trade.mode}
              onChange={(e) => handleModeChange(e.target.value as "trade" | "investment")}
            >
              <option value="trade">Trade</option>
              <option value="investment">Investment</option>
            </select>
          </Field>
          {!isHidden("company_name") && (
            <Field label="Company Name">
              <input
                type="text"
                className={inputClass}
                value={trade.company_name ?? ""}
                onChange={(e) => updateCoreField("company_name", e.target.value)}
              />
            </Field>
          )}
          {!isHidden("asset_type") && (
            <Field label="Asset Type">
              <input
                type="text"
                className={inputClass}
                value={trade.asset_type ?? ""}
                onChange={(e) => updateCoreField("asset_type", e.target.value)}
              />
            </Field>
          )}
          {!isHidden("market") && (
            <Field label="Market">
              <input
                type="text"
                className={inputClass}
                value={trade.market ?? ""}
                onChange={(e) => updateCoreField("market", e.target.value)}
              />
            </Field>
          )}
        </div>

        <div className={activeExtra === "dates" ? "grid grid-cols-2 gap-3 sm:gap-4" : "hidden"}>
          {!isHidden("entry_date") &&
            (isPending && !trade.entry_date ? (
              // Not asked for yet: the order has not entered. The fill stamps
              // it (auto-execution, or the status change above). A date the
              // user already set stays editable.
              <Field label="Entry Date">
                <p className={`${inputClass} text-zinc-500`}>Set when the order fills</p>
              </Field>
            ) : (
              <Field label="Entry Date" fieldKey="entry_date">
                <input
                  type="date"
                  className={inputClass}
                  value={trade.entry_date?.slice(0, 10) ?? ""}
                  onChange={(e) => updateCoreField("entry_date", e.target.value || null)}
                />
              </Field>
            ))}
          {!isHidden("exit_date") && (
            <Field label="Exit Date" fieldKey="exit_date">
              <input
                type="date"
                className={inputClass}
                value={trade.exit_date?.slice(0, 10) ?? ""}
                onChange={(e) => updateCoreField("exit_date", e.target.value || null)}
              />
            </Field>
          )}
        </div>

        {folders.length > 0 && (
          // data-track-private: every <label> below is an interactive element
          // whose visible text is a user-authored folder name, which click
          // capture would otherwise store verbatim in analytics.
          <div
            data-track-private
            className={activeExtra === "folders" ? "grid gap-2 sm:grid-cols-2" : "hidden"}
          >
            {folders.map((folder) => (
              <label key={folder.id} className="flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={folderIds.has(folder.id)}
                  onChange={() => toggleFolder(folder.id)}
                  className="h-4 w-4 accent-[--color-primary]"
                />
                <span className="text-zinc-900 dark:text-zinc-100">{folder.name}</span>
              </label>
            ))}
          </div>
        )}

        {strategies.length > 0 && (
          // data-track-private: covers both the strategy checkboxes (visible
          // text = a user-authored strategy name) and the per-strategy custom
          // field <label>s below (visible text = a user-defined field label,
          // which people name after setups, moods or specific trades).
          <div
            data-track-private
            className={activeExtra === "strategies" ? "flex flex-col gap-5" : "hidden"}
          >
            <div className="grid gap-2 sm:grid-cols-2">
              {strategies.map((strategy) => (
                <label key={strategy.id} className="flex items-center gap-2 text-sm">
                  <input
                    type="checkbox"
                    checked={strategyIds.has(strategy.id)}
                    onChange={() => toggleStrategy(strategy.id)}
                    className="h-4 w-4 accent-[--color-primary]"
                  />
                  <span className="text-zinc-900 dark:text-zinc-100">{strategy.name}</span>
                </label>
              ))}
            </div>

            {strategies
              .filter((s) => strategyIds.has(s.id) && (strategyFieldDefinitions[s.id]?.length ?? 0) > 0)
              .map((strategy) => (
                <div key={strategy.id} className="flex flex-col gap-3 border-t border-zinc-100 pt-4 dark:border-subtle">
                  <PanelTitle as="h3">
                    {strategy.name} fields
                  </PanelTitle>
                  {strategyFieldDefinitions[strategy.id].map((field) => (
                    <div key={field.id}>
                      <label className={labelClass} htmlFor={`${fieldId}-s-${strategy.id}-${field.key}`}>
                        {field.label}
                      </label>
                      <FieldInput
                        id={`${fieldId}-s-${strategy.id}-${field.key}`}
                        field={field}
                        value={trade.strategy_field_values[strategy.id]?.[field.key] as never}
                        onChange={(value) => updateStrategyField(strategy.id, field.key, value)}
                      />
                    </div>
                  ))}
                </div>
              ))}
          </div>
        )}

        <div className={activeExtra === "images" ? "" : "hidden"}>
          <ImageUploader
            tradeId={trade.id}
            initialImages={initialImages}
            onCountChange={setImageCount}
            onApplyFields={(fields) => {
              const edits = Object.entries(fields).filter(([, value]) => value != null) as [
                EditableCoreField,
                unknown,
              ][];
              // A quantity read off a forex or gold screenshot is lots.
              const ticker = typeof fields.ticker === "string" ? fields.ticker : trade.ticker;
              const size = typeof fields.shares === "number" ? sizeFromScan(ticker, fields.shares) : null;
              if (size && "lots" in trade && !isInvestment) {
                const { shares: _shares, dollar_amount: _amount, ...rest } = Object.fromEntries(edits);
                applyLotEdits({ ...rest, ...size });
                return;
              }
              applyMoneyFieldEdits(edits);
            }}
          />
        </div>

        {!isInvestment && (
          <div className={activeExtra === "results" ? "" : "hidden"}>
            {/* Says out loud that nothing here is typed in. Commission and
                break-even in particular appear on their own the moment a
                commission rule matches, which reads as the app inventing
                numbers if you don't know a rule did it. */}
            <p className="mb-4 text-xs text-zinc-500">
              Worked out from the trade. Nothing here is edited directly.
              {commissionRule && !trade.commission_manual && (
                <>
                  {" "}
                  Commission and break-even come from your{" "}
                  <span className="text-zinc-700 dark:text-zinc-300">{commissionRule.name}</span>{" "}
                  rule.
                </>
              )}
            </p>
            <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
            <ReadOnlyField
              label="Dollar P/L"
              tooltip="Net of commission. This is what actually landed in your account."
              value={trade.dollar_pl}
              pending={pendingReason("dollar_pl", pendingInputs)}
            />
            <ReadOnlyField
              label="Percent Return"
              value={trade.percent_return}
              suffix="%"
              pending={pendingReason("percent_return", pendingInputs)}
            />
            <ReadOnlyField
              label="R Multiple"
              tooltip="Your profit or loss measured against how much you risked. 2.0 means you made twice what you risked; -1.0 means you lost your full risk amount."
              value={trade.r_multiple}
              pending={pendingReason("r_multiple", pendingInputs)}
            />
            <ReadOnlyField
              label="Risk/Reward Ratio"
              tooltip="How much you aimed to gain compared to how much you risked, based on your stop loss and take profit. 3.0 means you were targeting 3x your risk. Based on your price levels only, before commission."
              value={trade.risk_reward_ratio}
              pending={pendingReason("risk_reward_ratio", pendingInputs)}
            />
            <ReadOnlyField
              label="Commission"
              tooltip={
                trade.commission_manual
                  ? "Entered by hand on this trade, so your commission rules won't overwrite it. Clear the Commission field to go back to automatic."
                  : commissionRule
                    ? `Applied automatically from your "${commissionRule.name}" rule. Charged on entry once the trade is open, and again on exit once it's closed.`
                    : "No commission rule matches this trade. Set one up on the Commissions page, or type a value into the Commission field."
              }
              value={trade.commission}
              pending={pendingReason("commission", pendingInputs)}
            />
            <ReadOnlyField
              label={trade.direction === "short" ? "Covers Entry Fee At" : "Covers Buy Fee At"}
              tooltip="The price that pays back only the fee you paid to get in. Past it the trade is no longer underwater for what it has cost so far -- but the exit fee is still to come, so the full break-even is the next figure."
              value={entryCoverPrice}
              text={formatWorkedOutPrice(entryCoverPrice, trade.ticker)}
              pending={pendingReason("breakeven_price", pendingInputs)}
            />
            <ReadOnlyField
              label="Breakeven Price"
              tooltip={`The price this trade has to reach before it's actually profitable, once the full round trip of commission is paid${commissionPreview.exitFee === 0 && commissionRule ? " (including the exit fee not yet charged)" : ""}. Shown as a dashed line on the chart.`}
              value={breakevenPrice}
              text={formatWorkedOutPrice(breakevenPrice, trade.ticker)}
              pending={pendingReason("breakeven_price", pendingInputs)}
            />
            </div>
          </div>
        )}

        {fieldDefinitions.length > 0 && (
          // data-track-private: these <label>s are interactive by the capture
          // rules and their text is a user-defined custom-field name.
          <div
            data-track-private
            className={activeExtra === "notes" ? "grid gap-4" : "hidden"}
          >
            {fieldDefinitions.map((field) => (
              <div key={field.id}>
                <label className={labelClass} htmlFor={`${fieldId}-c-${field.key}`}>
                  {field.label}
                </label>
                <FieldInput
                  id={`${fieldId}-c-${field.key}`}
                  field={field}
                  value={trade.custom_fields[field.key] as never}
                  onChange={(value) => updateCustomField(field.key, value)}
                />
              </div>
            ))}
          </div>
        )}
      </Panel>

      <PriceChart
        ticker={trade.ticker}
        assetType={trade.asset_type}
        entryPrice={isInvestment ? null : trade.entry_price}
        stopLoss={isInvestment ? null : trade.stop_loss}
        takeProfit={isInvestment ? null : trade.take_profit}
        exitPrice={isInvestment ? null : trade.exit_price}
        // An investment has no holding-period trade to zoom to.
        entryDate={isInvestment ? null : trade.entry_date}
        exitDate={isInvestment ? null : trade.exit_date}
        direction={trade.direction}
        breakevenPrice={breakevenPrice}
        watchForAutoExecution={watchForAutoExecution}
        onPriceUpdate={(snapshot) => {
          setLivePrice(snapshot.currentPrice);
          handlePriceUpdate(snapshot);
        }}
        partialExits={isInvestment ? undefined : readPartialExits(trade.partial_exits)}
        // The chart put the trade on the wrong candle: picking the right one
        // corrects the date itself, so holding time and stats follow (Alon's
        // choice). Saved like any edit, so it's in the trade's history.
        onPickCandle={
          isInvestment || trade.status === "pending"
            ? undefined
            : (which, date) => updateCoreField(which === "entry" ? "entry_date" : "exit_date", date)
        }
      />

      {!isInvestment && (
        <PartialSellsPanel
          trade={trade}
          commissionRule={commissionRule}
          livePrice={livePrice}
          flushNow={flushNow}
          onSaved={applyServerTrade}
          onCloseRest={async (price, date) => {
            // Selling what's left is the normal close.
            updateCoreField("exit_price", price);
            updateCoreField("exit_date", date);
            updateCoreField("status", "closed");
            await flushNow();
          }}
        />
      )}

      {!isInvestment && (
        <Pane title="Entry information">
          <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-3 xl:grid-cols-5">
            {!isHidden("entry_price") && (
              <NumberField
                fieldKey="entry_price"
                label={priceLabels.entry}
                tooltip={priceLabels.entryTip}
                value={trade.entry_price}
                onChange={(v) => updateMoneyField("entry_price", v)}
              />
            )}
            {/* The stop-limit's second leg, next to the trigger it belongs
                with. It used to sit alone up in the header beside the
                dropdowns, with the trigger labelled "Entry Price" three
                cards lower -- which read as the order having only a limit. */}
            {trade.order_type === "stop_limit" && !isHidden("limit_price") && (
              <NumberField
                fieldKey="limit_price"
                label="Limit Price"
                tooltip={
                  isPending
                    ? "Once the stop price is touched, the order rests as a limit here. This is the price it will fill at."
                    : "The limit leg the order rested at after its stop triggered."
                }
                value={trade.limit_price}
                onChange={(v) => updateCoreField("limit_price", v)}
              />
            )}
            {!isHidden("exit_price") && (
              <NumberField
                fieldKey="exit_price"
                label="Exit Price"
                value={trade.exit_price}
                onChange={(v) => updateCoreField("exit_price", v)}
              />
            )}
            {!isHidden("stop_loss") && (
              <NumberField
                fieldKey="stop_loss"
                label="Stop Loss"
                value={trade.stop_loss}
                onChange={(v) => updateMoneyField("stop_loss", v)}
              />
            )}
            {!isHidden("take_profit") && (
              <NumberField
                label="Take Profit"
                value={trade.take_profit}
                onChange={(v) => updateCoreField("take_profit", v)}
              />
            )}
            {instrument && !isHidden("shares") && (
              <>
                <div data-testid="lots-field">
                  <NumberField
                    fieldKey="shares"
                    label="Lots"
                    tooltip={`One lot is ${(contractSize ?? 0).toLocaleString("en-US")} ${instrument.unit === "oz" ? "ounces" : `${instrument.base}`}. P/L, risk and position value follow from it.`}
                    value={shownLots}
                    onChange={updateLots}
                  />
                  {trade.shares != null && (
                    <p className="mt-1 text-xs text-zinc-500" data-testid="lots-units">
                      = {trade.shares.toLocaleString("en-US", { maximumFractionDigits: 8 })}{" "}
                      {instrument.unit === "oz" ? "oz" : instrument.base}
                    </p>
                  )}
                </div>
                <NumberField
                  label="Units per lot"
                  tooltip="Most brokers use the size filled in here. Change it if yours differs, and it's remembered for this symbol."
                  value={contractSize}
                  onChange={(v) => {
                    if (v == null || v <= 0) return;
                    rememberContractSize(trade.ticker, v);
                    applyLotEdits({ lots: shownLots, contract_size: v });
                  }}
                />
              </>
            )}
            {!instrument && !isHidden("shares") && (
              <NumberField
                fieldKey="shares"
                label={isCrypto ? "Coins (lots)" : "Number of Shares"}
                tooltip={isCrypto ? "How many coins. At most brokers one lot is one coin, so lots go here as they are." : undefined}
                value={trade.shares}
                onChange={(v) => updateMoneyField("shares", v)}
              />
            )}
            {!isHidden("position_size") && (
              <NumberField
                fieldKey="position_size"
                label={instrument ? "Margin" : "Position Size"}
                tooltip={
                  instrument
                    ? "The cash your broker holds for this trade, in dollars. Optional: it's only used for your available cash."
                    : undefined
                }
                value={trade.position_size}
                onChange={(v) => updateCoreField("position_size", v)}
              />
            )}
            {instrument && !isHidden("dollar_amount") && (
              <ReadOnlyField
                label="Position value"
                tooltip="What the whole position is worth in dollars at the entry price. Not the cash it ties up."
                value={positionValue(trade.ticker, trade.entry_price, trade.shares)}
                pending={pricedInUsd(trade.ticker) || instrument.base === "USD" ? "Add the entry price and lots" : "Not available for this pair yet"}
              />
            )}
            {!instrument && !isHidden("dollar_amount") && (
              <NumberField
                fieldKey="dollar_amount"
                label="Dollar Amount"
                value={trade.dollar_amount}
                onChange={(v) => updateMoneyField("dollar_amount", v)}
              />
            )}
            {!isHidden("risk_amount") && (
              <NumberField
                label="Risk Amount"
                tooltip="The dollar amount you stood to lose if the trade hit your stop loss."
                value={trade.risk_amount}
                onChange={(v) => updateMoneyField("risk_amount", v)}
              />
            )}
            {!isHidden("risk_percent") && (
              <NumberField
                label="Risk %"
                tooltip="The risk amount as a percentage of your total account."
                value={trade.risk_percent}
                onChange={(v) => updateCoreField("risk_percent", v)}
              />
            )}
            {!isHidden("commission") && (
              <NumberField
                label="Commission"
                tooltip={
                  trade.commission_manual
                    ? "Set by hand. Your commission rules won't change it. Clear this field to go back to calculating it automatically."
                    : commissionRule
                      ? `Filled in automatically from your "${commissionRule.name}" rule. Type over it to set this trade's fee by hand.`
                      : "Broker fees for this trade, subtracted from its P/L. Set up rules on the Commissions page to fill this in automatically."
                }
                value={trade.commission}
                onChange={(v) => updateCoreField("commission", v)}
              />
            )}
          </div>
          {oldSize && (
            <div
              data-testid="old-size"
              className="mt-4 flex flex-col items-start gap-2 border-l-2 border-amber-500 pl-3 text-sm text-zinc-700 dark:text-zinc-300"
            >
              {oldSize.kind === "tiny" && (
                <p>
                  This trade&apos;s size is saved as {trade.shares} {instrument?.unit === "oz" ? "oz" : instrument?.base}, not
                  lots. Did you mean {oldSize.lots} lots?
                </p>
              )}
              {oldSize.kind === "currency" && (
                <p>This trade&apos;s P/L is in {oldSize.quote} but counted as dollars. Converting keeps the size the same.</p>
              )}
              {oldSize.kind === "no-rate" && (
                <p>This trade&apos;s P/L is in {oldSize.quote}, not dollars. The app can&apos;t convert this pair yet.</p>
              )}
              {oldSize.kind !== "no-rate" && (
                <button
                  type="button"
                  onClick={() => applyLotEdits({ lots: oldSize.lots, contract_size: oldSize.contract_size })}
                  className="rounded-lg border border-zinc-300 px-3 py-1.5 text-xs font-medium text-zinc-700 hover:border-zinc-500 dark:border-zinc-700 dark:text-zinc-200"
                >
                  {oldSize.kind === "tiny" ? `Use ${oldSize.lots} lots` : "Convert to dollars"}
                </button>
              )}
            </div>
          )}
          {commissionRules.length > 0 && !isHidden("commission") && (
            // Pick the fee: for someone with two brokers or accounts, or a
            // trade the automatic match gets wrong.
            <div className="mt-4 flex flex-col gap-1.5">
              <label className="flex flex-wrap items-center gap-2 text-sm text-zinc-700 dark:text-zinc-300">
                Fee for this trade
                <select
                  value={feeChoice}
                  disabled={feeSaving}
                  onChange={(e) => void chooseFee(e.target.value)}
                  className="rounded-lg border border-zinc-300 bg-zinc-50 px-2.5 py-1.5 text-sm text-zinc-900 outline-none focus:border-primary disabled:opacity-50 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100"
                >
                  <option value="auto">Automatic{commissionRule && !trade.commission_rule_id ? ` (${commissionRule.name})` : ""}</option>
                  {/* A specific fee needs the column from migration 0056; until
                      it's applied the trade row simply hasn't got it. */}
                  {"commission_rule_id" in trade && commissionRules.map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.name}
                      {r.enabled ? "" : " (off)"}
                    </option>
                  ))}
                  <option value="none">No fee</option>
                </select>
                {feeSaving && <span className="text-xs text-zinc-500">Saving…</span>}
              </label>
              {feeError && <p className="text-xs text-loss">{feeError}</p>}
            </div>
          )}
          {commissionRule && !trade.commission_manual && (
            <p className="mt-3 text-xs text-zinc-500">
              Commission is applied automatically from your{" "}
              <span className="text-zinc-700 dark:text-zinc-300">{commissionRule.name}</span> rule.
              P/L above is net of it.
              {feeBreakdown.length > 0 && (
                <span className="mt-1 block">
                  {feeBreakdown.map((l) => `${l.label} ${formatMoney(l.fee)}`).join(" · ")}
                </span>
              )}
            </p>
          )}
        </Pane>
      )}
    </div>
  );
}

function Field({
  label,
  children,
  tooltip,
  fieldKey,
}: {
  label: string;
  children: React.ReactNode;
  tooltip?: string;
  /** Which core field this is, so the "to fill" list can jump to it. */
  fieldKey?: EditableCoreField;
}) {
  return (
    <div data-trade-field={fieldKey}>
      <label className={`${labelClass} flex items-center gap-1.5`}>
        {label}
        {tooltip && <InfoTip text={tooltip} />}
      </label>
      {children}
    </div>
  );
}

function NumberField({
  label,
  value,
  onChange,
  tooltip,
  fieldKey,
}: {
  label: string;
  value: number | null;
  onChange: (value: number | null) => void;
  tooltip?: string;
  fieldKey?: EditableCoreField;
}) {
  // `== null`, not `=== null`: a column the database doesn't have yet (a
  // migration applied by hand, so there's always a window) comes back
  // `undefined`.
  const [text, setText] = useState(value == null ? "" : String(value));
  const [lastSeenValue, setLastSeenValue] = useState(value);

  // Adjust state during render (React's documented alternative to an effect
  // for "reset local state when a prop changes") rather than in a
  // useEffect, so the sync happens before the stale text ever paints. Only
  // resets when `value` changed for a reason other than this field's own
  // typing (autosave restore, another field's derived update) -- not when
  // it's just catching up to what was already committed, or an in-progress
  // edit like "5." would get overwritten mid-keystroke.
  if (value !== lastSeenValue) {
    const parsedText = text === "" ? null : Number(text);
    if (value !== parsedText) {
      setText(value == null ? "" : String(value));
    }
    setLastSeenValue(value);
  }

  return (
    <Field label={label} tooltip={tooltip} fieldKey={fieldKey}>
      <input
        type="text"
        inputMode="decimal"
        className={inputClass}
        value={text}
        onChange={(e) => {
          const result = nextNumberFieldState(e.target.value);
          if (!result) return; // reject the keystroke -- e.g. a second "."
          setText(result.text);
          if (result.commit) onChange(result.value);
        }}
      />
    </Field>
  );
}

const RESULT_LABELS: Record<Trade["result"], string> = {
  open: "Open",
  win: "Win",
  loss: "Loss",
  break_even: "Break Even",
};

function ReadOnlyField({
  label,
  value,
  text,
  suffix = "",
  tooltip,
  pending,
}: {
  label: string;
  value: number | null;
  /** How the value reads, when two decimals don't suit it: a price. */
  text?: string;
  suffix?: string;
  tooltip?: string;
  /** Why there's no value yet, shown in place of a bare dash. */
  pending?: string;
}) {
  return (
    <Field label={label} tooltip={tooltip}>
      {/* Worked out by the app, not typed in. It used to borrow inputClass,
          so it was pixel-identical to the editable fields either side of it
          -- people clicked it, nothing happened, and the panel read as
          broken. No border or fill, so it presents as a figure rather than
          as a box waiting for input. */}
      <div className="px-0.5 py-2 text-sm text-zinc-900 dark:text-zinc-100">
        {/* `== null`, not `=== null`: a column the database doesn't have yet
            reads back `undefined`, and the strict check let that through to
            `undefined.toFixed(2)` -- a TypeError that took down the whole
            trade page, since this panel is always mounted (just hidden). */}
        {value == null ? (
          <span className="font-sans text-xs text-zinc-400 dark:text-zinc-500">
            {pending ?? "—"}
          </span>
        ) : (
          <Num>{text ?? `${value.toFixed(2)}${suffix}`}</Num>
        )}
      </div>
    </Field>
  );
}

function SaveStatusBadge({ status }: { status: SaveStatus }) {
  const text = {
    idle: "Autosave on",
    saving: "Saving...",
    saved: "Saved",
    error: "Save failed",
    conflict: "Not saved: changed elsewhere",
    refused: "Not saved: see above",
  }[status];

  const color = {
    idle: "text-zinc-500",
    saving: "text-amber-500",
    saved: "text-profit",
    error: "text-loss",
    conflict: "text-amber-600 dark:text-amber-400",
    refused: "text-loss",
  }[status];

  return (
    // Polite, not assertive: this badge changes on every debounced autosave
    // while the user is still typing, and an assertive live region would
    // interrupt them to say "Saving..." several times a minute. Polite still
    // announces "Save failed" -- just at the next natural pause.
    <span role="status" className={`flex items-center gap-1.5 text-xs ${color}`}>
      <span className="relative flex h-1.5 w-1.5">
        {status === "saving" && (
          <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-amber-500 opacity-75" />
        )}
        <span className="relative inline-flex h-1.5 w-1.5 rounded-full bg-current" />
      </span>
      {text}
    </span>
  );
}

// Top-right "needs attention" checklist -- always visible (rather than
// disappearing at zero) so it's a reliable landmark to check, not something
// that only shows up once and might be missed.
function MissingFieldsIndicator({
  missing,
  open,
  onToggle,
  onClose,
  onPick,
}: {
  missing: MissingField[];
  open: boolean;
  onToggle: () => void;
  onClose: () => void;
  onPick: (key: EditableCoreField) => void;
}) {
  const complete = missing.length === 0;
  const root = useRef<HTMLDivElement>(null);
  const toggle = useRef<HTMLButtonElement>(null);

  // Open means dismissable: Escape closes it (and hands focus back to the
  // button), and so does a click or tap anywhere outside it.
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      onClose();
      toggle.current?.focus();
    };
    const onPointer = (e: PointerEvent) => {
      if (root.current && !root.current.contains(e.target as Node)) onClose();
    };
    document.addEventListener("keydown", onKey);
    document.addEventListener("pointerdown", onPointer);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("pointerdown", onPointer);
    };
  }, [open, onClose]);

  return (
    <div className="relative" ref={root}>
      <button
        ref={toggle}
        aria-expanded={open}
        onClick={onToggle}
        className={`flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-sm transition-colors ${
          complete
            ? open
              ? "border-profit/50 bg-profit/10 text-profit"
              : "border-zinc-200 text-zinc-500 hover:border-zinc-400 hover:text-zinc-700 dark:border-subtle dark:hover:border-zinc-500 dark:hover:text-zinc-300"
            : open
              ? "border-amber-500/50 bg-amber-500/10 text-amber-600 dark:text-amber-400"
              : "border-amber-500/30 text-amber-600 hover:border-amber-500/50 dark:text-amber-400"
        }`}
      >
        {complete ? (
          <CheckCircle2 className="h-3.5 w-3.5" strokeWidth={2} />
        ) : (
          <AlertTriangle className="h-3.5 w-3.5" strokeWidth={2} />
        )}
        {missing.length} to fill
      </button>
      {open && (
        <div className="absolute right-0 top-full z-20 mt-2 w-56 rounded-xl border border-zinc-200 bg-white p-3 shadow-lg dark:border-subtle dark:bg-card">
          <PanelTitle as="p" className="mb-2">
            Still needs
          </PanelTitle>
          {complete ? (
            <p className="text-sm text-zinc-500">Nothing. This trade is fully filled in.</p>
          ) : (
            <ul className="flex flex-col gap-1.5">
              {missing.map((field) => (
                <li key={field.key}>
                  <button
                    type="button"
                    onClick={() => onPick(field.key)}
                    className="flex w-full items-center gap-2 rounded-md px-1 py-0.5 text-left text-sm text-zinc-700 hover:bg-amber-500/10 dark:text-zinc-300"
                  >
                    <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-amber-500" />
                    {field.label}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
