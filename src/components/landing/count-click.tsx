"use client";

import { countPublic, type PublicCountKey } from "@/lib/tracking/public-counts";

/** Counts clicks on the button inside it, anonymously (public-counts.ts).
 *  `contents` keeps the wrapper out of the layout. */
export function CountClick({ countKey, children }: { countKey: PublicCountKey; children: React.ReactNode }) {
  return (
    <span className="contents" onClick={() => countPublic(countKey)}>
      {children}
    </span>
  );
}
