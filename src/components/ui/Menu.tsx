"use client";

import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { ChevronDown } from "lucide-react";

const TRIGGER = {
  primary: "bg-primary font-medium text-white hover:bg-primary-hover dark:text-zinc-950",
  secondary:
    "border border-zinc-300 text-zinc-700 hover:border-zinc-500 dark:border-zinc-700 dark:text-zinc-200 dark:hover:border-zinc-500",
};

/** How a button or link looks inside a <Menu>. */
export const MENU_ITEM =
  "block w-full whitespace-nowrap rounded-md px-3 py-2 text-left text-sm text-zinc-700 hover:bg-zinc-100 disabled:opacity-50 dark:text-zinc-200 dark:hover:bg-zinc-800";

/**
 * A button that opens a small panel of actions or controls. Escape, a click
 * outside, or picking an action closes it; the arrow keys move between items.
 *
 * The panel stays mounted while closed, so an action inside it can own a
 * dialog (portalled out) that outlives the menu.
 */
export function Menu({
  label,
  variant = "secondary",
  align = "right",
  panelClassName = "min-w-44 p-1.5",
  closeOnPick = true,
  tourIds = [],
  children,
}: {
  label: ReactNode;
  variant?: keyof typeof TRIGGER;
  align?: "left" | "right";
  panelClassName?: string;
  /** Off for a panel of form controls, where a click isn't a choice made. */
  closeOnPick?: boolean;
  /** Guided-tour targets this button answers for (at most two). */
  tourIds?: [string?, string?];
  children: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const id = useId();
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("pointerdown", onDown);
    return () => document.removeEventListener("pointerdown", onDown);
  }, [open]);

  function close() {
    setOpen(false);
    triggerRef.current?.focus();
  }

  function onKeyDown(e: React.KeyboardEvent) {
    // React events bubble through portals; ignore a dialog opened from here.
    if (!open || !rootRef.current?.contains(e.target as Node)) return;
    if (e.key === "Escape") {
      e.stopPropagation();
      close();
      return;
    }
    if (!closeOnPick || (e.key !== "ArrowDown" && e.key !== "ArrowUp")) return;
    e.preventDefault();
    const items = [...(panelRef.current?.querySelectorAll<HTMLElement>("a[href], button:not([disabled])") ?? [])];
    const at = items.indexOf(document.activeElement as HTMLElement);
    const next = e.key === "ArrowDown" ? at + 1 : at <= 0 ? items.length - 1 : at - 1;
    items[next % items.length]?.focus();
  }

  return (
    <div ref={rootRef} className="relative" data-menu data-tour-id={tourIds[0]} onKeyDown={onKeyDown}>
      <button
        ref={triggerRef}
        type="button"
        aria-expanded={open}
        aria-controls={id}
        data-tour-id={tourIds[1]}
        onClick={() => setOpen((o) => !o)}
        className={`flex items-center gap-1.5 rounded-lg px-4 py-2 text-sm ${TRIGGER[variant]}`}
      >
        {label}
        <ChevronDown aria-hidden className="h-4 w-4 opacity-70" strokeWidth={2} />
      </button>
      <div
        ref={panelRef}
        id={id}
        hidden={!open}
        data-v2-overlay
        onClick={(e) => {
          const target = e.target as HTMLElement;
          if (!closeOnPick || !panelRef.current?.contains(target)) return;
          // data-keep-open: an action that reports progress or an error here.
          if (target.closest("a[href], button") && !target.closest("[data-keep-open]")) close();
        }}
        className={`absolute top-full z-30 mt-2 rounded-lg border border-zinc-200 bg-white shadow-lg shadow-black/5 dark:border-subtle dark:bg-card ${
          align === "right" ? "right-0" : "left-0"
        } ${panelClassName}`}
      >
        {children}
      </div>
    </div>
  );
}
