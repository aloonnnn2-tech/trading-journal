"use client";

import { Info } from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";

/** The explanation of a page or pane, one click away instead of on the page. */
export function HelpTip({ children, label = "What is this?" }: { children: ReactNode; label?: string }) {
  const ref = useRef<HTMLSpanElement>(null);
  const [open, setOpen] = useState(false);
  // Which way it opens: towards the side of the screen with room.
  const [alignRight, setAlignRight] = useState(false);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (!ref.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  return (
    <span ref={ref} className="relative inline-flex print:hidden">
      <button
        type="button"
        aria-label={label}
        aria-expanded={open}
        onClick={(e) => {
          setAlignRight(e.currentTarget.getBoundingClientRect().left > window.innerWidth / 2);
          setOpen((o) => !o);
        }}
        className="flex h-6 w-6 items-center justify-center rounded-md text-zinc-400 hover:bg-zinc-200 hover:text-zinc-900 dark:text-zinc-500 dark:hover:bg-zinc-800 dark:hover:text-zinc-100"
      >
        <Info className="h-3.5 w-3.5" strokeWidth={2} />
      </button>
      {open && (
        <span
          role="note"
          className={`absolute top-full z-30 mt-1 block w-72 max-w-[calc(100vw-3rem)] rounded-lg border border-zinc-200 bg-white p-3 text-left text-[13px] font-normal leading-relaxed tracking-normal text-zinc-600 shadow-lg dark:border-subtle dark:bg-card dark:text-zinc-300 ${
            alignRight ? "right-0" : "left-0"
          }`}
        >
          {children}
        </span>
      )}
    </span>
  );
}
