import { Card } from "@/components/ui/Card";
import { InfoTip } from "@/components/ui/InfoTip";
import { Num } from "@/components/ui/Num";

// A key figure: label, value, optional line underneath. The value stays in
// ink unless `signed`, which colours it by its own sign (P/L-style figures).
export function StatCard({
  label,
  value,
  signed = false,
  tooltip,
  hint,
  hintSigned = false,
  meter,
}: {
  label: string;
  /** Already formatted. */
  value: string;
  signed?: boolean;
  tooltip?: string;
  /** Small secondary line under the value. */
  hint?: string;
  /** Set when the hint is itself a P/L figure. */
  hintSigned?: boolean;
  /** 0..1 — renders a thin meter bar under the value (e.g. win rate). */
  meter?: number;
}) {
  return (
    <Card className="p-4" hoverable={false}>
      <p className="flex items-center gap-1.5 text-sm text-zinc-500 dark:text-zinc-400">
        {label}
        {tooltip && <InfoTip text={tooltip} />}
      </p>
      {/* Wraps rather than truncates: a cut-off money value is a wrong one. */}
      <p className="mt-1.5 text-lg font-semibold leading-tight tracking-tight text-zinc-900 [overflow-wrap:anywhere] dark:text-zinc-50 sm:text-[22px]">
        <Num signed={signed}>{value}</Num>
      </p>
      {hint && <p className="mt-1 text-xs text-zinc-500 dark:text-zinc-400">{hintSigned ? <Num signed>{hint}</Num> : hint}</p>}
      {meter !== undefined && (
        <div aria-hidden className="mt-2.5 h-1 w-full bg-zinc-200 dark:bg-zinc-800">
          <div
            className="h-full bg-zinc-500 dark:bg-zinc-400"
            style={{ width: `${Math.max(0, Math.min(1, meter)) * 100}%` }}
          />
        </div>
      )}
    </Card>
  );
}
