import type { SupabaseClient } from "@supabase/supabase-js";
import { isMissingTableError } from "@/lib/supabase/errors";
import { readOnboardingState, writeOnboardingState } from "./onboarding";

// One unsubscribe stops everything, whichever email it came from: the funnel
// reads email_contacts (0086), the earlier onboarding emails read the account
// itself, so both are marked. Each throws if it could not be recorded.

/** The opt-out the onboarding emails check. */
async function optOutAccount(admin: SupabaseClient, userId: string): Promise<void> {
  const { data, error } = await admin.auth.admin.getUserById(userId);
  if (error) throw error;
  const base = (data.user.app_metadata ?? {}) as Record<string, unknown>;
  const res = await admin.auth.admin.updateUserById(userId, {
    app_metadata: { ...base, ...writeOnboardingState({ ...readOnboardingState(base), optedOut: true }) },
  });
  if (res.error) throw res.error;
}

/** From a funnel email. */
export async function unsubscribeContact(admin: SupabaseClient, contactId: string, now: Date): Promise<void> {
  const { data, error } = await admin
    .from("email_contacts")
    .update({ unsubscribed_at: now.toISOString() })
    .eq("id", contactId)
    .select("user_id")
    .maybeSingle();
  if (error) throw error;
  // No row: the contact was deleted, so there is nobody left to email.
  if (data?.user_id) await optOutAccount(admin, data.user_id as string);
}

/** From an onboarding email sent before the funnel. */
export async function unsubscribeAccount(admin: SupabaseClient, userId: string, now: Date): Promise<void> {
  await optOutAccount(admin, userId);
  const { error } = await admin
    .from("email_contacts")
    .update({ unsubscribed_at: now.toISOString() })
    .eq("user_id", userId);
  if (error && !isMissingTableError(error)) throw error;
}
