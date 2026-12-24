import { Page } from "@/components/ui/Page";
import { LedgerSection } from "@/components/ui/Ledger";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { DeleteAccountSection } from "./delete-account-section";

export default async function AccountPage() {
  const supabase = await createClient();
  const { data } = await supabase.auth.getUser();
  if (!data.user) redirect("/sign-in");

  return (
    <Page title="Account" description={data.user.email}>
      <LedgerSection title="Your data">
        <p className="max-w-2xl text-sm text-zinc-600 dark:text-zinc-400">
          Download everything Trading Lenz stores about your account as one file: trades and their
          edit history, strategies, notes, settings, AI reviews and conversations, a list of your
          screenshots, and the usage events recorded for your account.
        </p>
        {/* A plain download link: the route answers with an attachment. */}
        <a
          href="/api/account/export"
          download
          className="inline-flex w-fit rounded-lg border border-zinc-300 px-4 py-2 text-sm font-medium text-zinc-800 hover:bg-zinc-50 dark:border-zinc-700 dark:text-zinc-200 dark:hover:bg-white/5"
        >
          Download all my data
        </a>
      </LedgerSection>

      <LedgerSection title="Delete account">
        <p className="max-w-2xl text-sm text-zinc-600 dark:text-zinc-400">
          Permanently delete your account and all trades, images, and settings. This can&apos;t be
          undone.
        </p>
        <DeleteAccountSection email={data.user.email ?? ""} />
      </LedgerSection>
    </Page>
  );
}
