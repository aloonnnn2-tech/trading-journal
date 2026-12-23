"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Minus, Plus, Trash2 } from "lucide-react";
import { Card } from "@/components/ui/Card";
import { FormError } from "@/components/form-error";
import { InfoTip } from "@/components/ui/InfoTip";
import { Num } from "@/components/ui/Num";
import type { AccountBalance, AccountTransaction } from "@/lib/account/queries";
import { formatDate } from "@/lib/dates/format";
import { useMounted } from "@/lib/use-mounted";
import { formatMoney } from "@/lib/format/money";

type PanelMode = "deposit" | "withdraw";

// Interactive sibling of StatCard: shows current account cash (deposits
// minus withdrawals plus realized trade P/L) and lets the user add or
// remove money in place. Trade wins/losses are never written to the
// ledger -- they flow in through the derived balance, so the number here
// updates on its own as trades close.
export function AccountCashCard({
  initialBalance,
  initialTransactions,
}: {
  initialBalance: AccountBalance;
  initialTransactions: AccountTransaction[];
}) {
  const router = useRouter();
  const [account, setAccount] = useState(initialBalance);
  const [transactions, setTransactions] = useState(initialTransactions);
  const [panel, setPanel] = useState<PanelMode | null>(null);
  const [amount, setAmount] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Transaction dates are local; see use-mounted.ts.
  const mounted = useMounted();

  function openPanel(mode: PanelMode) {
    setPanel(panel === mode ? null : mode);
    setAmount("");
    setError(null);
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const parsed = Number(amount);
    if (!Number.isFinite(parsed) || parsed <= 0) {
      setError("Enter an amount above 0.");
      return;
    }

    setSaving(true);
    setError(null);
    const signed = panel === "withdraw" ? -parsed : parsed;
    // try/catch as well as res.ok: a *rejected* fetch (offline, the realistic
    // mobile case) previously threw past the !res.ok check as an unhandled
    // rejection, leaving the form stuck with no feedback -- in the money UI.
    try {
      const res = await fetch("/api/account/transactions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ amount: signed }),
      });
      if (!res.ok) {
        setError("Could not save. Try again.");
        return;
      }
      const data = (await res.json()) as AccountBalance & { transaction: AccountTransaction };
      setAccount(data);
      setTransactions((prev) => [data.transaction, ...prev]);
      setAmount("");
      router.refresh();
    } catch {
      setError("Could not save. Check your connection and try again.");
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete(id: string) {
    const previous = { account, transactions };
    setTransactions((prev) => prev.filter((t) => t.id !== id));

    // The optimistic removal must roll back on a thrown fetch too, not just
    // a non-ok response -- otherwise a network drop left the row missing
    // from the UI while it still existed in the database.
    try {
      const res = await fetch(`/api/account/transactions/${id}`, { method: "DELETE" });
      if (!res.ok) throw new Error("delete failed");
      const data = (await res.json()) as AccountBalance;
      setAccount(data);
      router.refresh();
    } catch {
      setAccount(previous.account);
      setTransactions(previous.transactions);
      setError("Could not delete. Check your connection and try again.");
    }
  }

  // Red only when more is tied up in open and pending orders than there is.
  const isOverCommitted = account.hasTransactions && account.availableCash < 0;

  return (
    <div className="relative" data-tour-id="dashboard-cash">
      <Card className="h-full p-4" hoverable={false}>
        <div className="flex items-start justify-between gap-2">
          <p className="flex items-center gap-1.5 text-sm text-zinc-500 dark:text-zinc-400">
            Account cash
            <InfoTip text="Total cash: money you've added or removed, plus every closed trade's win or loss. Updated automatically. Available: total cash minus what's tied up in open positions. New trades pre-fill their position size from what's available." />
          </p>
            <div className="flex shrink-0 gap-1">
              {/* aria-label as well as title: these three buttons contain only
                  an icon, and `title` is not a name assistive tech can be
                  relied on to announce -- it is a tooltip, and several screen
                  readers ignore it when nothing else is present. Without one,
                  these were announced simply as "button". */}
              <button
                onClick={() => openPanel("deposit")}
                aria-label="Add money to your account"
                title="Add money"
                className={`flex h-6 w-6 items-center justify-center rounded-md border text-zinc-600 transition-colors dark:text-zinc-300 ${
                  panel === "deposit"
                    ? "border-zinc-500 bg-zinc-100 dark:bg-zinc-800"
                    : "border-zinc-200 hover:border-zinc-500 dark:border-subtle"
                }`}
              >
                <Plus className="h-3.5 w-3.5" strokeWidth={2.5} />
              </button>
              <button
                onClick={() => openPanel("withdraw")}
                aria-label="Remove money from your account"
                title="Remove money"
                className={`flex h-6 w-6 items-center justify-center rounded-md border text-zinc-600 transition-colors dark:text-zinc-300 ${
                  panel === "withdraw"
                    ? "border-zinc-500 bg-zinc-100 dark:bg-zinc-800"
                    : "border-zinc-200 hover:border-zinc-500 dark:border-subtle"
                }`}
              >
                <Minus className="h-3.5 w-3.5" strokeWidth={2.5} />
              </button>
            </div>
        </div>
        <p className="mt-1.5 text-lg font-semibold leading-tight tracking-tight text-zinc-900 [overflow-wrap:anywhere] dark:text-zinc-50 sm:text-[22px]">
          {account.hasTransactions ? <Num>{formatMoney(account.balance)}</Num> : "—"}
        </p>
        <p className={`mt-1 text-xs ${isOverCommitted ? "text-loss" : "text-zinc-500 dark:text-zinc-400"}`}>
          {account.hasTransactions ? (
            <>
              <Num>{formatMoney(account.availableCash)}</Num> available
            </>
          ) : (
            "Set your starting cash"
          )}
        </p>
      </Card>

      {panel !== null && (
        <div className="absolute left-0 right-0 top-full z-30 mt-2 rounded-xl border border-zinc-200 bg-white p-4 shadow-lg dark:border-subtle dark:bg-card">
          <form onSubmit={handleSubmit} className="flex flex-col gap-2">
            <label className="text-sm font-medium text-zinc-900 dark:text-zinc-50">
              {panel === "deposit"
                ? account.hasTransactions
                  ? "Add money"
                  : "Set starting cash"
                : "Remove money"}
            </label>
            <div className="flex gap-2">
              <input
                type="number"
                step="any"
                min="0"
                autoFocus
                placeholder="0.00"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                className="tnum w-full min-w-0 rounded-lg border border-zinc-300 bg-zinc-50 px-3 py-1.5 font-mono text-sm text-zinc-900 outline-none focus:border-primary dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100"
              />
              <button
                type="submit"
                disabled={saving}
                className="shrink-0 rounded-lg bg-primary px-3 py-1.5 text-sm font-medium text-white hover:bg-primary-hover disabled:opacity-60 dark:text-zinc-950"
              >
                {panel === "withdraw" ? "Remove" : "Add"}
              </button>
            </div>
            <FormError size="xs">{error}</FormError>
          </form>

          {transactions.length > 0 && (
            <ul className="mt-3 flex max-h-40 flex-col overflow-y-auto border-t border-zinc-100 pt-2 dark:border-subtle">
              {transactions.map((tx) => (
                <li
                  key={tx.id}
                  // data-track-private: the delete button's aria-label names
                  // the amount, so the screen-reader text stays specific while
                  // click capture records no label at all for this row. Keeping
                  // the figure OUT of analytics matters more than labelling the
                  // click; the count still lands.
                  data-track-private
                  className="flex items-center justify-between gap-2 rounded-md px-1 py-1.5 text-xs hover:bg-zinc-50 dark:hover:bg-zinc-800/60"
                >
                  {/* formatDate, not toLocaleDateString: the latter renders
                      differently under Node's locale and the browser's. */}
                  <span className="shrink-0 text-zinc-500">{mounted ? formatDate(tx.created_at) : "…"}</span>
                  {/* The note says where an entry came from -- a monthly
                      cost's withdrawal otherwise reads as an unexplained loss. */}
                  {tx.note && (
                    <span className="min-w-0 truncate text-zinc-600 dark:text-zinc-400" title={tx.note}>
                      {tx.note}
                    </span>
                  )}
                  <Num signed className="ml-auto shrink-0">
                    {formatMoney(tx.amount)}
                  </Num>
                  <button
                    onClick={() => handleDelete(tx.id)}
                    aria-label={`Delete the ${formatMoney(tx.amount)} adjustment`}
                    title="Delete adjustment"
                    className="text-zinc-500 hover:text-loss dark:text-zinc-400"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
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
