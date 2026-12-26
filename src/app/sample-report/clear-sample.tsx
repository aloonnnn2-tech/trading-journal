"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { MAIN_BUTTON } from "@/components/ui/choice";
import { IMPORT_SCREENSHOTS_HASH, requestLeaveSample } from "@/lib/tour/signals";
import { useAnalytics } from "@/lib/tracking/useAnalytics";

/** Leaves the sample for the screenshot import. Nothing to delete: the
 *  sample was never in the account. */
export function ClearSample() {
  const router = useRouter();
  const { track } = useAnalytics();
  useEffect(() => {
    void track("sample_report_opened");
  }, [track]);

  return (
    <button
      type="button"
      data-track="clear-sample"
      onClick={() => {
        // During first run the onboarding goes on to its own import screen.
        if (!requestLeaveSample()) router.push(`/trades${IMPORT_SCREENSHOTS_HASH}`);
      }}
      className={`rounded-lg px-4 py-2 text-sm ${MAIN_BUTTON}`}
    >
      Clear sample and log my own trades
    </button>
  );
}
