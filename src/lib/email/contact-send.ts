import type { SupabaseClient } from "@supabase/supabase-js";
import { renderEmail, type ContactSource, type EmailContent } from "./message";
import { SendRefused, type SendMail } from "./send";
import { clickUrl, openUrl } from "./tracking";
import { contactUnsubscribeUrl, oneClickContactUnsubscribeUrl } from "./unsubscribe-token";

/**
 * Gmail lets this account mail 100 people a day. The rest is left for
 * hand-written email and the account-deletion links.
 */
export const DAILY_CAP = 80;

/** Postgres: this contact already has a row for this email. */
const UNIQUE_VIOLATION = "23505";

export interface Contact {
  id: string;
  email: string;
  source: ContactSource;
}

export type SendOutcome =
  | "sent"
  /** This contact already got this email (or may have). */
  | "already"
  /** Unsubscribed, bounced or deleted since the run started. */
  | "stopped"
  /** The sender said no, so nothing went out and a later run may retry. */
  | "refused"
  /** No clear answer: it may have gone out, so it is never tried again. */
  | "unknown";

/** Emails started in the last 24 hours, whatever became of them. */
export async function sentLastDay(admin: SupabaseClient, now: Date): Promise<number> {
  const since = new Date(now.getTime() - 24 * 3600_000).toISOString();
  const { count, error } = await admin
    .from("email_sends")
    .select("id", { count: "exact", head: true })
    .gte("created_at", since);
  if (error) throw error;
  // A count that can't be read must not look like "nothing sent yet".
  if (count === null) throw new Error("email_sends could not be counted");
  return count;
}

/**
 * Sends one email to one contact, at most once ever. The row in email_sends
 * is written BEFORE the email goes out, and its unique constraint refuses a
 * second one, so neither a crash nor two runs at once can send it twice.
 */
export async function sendOnce(
  {
    admin,
    send,
    secret,
    now,
    postalAddress,
  }: { admin: SupabaseClient; send: SendMail; secret: string; now: Date; postalAddress?: string },
  contact: Contact,
  emailKey: string,
  content: EmailContent,
): Promise<SendOutcome> {
  // Re-read right before sending: someone may have unsubscribed a minute ago.
  const fresh = await admin
    .from("email_contacts")
    .select("unsubscribed_at, bounced_at")
    .eq("id", contact.id)
    .maybeSingle();
  if (fresh.error) throw fresh.error;
  if (!fresh.data || fresh.data.unsubscribed_at || fresh.data.bounced_at) return "stopped";

  const claim = await admin
    .from("email_sends")
    .insert({ contact_id: contact.id, email_key: emailKey, created_at: now.toISOString() })
    .select("id")
    .single();
  if (claim.error) {
    if (claim.error.code === UNIQUE_VIOLATION) return "already";
    throw claim.error;
  }
  const row = claim.data.id as string;

  const button = { ...content.button, url: clickUrl(row, content.button.url, secret) };
  const mail = renderEmail({ ...content, button }, {
    unsubscribeUrl: contactUnsubscribeUrl(contact.id, secret),
    source: contact.source,
    openUrl: openUrl(row, secret),
    postalAddress,
  });
  try {
    await send({
      to: contact.email,
      ...mail,
      headers: {
        "List-Unsubscribe": `<${oneClickContactUnsubscribeUrl(contact.id, secret)}>`,
        "List-Unsubscribe-Post": "List-Unsubscribe=One-Click",
      },
    });
  } catch (err) {
    if (err instanceof SendRefused) {
      // Certain it didn't go out: free the slot. If this delete fails the
      // row stays, which means one email too few, never one too many.
      await admin.from("email_sends").delete().eq("id", row);
      return "refused";
    }
    await admin.from("email_sends").update({ status: "unknown" }).eq("id", row);
    return "unknown";
  }
  await admin.from("email_sends").update({ status: "sent", sent_at: new Date().toISOString() }).eq("id", row);
  return "sent";
}
