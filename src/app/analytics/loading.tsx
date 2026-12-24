import { LedgerSkeleton } from "@/components/ui/LedgerSkeleton";

// Without a loading file the browser sat on the previous page while the server
// ran five Supabase round-trips, which read as a blank page for a second or
// two (issue 4 of docs/design-audit.md).
export default function AnalyticsLoading() {
  return <LedgerSkeleton chartInBand />;
}
