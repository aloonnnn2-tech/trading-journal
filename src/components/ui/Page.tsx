import type { ReactNode } from "react";
import { DayTape } from "@/components/journal/day-tape";
import { HelpTip } from "@/components/ui/HelpTip";

/**
 * The window every signed-in page is: your last trading days on top, a toolbar
 * with the page's name and buttons, then panes that fill the rest edge to edge
 * (Pane, PaneRow). Loose content goes in a PaneBody.
 */
export function Page({
  title,
  description,
  tabs,
  action,
  tourId,
  dayStrip = true,
  className = "",
  children,
}: {
  title: ReactNode;
  description?: ReactNode;
  /** Views of this page, on the toolbar beside its name. */
  tabs?: ReactNode;
  /** The page's main button, at the end of the toolbar. */
  action?: ReactNode;
  /** Marks the title for the guided tour. */
  tourId?: string;
  /** Off on the Dashboard, which has the month's calendar. */
  dayStrip?: boolean;
  className?: string;
  children?: ReactNode;
}) {
  return (
    <div className={`flex w-full min-w-0 flex-1 flex-col ${className}`}>
      {dayStrip && <DayTape />}
      <PageHeader title={title} description={description} tabs={tabs} action={action} tourId={tourId} />
      {/* A line between panes, drawn once: under each but the last. */}
      <div className="panes flex min-w-0 flex-1 flex-col">{children}</div>
    </div>
  );
}

export function PageHeader({
  title,
  description,
  tabs,
  action,
  tourId,
}: {
  title: ReactNode;
  description?: ReactNode;
  tabs?: ReactNode;
  action?: ReactNode;
  tourId?: string;
}) {
  return (
    <div className="z-20 flex min-h-12 shrink-0 flex-wrap items-center gap-x-6 border-b border-subtle bg-background px-4 sm:sticky sm:top-0 sm:px-5 print:hidden">
      <div data-tour-id={tourId} className="flex h-12 items-center gap-1">
        <h1 className="whitespace-nowrap text-[15px] font-semibold tracking-tight text-zinc-900 dark:text-zinc-50">{title}</h1>
        {description && <HelpTip>{description}</HelpTip>}
      </div>
      {tabs}
      {action && <div className="ml-auto flex items-center gap-2 py-1.5">{action}</div>}
    </div>
  );
}
