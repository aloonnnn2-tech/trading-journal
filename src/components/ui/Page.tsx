import type { ReactNode } from "react";

/**
 * The frame every signed-in page sits in: the page's own background, one
 * width, one title style. Sections go straight inside it (LedgerSection, or
 * Panel for something without a title) -- never in boxes.
 */
export function Page({
  title,
  description,
  action,
  tourId,
  className = "",
  children,
}: {
  title: ReactNode;
  description?: ReactNode;
  /** The page's main button, on the title's line. */
  action?: ReactNode;
  /** Marks the title for the guided tour. */
  tourId?: string;
  className?: string;
  children?: ReactNode;
}) {
  return (
    <div className={`mx-auto flex w-full max-w-7xl flex-1 flex-col gap-10 px-4 py-6 sm:px-8 sm:py-8 ${className}`}>
      <PageHeader title={title} description={description} action={action} tourId={tourId} />
      {children}
    </div>
  );
}

export function PageHeader({
  title,
  description,
  action,
  tourId,
}: {
  title: ReactNode;
  description?: ReactNode;
  action?: ReactNode;
  tourId?: string;
}) {
  return (
    <header className="flex flex-wrap items-start justify-between gap-x-8 gap-y-4 print:hidden">
      <div data-tour-id={tourId}>
        <h1 className="text-lg font-semibold tracking-tight text-zinc-900 dark:text-zinc-50">{title}</h1>
        {description && (
          <div className="mt-0.5 max-w-2xl text-sm text-zinc-600 dark:text-zinc-400">{description}</div>
        )}
      </div>
      {action}
    </header>
  );
}
