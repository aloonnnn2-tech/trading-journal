import { Page } from "@/components/ui/Page";
import { Pane, PaneRow } from "@/components/ui/Pane";
import { createClient } from "@/lib/supabase/server";
import { requireUserId } from "@/lib/supabase/auth";
import { listFieldDefinitions } from "@/lib/fields/definitions";
import { listFolders } from "@/lib/folders/queries";
import { getUserSettings } from "@/lib/settings/queries";
import { FieldManager } from "./field-manager";
import { CoreFieldToggles } from "./core-field-toggles";
import { FolderManager } from "./folder-manager";

export default async function FieldsPage() {
  const userId = await requireUserId();
  const supabase = await createClient();

  // Three independent reads. Awaited one after another they cost three
  // round-trips in a row; together they cost one.
  const [tradeFields, settings, folders] = await Promise.all([
    listFieldDefinitions(supabase, "trade"),
    getUserSettings(supabase, userId),
    listFolders(supabase),
  ]);

  return (
    <Page title="Fields and folders" description="What each trade can record, and where you file it.">
      <PaneRow columns="three" className="flex-1">
      <Pane title="Built-in Fields" description={<>
          Show or hide the built-in trade fields (like Stop Loss) on the trade form.
          Hidden fields keep any data already saved in them.
        </>}>
          <CoreFieldToggles initialHidden={settings.hidden_core_fields} />
      </Pane>

      <Pane title="Custom Fields" description={<>
          Add, rename, retype, reorder, or remove your own custom fields. Removing one
          only hides it going forward. Data already saved under it is kept.
        </>}>
          <FieldManager entityType="trade" initialFields={tradeFields} />
      </Pane>

      <Pane title="Folders" description={<>
          Custom folders (Swing Trades, Crypto, Options, etc.) you can assign trades to.
        </>}>
          <FolderManager initialFolders={folders} />
      </Pane>
      </PaneRow>
    </Page>
  );
}
