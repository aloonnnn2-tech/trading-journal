import type { HTMLAttributes, ReactNode } from "react";
import { InfoTip } from "@/components/ui/InfoTip";
import { Num } from "@/components/ui/Num";

// The layout of /analytics: a printed statement, not a wall of cards. (The
// Dashboard borrows HeadlineFigure and Fact.) A black band carries the headline figures; under it, sections are
// split by a heavy rule, with nothing boxed.

/** Full-width black band at the top of a page. Black in light mode too: the
 *  `dark` class gives everything inside the dark theme's own colours. */
export function StatementBand({ children }: { children: ReactNode }) {
  return (
    <div className="dark border-b border-subtle bg-zinc-950 text-zinc-100">
      <div className="mx-auto flex w-full max-w-7xl flex-col gap-8 px-4 py-6 sm:gap-10 sm:px-8 sm:py-10">{children}</div>
    </div>
  );
}

/** The page's main figure. Its size comes from the width it has and how many
 *  characters it must fit, so a seven-figure P/L shrinks and is never cut. */
export function HeadlineFigure({ children, signed = false }: { children: string; signed?: boolean }) {
  return (
    <span className="block w-full [container-type:inline-size]">
      <span
        className="block whitespace-nowrap font-semibold leading-tight tracking-[-0.06em]"
        style={{ fontSize: `min(2.75rem, ${(100 / (children.length * 0.56)).toFixed(2)}cqw)` }}
      >
        <Num signed={signed}>{children}</Num>
      </span>
    </span>
  );
}

const FACT_SIZE = {
  md: "text-xl",
  lg: "text-2xl sm:text-4xl",
} as const;

/** A label over a figure. */
export function Fact({
  label,
  value,
  sub,
  signed = false,
  tooltip,
  size = "md",
}: {
  label: string;
  /** Already formatted. */
  value: string;
  sub?: ReactNode;
  /** Colours the figure by its own sign. */
  signed?: boolean;
  tooltip?: string;
  size?: keyof typeof FACT_SIZE;
}) {
  return (
    <div className="min-w-0">
      <p className="flex items-center gap-1.5 text-sm text-zinc-500 dark:text-zinc-400">
        {label}
        {tooltip && <InfoTip text={tooltip} />}
      </p>
      <p
        className={`mt-1 font-semibold leading-tight tracking-tight text-zinc-900 [overflow-wrap:anywhere] dark:text-zinc-50 ${FACT_SIZE[size]}`}
      >
        <Num signed={signed}>{value}</Num>
      </p>
      {sub && <p className="mt-0.5 text-xs text-zinc-500">{sub}</p>}
    </div>
  );
}

/** One line of a statement: label on the left, figure on the right. */
export function LedgerRow({ label, tooltip, children }: { label: string; tooltip?: string; children: ReactNode }) {
  return (
    <div className="flex items-baseline justify-between gap-4 border-t border-zinc-200 py-2.5 dark:border-subtle">
      <dt className="flex items-center gap-1.5 text-sm text-zinc-600 dark:text-zinc-400">
        {label}
        {tooltip && <InfoTip text={tooltip} />}
      </dt>
      <dd className="whitespace-nowrap text-right text-base font-medium text-zinc-900 dark:text-zinc-50">{children}</dd>
    </div>
  );
}

/** A section under a heavy rule: its title in the margin, its content beside it.
 *  `quiet` is for a page made of many small ones: a hairline and a small title. */
export function LedgerSection({
  title,
  description,
  action,
  quiet = false,
  className = "",
  children,
  ...rest
}: {
  title: ReactNode;
  description?: ReactNode;
  action?: ReactNode;
  quiet?: boolean;
} & Omit<HTMLAttributes<HTMLDivElement>, "title">) {
  return (
    <div
      className={`grid gap-x-12 pt-5 lg:grid-cols-[15rem_minmax(0,1fr)] ${
        quiet ? "gap-y-4 border-t border-zinc-200 dark:border-subtle" : "gap-y-6 border-t-2 border-zinc-900 dark:border-zinc-100"
      } ${className}`}
      {...rest}
    >
      <div className="flex flex-col items-start gap-3 lg:sticky lg:top-20 lg:self-start">
        <h2
          className={`flex items-center gap-1.5 font-semibold leading-tight tracking-tight text-zinc-900 dark:text-zinc-50 ${
            quiet ? "text-base" : "text-2xl"
          }`}
        >
          {title}
        </h2>
        {description && <p className="text-sm text-zinc-500">{description}</p>}
        {action}
      </div>
      <div className="flex min-w-0 flex-col gap-6">{children}</div>
    </div>
  );
}
