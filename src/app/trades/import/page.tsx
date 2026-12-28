import { PaneBody } from "@/components/ui/Pane";
import { Page } from "@/components/ui/Page";
import { createClient } from "@/lib/supabase/server";
import { requireUserId } from "@/lib/supabase/auth";
import { listFieldDefinitions } from "@/lib/fields/definitions";
import { ReportProgress } from "@/components/report-progress";
import { getAccountBalance } from "@/lib/account/queries";
import { getReportProgress } from "@/lib/pattern-report/progress";
import { listStrategies } from "@/lib/strategies/queries";
import { loadJournalIndex } from "@/lib/trades/import-duplicates";
import { ImportWizard } from "./import-wizard";

export default async function ImportPage() {
  const userId = await requireUserId("/trades/import");
  const supabase = await createClient();

  // Both entity types: a CSV/XLSX import can produce investment-mode rows
  // (via a mapped "Mode" column) as well as standard trades, so its custom
  // fields need to be selectable in the mapping step too -- mirrors
  // api/trades/export/route.ts's existing "fetch both" pattern.
  const [tradeFieldDefinitions, investmentFieldDefinitions, journal, account, strategies, progress] = await Promise.all([
    listFieldDefinitions(supabase, "trade"),
    listFieldDefinitions(supabase, "investment"),
    // The save checks for repeats itself; without this they just aren't marked.
    loadJournalIndex(supabase).catch(() => ({})),
    getAccountBalance(supabase),
    listStrategies(supabase),
    getReportProgress(supabase, userId),
  ]);

  return (
    <Page
      title="Import trades"
      description="Paste rows or upload a CSV or Excel file with one row for each trade, or bring back a journal you exported as JSON. You check every trade before anything is saved, and trades already in your journal are skipped."
    >
      <PaneBody>
      <ImportWizard
        tradeFieldDefinitions={tradeFieldDefinitions}
        investmentFieldDefinitions={investmentFieldDefinitions}
        journal={journal}
        accountBalance={account.hasTransactions ? account.balance : null}
        strategyNames={strategies.map((s) => s.name)}
        progress={progress && <ReportProgress progress={progress} />}
      />
      </PaneBody>
    </Page>
  );
}
