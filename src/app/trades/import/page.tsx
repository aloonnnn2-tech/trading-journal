import { PaneBody } from "@/components/ui/Pane";
import { Page } from "@/components/ui/Page";
import { createClient } from "@/lib/supabase/server";
import { requireUserId } from "@/lib/supabase/auth";
import { listFieldDefinitions } from "@/lib/fields/definitions";
import { ImportWizard } from "./import-wizard";

export default async function ImportPage() {
  await requireUserId();
  const supabase = await createClient();

  // Both entity types: a CSV/XLSX import can produce investment-mode rows
  // (via a mapped "Mode" column) as well as standard trades, so its custom
  // fields need to be selectable in the mapping step too -- mirrors
  // api/trades/export/route.ts's existing "fetch both" pattern.
  const [tradeFieldDefinitions, investmentFieldDefinitions] = await Promise.all([
    listFieldDefinitions(supabase, "trade"),
    listFieldDefinitions(supabase, "investment"),
  ]);

  return (
    <Page
      title="Import trades"
      description="Upload a CSV or Excel file from your broker, or re-import a journal you previously exported as JSON. Any broker that lets you export your trades works: you match its columns to ours on the next step, and nothing is saved until you confirm."
    >
      <PaneBody>
      <ImportWizard
        tradeFieldDefinitions={tradeFieldDefinitions}
        investmentFieldDefinitions={investmentFieldDefinitions}
      />
      </PaneBody>
    </Page>
  );
}
