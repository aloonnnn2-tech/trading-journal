"use client";

import { useRouter } from "next/navigation";
import { useEffect, useId, useRef, useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { BodyPortal } from "@/components/ui/BodyPortal";
import { Plus } from "lucide-react";
import { MENU_ITEM } from "@/components/ui/Menu";
import { MAIN_BUTTON } from "@/components/ui/choice";
import { FormError } from "@/components/form-error";
import { failureMessage } from "@/lib/api/failure-message";
import { useDialog } from "@/lib/a11y/use-dialog";
import {
  OPEN_QUICK_TRADE_EVENT,
  QUICK_TRADE_HASH,
  signalQuickTradeClosed,
  signalQuickTradeOpened,
  signalTradeCreated,
} from "@/lib/tour/signals";
import { deriveBatchedMoneyFields } from "@/lib/trades/derive-inputs";
import { deriveLotMoney, findInstrument, lotInstrument, positionValue, rememberedContractSize } from "@/lib/trades/lots";
import type { EditableCoreField } from "@/lib/trades/types";
import { newIdempotencyKey } from "@/lib/http/idempotency-key";
import { localToday } from "@/lib/trades/local-today";

const inputClass =
  "w-full border px-3 py-2 text-sm text-zinc-900 dark:text-zinc-100 outline-none field rounded-md";
const labelClass = "mb-1 block text-xs font-medium text-zinc-500";

/** `label` for the empty-journal banner (4D); the header keeps the default. */
export function AddTradeButton({ label = "Add trade", asMenuItem = false }: { label?: string; asMenuItem?: boolean } = {}) {
  const router = useRouter();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // A ref, not `loading`: a fast double click fires both handlers before
  // React re-renders with the button disabled, and made two trades.
  const busy = useRef(false);

  // Without the res.ok check, a failed create still parsed a body, read
  // `undefined` off it and navigated to /trades/undefined -- and because
  // `loading` was only ever set true, the button stayed stuck on
  // "Creating..." with no way to retry. Same guard the keyboard-shortcut
  // and screenshot paths already use.
  async function handleClick() {
    if (busy.current) return;
    busy.current = true;
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/trades", { method: "POST", headers: { "Idempotency-Key": newIdempotencyKey() } });
      if (!res.ok) {
        // Reads the route's own message rather than discarding it, so a
        // rate-limited create says so instead of blaming the connection.
        setError(await failureMessage(res, "Couldn't create the trade. Please try again."));
        setLoading(false);
        busy.current = false;
        return;
      }
      const trade = (await res.json()) as { id: string };
      router.push(`/trades/${trade.id}`);
    } catch {
      setLoading(false);
      busy.current = false;
      // Was window.alert(): modal, unstyled, and dismissed before a screen
      // reader user could reach it.
      setError("Couldn't create the trade. Check your connection and try again.");
    }
  }

  return (
    <div className="flex flex-col items-start gap-1.5">
      <button
        onClick={handleClick}
        disabled={loading}
        // Keeps a menu open while it works, so "Creating..." and any error show.
        data-keep-open
        className={
          asMenuItem
            ? MENU_ITEM
            : "rounded-lg border border-zinc-300 dark:border-zinc-700 px-4 py-2 text-sm font-medium text-zinc-700 dark:text-zinc-200 hover:border-zinc-500 disabled:opacity-50"
        }
      >
        {loading ? "Creating..." : label}
      </button>
      <FormError size="xs">{error}</FormError>
    </div>
  );
}

