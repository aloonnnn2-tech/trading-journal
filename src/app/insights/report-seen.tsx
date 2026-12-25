"use client";

import { useEffect } from "react";
import { useAnalytics } from "@/lib/tracking/useAnalytics";

/**
 * Records the first time an unlocked report is really on screen. Done from
 * the browser, not while rendering: the server also renders pages ahead of a
 * click that never comes.
 */
export function ReportSeen({ trades }: { trades: number }) {
  const { track } = useAnalytics();
  useEffect(() => {
    track("pattern_report_opened", { trades });
    fetch("/api/settings/pattern-report", { method: "PATCH" }).catch(() => {});
  }, [track, trades]);
  return null;
}
