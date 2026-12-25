import type { HTMLAttributes, ReactNode } from "react";
import { HelpTip } from "@/components/ui/HelpTip";

// The app's window is one surface divided into panes, like a trading platform:
// a thin title bar, then the content, each pane touching the next. No boxes
// floating on a background, and no title in a margin with text beside it.

/** One pane. `description` waits behind an (i) in the title bar. */
export function Pane({
  title,
  description,
  action,
  as: Title = "h2",
  flush = false,
  className = "",
  children,
  ...rest
}: {
  title: ReactNode;
  description?: ReactNode;
  action?: ReactNode;
  as?: "h2" | "h3";
  /** Content runs edge to edge (a table, a list of rows). */
  flush?: boolean;
} & Omit<HTMLAttributes<HTMLDivElement>, "title">) {
  return (
    <div className={`flex min-w-0 flex-col ${className}`} {...rest}>
      <div className="flex min-h-10 flex-wrap items-center justify-between gap-x-4 gap-y-1 border-b border-subtle bg-band-raised px-4 py-1 sm:px-5 print:border-zinc-300 print:bg-transparent print:px-0">
        <div className="flex min-w-0 items-center gap-1">
          <Title className="flex items-center gap-1.5 text-[13px] font-semibold text-zinc-900 dark:text-zinc-50 print:text-black">{title}</Title>
          {description && <HelpTip>{description}</HelpTip>}
        </div>
        {action}
      </div>
      <div className={`flex min-w-0 flex-1 flex-col gap-5 ${flush ? "" : "px-4 py-4 sm:px-5 print:px-0"}`}>{children}</div>
    </div>
  );
}

const COLUMNS = {
  /** An odd one out takes the full width. */
  two: "lg:grid-cols-2 lg:[&>:last-child:nth-child(odd)]:col-span-2",
  /** Two with a wide table in each: side by side only from 1280px. */
  wide: "xl:grid-cols-2",
  three: "lg:grid-cols-3",
  /** A main pane with a narrower one beside it. */
  main: "lg:grid-cols-[minmax(0,1.7fr)_minmax(0,1fr)]",
} as const;

/** Panes side by side, split by a hairline. One column below 1024px. */
export function PaneRow({
  columns = "two",
  className = "",
  children,
}: {
  columns?: keyof typeof COLUMNS;
  className?: string;
  children: ReactNode;
}) {
  return (
    <div className={`pane-row grid min-w-0 ${COLUMNS[columns]} ${className}`}>{children}</div>
  );
}

/** Content that belongs to no pane: a notice, a row of tabs, an empty state. */
export function PaneBody({ className = "", ...props }: HTMLAttributes<HTMLDivElement>) {
  return <div className={`min-w-0 px-4 py-4 sm:px-5 ${className}`} {...props} />;
}