export function QuickTradeButton({
  accountBalance = null,
  asMenuItem = false,
}: {
  accountBalance?: number | null;
  asMenuItem?: boolean;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [ticker, setTicker] = useState("");
  const [direction, setDirection] = useState<"long" | "short">("long");
  const [status, setStatus] = useState<"pending" | "open" | "closed">("open");
  const [entryPrice, setEntryPrice] = useState("");
  const [stopLoss, setStopLoss] = useState("");
  const [takeProfit, setTakeProfit] = useState("");
  const [shares, setShares] = useState("");
  const [dollarAmount, setDollarAmount] = useState("");
  // Dates and the exit. A trade that is already over could not be logged
  // here: Status offered "Closed" with nowhere to put the exit, so it saved
  // with no P/L, read "Break Even", and Analytics said "No closed trades yet"
  // about a trade logged a minute earlier. Both dates start at today (set when
  // the dialog opens) and are shown, so a backfilled trade can be corrected.
  const [entryDate, setEntryDate] = useState("");
  const [exitPrice, setExitPrice] = useState("");
  const [exitDate, setExitDate] = useState("");
  const createBusy = useRef(false);
  const [error, setError] = useState<string | null>(null);

  // Escape, the Tab focus trap, background scroll lock and focus restore all
  // come from the shared hook now. Previously only Escape was handled here,
  // so tabbing walked focus out of the dialog and into the page behind it --
  // which is covered by a backdrop and impossible to see.
  const tickerRef = useRef<HTMLInputElement>(null);
  // Closing without creating anything. The guided tour is told, so it goes
  // back a step at once instead of guessing from timing (src/lib/tour/signals.ts).
  function closeWithoutCreating() {
    setOpen(false);
    signalQuickTradeClosed();
  }

  const dialogRef = useDialog({
    open,
    onClose: closeWithoutCreating,
    // Same submitting-guard the backdrop click already used: a request in
    // flight can't be abandoned out from under itself.
    closeOnEscape: !submitting,
    initialFocusRef: tickerRef,
  });

  // Ties each <label> to its control. These were bare <label> elements with no
  // htmlFor and no wrapped input, which renders them decorative: every field
  // in this dialog reached a screen reader as an unlabelled edit box.
  const fieldId = useId();

  function reset() {
    setError(null);
    setTicker("");
    setDirection("long");
    setStatus("open");
    setEntryPrice("");
    setStopLoss("");
    setTakeProfit("");
    setShares("");
    setDollarAmount("");
    setEntryDate("");
    setExitPrice("");
    setExitDate("");
  }

  // Forex, gold and silver: the size box takes lots (src/lib/trades/lots.ts),
  // and the dollar amount follows from it instead of driving it.
  const instrument = lotInstrument(ticker);
  const isCrypto = findInstrument(ticker)?.kind === "crypto";
  const contractSize = instrument && open ? (rememberedContractSize(ticker) ?? instrument.contractSize) : 1;
  const lotUnits =
    instrument && Number(shares) > 0 ? Math.round(Number(shares) * contractSize * 1e8) / 1e8 : null;
  const lotValue = instrument && Number(entryPrice) > 0 ? positionValue(ticker, Number(entryPrice), lotUnits) : null;

  // Shares, dollar amount, and entry price are linked (amount = shares × price).
  // Editing any one of them recalculates whichever of the other two is derivable.
  function handleEntryPriceChange(value: string) {
    setEntryPrice(value);
    const price = Number(value);
    if (instrument || value === "" || Number.isNaN(price) || price === 0) return;
    if (shares !== "" && !Number.isNaN(Number(shares))) {
      setDollarAmount((Number(shares) * price).toFixed(2));
    } else if (dollarAmount !== "" && !Number.isNaN(Number(dollarAmount))) {
      setShares((Number(dollarAmount) / price).toFixed(4));
    }
  }

  function handleSharesChange(value: string) {
    setShares(value);
    const sharesNum = Number(value);
    const price = Number(entryPrice);
    if (instrument || value === "" || Number.isNaN(sharesNum) || entryPrice === "" || Number.isNaN(price)) return;
    setDollarAmount((sharesNum * price).toFixed(2));
  }

  function handleDollarAmountChange(value: string) {
    setDollarAmount(value);
    const amount = Number(value);
    const price = Number(entryPrice);
    if (value === "" || Number.isNaN(amount) || entryPrice === "" || Number.isNaN(price) || price === 0) return;
    setShares((amount / price).toFixed(4));
  }

  async function handleCreate(skipDetails: boolean) {
    // A ref, not `submitting`: a fast double click on Create fires both
    // handlers before the re-render that disables the button.
    if (createBusy.current) return;
    const closing = !skipDetails && status === "closed";
    // A closed trade is counted by its exit: without the price there is no
    // P/L, and without the date it has no day to land on. Asked for here
    // rather than saved half-finished and left out of every stat.
    if (closing && (exitPrice === "" || exitDate === "")) {
      setError("A closed trade needs its exit price and exit date. Still holding it? Set Status to Open.");
      return;
    }
    if (closing && entryDate !== "" && exitDate < entryDate) {
      setError("The exit date is before the entry date.");
      return;
    }
    createBusy.current = true;
    setSubmitting(true);
    setError(null);
    try {
      let core: Record<string, unknown> | null = null;
      if (!skipDetails && (ticker || entryPrice || stopLoss || takeProfit || shares || dollarAmount || closing)) {
        const entryPriceNum = entryPrice === "" ? null : Number(entryPrice);
        const stopLossNum = stopLoss === "" ? null : Number(stopLoss);
        const sharesNum = shares === "" ? null : Number(shares);
        const dollarAmountNum = dollarAmount === "" ? null : Number(dollarAmount);

        core = {
          ticker,
          direction,
          status,
          entry_price: entryPriceNum,
          stop_loss: stopLossNum,
          take_profit: takeProfit === "" ? null : Number(takeProfit),
          ...(instrument
            ? { lots: sharesNum, contract_size: contractSize }
            : { shares: sharesNum, dollar_amount: dollarAmountNum }),
          // A pending order has not entered yet; its entry date is the fill.
          ...(status !== "pending" && entryDate !== "" ? { entry_date: entryDate } : {}),
          ...(closing ? { exit_price: Number(exitPrice), exit_date: exitDate } : {}),
        };

        // This dialog has no Risk Amount field of its own -- it can only
        // ever come from deriving it, the same as the trade page does for
        // every other entry path. Without this, a trade created here with
        // Entry/Stop/Shares all filled in saved with Risk Amount blank and
        // no R Multiple, despite every input needed to compute it having
        // just been typed.
        if (instrument) {
          const blank = {
            ticker, entry_price: null, stop_loss: null, shares: null, dollar_amount: null, risk_amount: null, risk_percent: null,
          };
          Object.assign(core, deriveLotMoney(blank, core, accountBalance));
        }
        const edits: [EditableCoreField, unknown][] = (
          [
            ["entry_price", entryPriceNum],
            ["stop_loss", stopLossNum],
            ["shares", sharesNum],
            ["dollar_amount", dollarAmountNum],
          ] as [EditableCoreField, unknown][]
        ).filter(([, value]) => value != null);
        const derived = deriveBatchedMoneyFields(
          edits,
          { entry_price: null, shares: null, dollar_amount: null, stop_loss: null, risk_amount: null },
          accountBalance,
        );
        if (!instrument) Object.assign(core, derived);
      }

      // One request, details included: it used to be a create and then a
      // PATCH, and a failed PATCH left a blank trade behind. The server now
      // saves both or neither (src/app/api/trades/route.ts).
      const res = await fetch("/api/trades", {
        method: "POST",
        headers: { "Content-Type": "application/json", "Idempotency-Key": newIdempotencyKey() },
        body: core ? JSON.stringify({ core }) : undefined,
      });
      if (!res.ok) {
        setSubmitting(false);
        createBusy.current = false;
        setError(await failureMessage(res, "Couldn't create the trade. Please try again."));
        return;
      }
      const trade = (await res.json()) as { id: string };

      setSubmitting(false);
      createBusy.current = false;
      // Before closing: the tour must know the form went away because a trade
      // was made, not because it was cancelled.
      signalTradeCreated(`/trades/${trade.id}`);
      setOpen(false);
      reset();
      router.push(`/trades/${trade.id}`);
    } catch {
      setSubmitting(false);
      createBusy.current = false;
      setError("Couldn't create the trade. Check your connection and try again.");
    }
  }

  function openForm() {
    signalQuickTradeOpened();
    // Set on open, not on mount: a tab left open overnight would
    // otherwise offer yesterday as "today".
    const today = localToday();
    setEntryDate(today);
    setExitDate(today);
    setOpen(true);
  }

  // Opened from first-run onboarding ("Type it in instead"): by an event when
  // this button is on the page, or by #quick-trade when the user was sent here
  // for it. A page can hold two of these (the page's own and the phone tab
  // bar's), so only a button that is actually showing answers, and only the
  // first. A hidden one's form would open inside a hidden parent.
  const buttonRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    // openForm's work, with only stable setters, so the listener never goes stale.
    const openNow = () => {
      signalQuickTradeOpened();
      const today = localToday();
      setEntryDate(today);
      setExitDate(today);
      setOpen(true);
    };
    // In a menu, the menu's own button is what shows; the form is portalled out.
    const showing = () => {
      const el = buttonRef.current?.closest("[data-menu]") ?? buttonRef.current;
      return (el?.getClientRects().length ?? 0) > 0;
    };
    const onRequest = (e: Event) => {
      const detail = (e as CustomEvent<{ handled: boolean }>).detail;
      if (!detail || detail.handled || !showing()) return;
      detail.handled = true;
      openNow();
    };
    window.addEventListener(OPEN_QUICK_TRADE_EVENT, onRequest);
    if (window.location.hash === QUICK_TRADE_HASH && showing()) {
      history.replaceState(null, "", window.location.pathname + window.location.search);
      const timer = window.setTimeout(() => openNow(), 0);
      return () => {
        window.clearTimeout(timer);
        window.removeEventListener(OPEN_QUICK_TRADE_EVENT, onRequest);
      };
    }
    return () => window.removeEventListener(OPEN_QUICK_TRADE_EVENT, onRequest);
  }, []);

  return (
    <>
      <button
        ref={buttonRef}
        data-tour-id="dashboard-quick-trade"
        onClick={openForm}
        className={
          asMenuItem
            ? MENU_ITEM
            : `flex items-center justify-center gap-1.5 whitespace-nowrap rounded-lg py-2 pl-3 pr-4 text-sm transition-colors ${MAIN_BUTTON}`
        }
      >
        {!asMenuItem && <Plus aria-hidden className="h-4 w-4" />}
        Quick trade
      </button>

      <BodyPortal>
      <AnimatePresence>
        {open && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1, pointerEvents: "auto" }}
            // Click-through the moment it starts closing: the fading backdrop
            // stayed on top for its exit animation and swallowed the next
            // click -- "my click didn't register" (e2e/navigation-feedback).
            exit={{ opacity: 0, pointerEvents: "none" }}
            className="dialog-backdrop fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4"
            onClick={() => !submitting && closeWithoutCreating()}
          >
            <motion.div
              initial={{ opacity: 0, y: 12, scale: 0.98 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 12, scale: 0.98 }}
              transition={{ duration: 0.15 }}
              className="dialog-panel w-full max-w-sm rounded-xl border border-zinc-200 dark:border-subtle bg-white dark:bg-card p-6"
              onClick={(e) => e.stopPropagation()}
              ref={dialogRef}
              role="dialog"
              aria-modal="true"
              aria-labelledby={`${fieldId}-title`}
              tabIndex={-1}
            >
              <h2
                id={`${fieldId}-title`}
                className="mb-4 text-lg font-semibold text-zinc-900 dark:text-zinc-50"
              >
                Quick Trade
              </h2>

              <div className="flex flex-col gap-3">
                <div>
                  <label className={labelClass} htmlFor={`${fieldId}-ticker`}>Ticker</label>
                  <input
                    id={`${fieldId}-ticker`}
                    ref={tickerRef}
                    type="text"
                    data-tour-id="quick-ticker"
                    placeholder="e.g. AAPL"
                    className={inputClass}
                    value={ticker}
                    onChange={(e) => setTicker(e.target.value.toUpperCase())}
                  />
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className={labelClass} htmlFor={`${fieldId}-direction`}>Direction</label>
                    <select
                      id={`${fieldId}-direction`}
                      data-tour-id="quick-direction"
                      className={inputClass}
                      value={direction}
                      onChange={(e) => setDirection(e.target.value as "long" | "short")}
                    >
                      <option value="long">Long</option>
                      <option value="short">Short</option>
                    </select>
                  </div>
                  <div>
                    <label className={labelClass} htmlFor={`${fieldId}-status`}>Status</label>
                    <select
                      id={`${fieldId}-status`}
                      data-tour-id="quick-status"
                      className={inputClass}
                      value={status}
                      onChange={(e) => setStatus(e.target.value as "pending" | "open" | "closed")}
                    >
                      <option value="pending">Pending</option>
                      <option value="open">Open</option>
                      <option value="closed">Closed</option>
                    </select>
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className={labelClass} htmlFor={`${fieldId}-entry`}>Entry Price</label>
                    <input
                      id={`${fieldId}-entry`}
                      type="number"
                      step="any"
                      data-tour-id="quick-entry"
                      placeholder="0.00"
                      className={inputClass}
                      value={entryPrice}
                      onChange={(e) => handleEntryPriceChange(e.target.value)}
                    />
                  </div>
                  <div>
                    <label className={labelClass} htmlFor={`${fieldId}-shares`}>
                      {instrument ? "Lots" : isCrypto ? "Coins (lots)" : "Number of Shares"}
                    </label>
                    <input
                      id={`${fieldId}-shares`}
                      type="number"
                      step="any"
                      data-tour-id="quick-shares"
                      placeholder="0"
                      className={inputClass}
                      value={shares}
                      onChange={(e) => handleSharesChange(e.target.value)}
                    />
                  </div>
                </div>
                {instrument ? (
                  <p className="text-xs text-zinc-500" data-testid="quick-lot-units">
                    {lotUnits != null
                      ? `= ${lotUnits.toLocaleString("en-US", { maximumFractionDigits: 8 })} ${instrument.unit === "oz" ? "oz" : instrument.base}${lotValue != null ? `, worth $${lotValue.toLocaleString("en-US")}` : ""}`
                      : `1 lot = ${contractSize.toLocaleString("en-US")} ${instrument.unit === "oz" ? "oz" : instrument.base}`}
                  </p>
                ) : (
                <div>
                  <label className={labelClass} htmlFor={`${fieldId}-amount`}>Dollar Amount</label>
                  <input
                    id={`${fieldId}-amount`}
                    type="number"
                    step="any"
                    placeholder="0.00"
                    className={inputClass}
                    value={dollarAmount}
                    onChange={(e) => handleDollarAmountChange(e.target.value)}
                  />
                </div>
                )}
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className={labelClass} htmlFor={`${fieldId}-stop`}>Stop Loss</label>
                    <input
                      id={`${fieldId}-stop`}
                      type="number"
                      step="any"
                      data-tour-id="quick-stop"
                      placeholder="0.00"
                      className={inputClass}
                      value={stopLoss}
                      onChange={(e) => setStopLoss(e.target.value)}
                    />
                  </div>
                  <div>
                    <label className={labelClass} htmlFor={`${fieldId}-target`}>Take Profit</label>
                    <input
                      id={`${fieldId}-target`}
                      type="number"
                      step="any"
                      placeholder="0.00"
                      className={inputClass}
                      value={takeProfit}
                      onChange={(e) => setTakeProfit(e.target.value)}
                    />
                  </div>
                </div>
                {status === "closed" && (
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className={labelClass} htmlFor={`${fieldId}-exit`}>Exit Price</label>
                      <input
                        id={`${fieldId}-exit`}
                        type="number"
                        step="any"
                        data-tour-id="quick-exit"
                        placeholder="0.00"
                        className={inputClass}
                        value={exitPrice}
                        onChange={(e) => setExitPrice(e.target.value)}
                      />
                    </div>
                    <div>
                      <label className={labelClass} htmlFor={`${fieldId}-exit-date`}>Exit Date</label>
                      <input
                        id={`${fieldId}-exit-date`}
                        type="date"
                        className={inputClass}
                        value={exitDate}
                        onChange={(e) => setExitDate(e.target.value)}
                      />
                    </div>
                  </div>
                )}
                {status !== "pending" && (
                  <div>
                    <label className={labelClass} htmlFor={`${fieldId}-entry-date`}>Entry Date</label>
                    <input
                      id={`${fieldId}-entry-date`}
                      type="date"
                      className={inputClass}
                      value={entryDate}
                      onChange={(e) => setEntryDate(e.target.value)}
                    />
                  </div>
                )}
              </div>

              <p className="mt-3 text-xs text-zinc-500">
                {status === "closed"
                  ? "A closed trade needs its exit price and date so it counts in your stats. Notes, emotions and everything else can wait for the next screen."
                  : "All fields are optional. You can fill in notes, emotions, and everything else on the next screen."}
              </p>

              <FormError className="mt-3 rounded-lg border border-loss/30 bg-loss/5 px-3 py-2">
                {error}
              </FormError>

              {/* Pinned to the bottom of the panel, which scrolls on a short
                  phone screen: Create trade stays in reach without scrolling. */}
              <div className="sticky -bottom-6 -mx-6 -mb-6 mt-2 flex items-center justify-between bg-white px-6 pt-3 pb-6 dark:bg-card">
                <button
                  onClick={() => handleCreate(true)}
                  disabled={submitting}
                  className="text-sm text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-100 disabled:opacity-50"
                >
                  Skip, add blank
                </button>
                <button
                  onClick={() => handleCreate(false)}
                  disabled={submitting}
                  data-tour-id="quick-create"
                  className="rounded-lg bg-primary px-5 py-2 text-sm font-medium text-white dark:text-zinc-950 hover:brightness-110 disabled:opacity-50"
                >
                  {submitting ? "Creating..." : "Create trade"}
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
      </BodyPortal>
    </>
  );
}
