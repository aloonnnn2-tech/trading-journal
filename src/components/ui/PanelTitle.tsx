import type { ReactNode } from "react";

/** The title of a card or panel: a normal sentence-case heading. */
export function PanelTitle({
  children,
  as: Tag = "h2",
  className = "",
}: {
  children: ReactNode;
  as?: "h2" | "h3" | "p";
  className?: string;
}) {
  return (
    <Tag className={`flex items-center gap-1.5 text-sm font-semibold text-zinc-900 dark:text-zinc-50 ${className}`}>
      {children}
    </Tag>
  );
}
