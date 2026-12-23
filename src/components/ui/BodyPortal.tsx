"use client";

import type { ReactNode } from "react";
import { createPortal } from "react-dom";
import { useMounted } from "@/lib/use-mounted";

/** Renders a dialog at the end of <body>, so a hidden or clipped parent (a
 *  closed menu) can't take it down with it. */
export function BodyPortal({ children }: { children: ReactNode }) {
  return useMounted() ? createPortal(children, document.body) : null;
}
