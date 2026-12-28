import type { SupabaseClient, User } from "@supabase/supabase-js";
import { accountGroup, maskEmail } from "@/lib/accounts/classify";
import { fetchAllRows } from "@/lib/supabase/fetch-all";
import { hasNoDollar } from "@/lib/trades/lots";
import { ACTIVE_WITHIN_MS, abandonmentEmail, pickAbandonment, type AbandonmentKey, type JournalState } from "./abandonment";
import { DAILY_CAP, sendOnce, sentLastDay } from "./contact-send";
import type { ContactSource } from "./message";
import { readOnboardingState } from "./onboarding";
import type { FunnelSender } from "./send";

/** Each send is two or three calls to the Gmail script, a few seconds in all,
 *  and the function that calls this gives up after 25. The rest go next hour. */
export const MAX_SENDS_PER_RUN = 5;
const TIME_BUDGET_MS = 14_000;
/** Nobody gets two emails from us within a day. */
const MIN_GAP_MS = 24 * 3600_000;

const PRIORITY: AbandonmentKey[] = ["report-ready", "trades-away", "log-one-trade"];

export type Part = "abandonment" | "welcome" | "popup" | "comeback" | "tips" | "stats";

/** The parts switched on in email_settings (0086). Throws if it can't tell. */
export async function enabledParts(admin: SupabaseClient): Promise<Set<Part>> {
  const { data, error } = await admin.from("email_settings").select("part").eq("enabled", true);
  if (error) throw error;
  return new Set((data ?? []).map((r) => r.part as Part));
}

interface ContactRow {
  id: string;
  user_id: string | null;
  email: string;
  source: ContactSource;
  unsubscribed_at: string | null;
  bounced_at: string | null;
}

interface TradeRow {
  user_id: string;
  ticker: string | null;
  status: string;
  mode: string;
  exit_date: string | null;
  dollar_pl: number | null;
  created_at: string;
}

export interface DueEmail {
  user: User;
  contact: ContactRow | null;
  key: AbandonmentKey;
  journal: JournalState;
}

async function listAllUsers(admin: SupabaseClient): Promise<User[]> {
  const users: User[] = [];
  for (let page = 1; ; page++) {
    const { data, error } = await admin.auth.admin.listUsers({ page, perPage: 1000 });
    if (error) throw error;
    users.push(...data.users);
    if (data.users.length < 1000) return users;
  }
}

function latest(...dates: (string | null | undefined)[]): string {
  return dates.filter((d): d is string => Boolean(d)).reduce((a, b) => (Date.parse(b) > Date.parse(a) ? b : a));
}

/** Counted as src/lib/pattern-report/progress.ts counts, so an email and the
 *  bar in the app never disagree. */
export function journalOf(
  user: Pick<User, "created_at" | "last_sign_in_at" | "app_metadata">,
  trades: TradeRow[],
  lastSeen: string | undefined,
  reportSeen: boolean,
): JournalState {
  const counted = trades.filter((t) => t.mode !== "investment");
  const allClosed = counted.filter((t) => t.status === "closed");
  const closed = allClosed.filter((t) => t.exit_date !== null && t.dollar_pl !== null).length;
  const noDollar = allClosed.filter((t) => t.dollar_pl === null && hasNoDollar(t.ticker)).length;
  const lastTradeAt = trades.length > 0 ? latest(...trades.map((t) => t.created_at)) : null;
  return {
    signedUpAt: user.created_at,
    lastActiveAt: latest(user.created_at, user.last_sign_in_at, lastSeen, lastTradeAt),
    ownTrades: trades.length,
    lastTradeAt,
    closed,
    open: counted.filter((t) => t.status === "open").length,
    leftOut: Math.max(0, allClosed.length - closed - noDollar),
    noDollar,
    pending: counted.filter((t) => t.status === "pending").length,
    reportSeen,
    nudgedBefore: Boolean(readOnboardingState(user.app_metadata).nudgeSentAt),
  };
}

/** Who is due which email right now. Reads only. */
export async function findDue(admin: SupabaseClient, now: Date): Promise<DueEmail[]> {
  const activeSince = new Date(now.getTime() - ACTIVE_WITHIN_MS).toISOString();
  type Settings = { user_id: string; excluded_from_analytics: boolean | null; pattern_report_seen_at: string | null };
  type Session = { user_id: string; last_seen_at: string };
  type Send = { contact_id: string; email_key: string; created_at: string };

  const [users, settings, trades, sessions, contacts, sends] = await Promise.all([
    listAllUsers(admin),
    fetchAllRows<Settings>((a, b) =>
      admin.from("user_settings").select("user_id, excluded_from_analytics, pattern_report_seen_at").order("user_id").range(a, b),
    ),
    fetchAllRows<TradeRow>((a, b) =>
      admin
        .from("trades")
        .select("user_id, ticker, status, mode, exit_date, dollar_pl, created_at")
        .eq("is_demo", false)
        .order("id")
        .range(a, b),
    ),
    fetchAllRows<Session>((a, b) =>
      admin
        .from("analytics_sessions")
        .select("user_id, last_seen_at")
        .gte("last_seen_at", activeSince)
        .order("id")
        .range(a, b),
    ),
    fetchAllRows<ContactRow>((a, b) =>
      admin.from("email_contacts").select("id, user_id, email, source, unsubscribed_at, bounced_at").order("id").range(a, b),
    ),
    fetchAllRows<Send>((a, b) =>
      admin.from("email_sends").select("contact_id, email_key, created_at").order("id").range(a, b),
    ),
  ]);

  const settingsOf = new Map(settings.map((s) => [s.user_id, s]));
  const tradesOf = Map.groupBy(trades, (t) => t.user_id);
  const seenOf = new Map<string, string>();
  for (const s of sessions) seenOf.set(s.user_id, latest(s.last_seen_at, seenOf.get(s.user_id)));
  const contactByUser = new Map(contacts.filter((c) => c.user_id).map((c) => [c.user_id, c]));
  const contactByEmail = new Map(contacts.map((c) => [c.email, c]));
  const sendsOf = Map.groupBy(sends, (s) => s.contact_id);

  const due: DueEmail[] = [];
  for (const user of users) {
    if (!user.email || !user.email_confirmed_at) continue;
    const group = accountGroup(user.email);
    if (group === "keep" || group === "test" || settingsOf.get(user.id)?.excluded_from_analytics) continue;
    const onboarding = readOnboardingState(user.app_metadata);
    if (onboarding.optedOut) continue;

    const contact = contactByUser.get(user.id) ?? contactByEmail.get(user.email.toLowerCase()) ?? null;
    if (contact?.unsubscribed_at || contact?.bounced_at) continue;

    const journal = journalOf(
      user,
      tradesOf.get(user.id) ?? [],
      seenOf.get(user.id),
      Boolean(settingsOf.get(user.id)?.pattern_report_seen_at),
    );
    const key = pickAbandonment(journal, now);
    if (!key) continue;

    const mine = contact ? (sendsOf.get(contact.id) ?? []) : [];
    if (mine.some((s) => s.email_key === key)) continue;
    const recent = [...mine.map((s) => s.created_at), onboarding.welcomeSentAt, onboarding.nudgeSentAt];
    if (recent.some((at) => at && now.getTime() - Date.parse(at) < MIN_GAP_MS)) continue;

    due.push({ user, contact, key, journal });
  }
  return due.sort((a, b) => PRIORITY.indexOf(a.key) - PRIORITY.indexOf(b.key));
}

/** This account's contact row: linked to an earlier checklist one, or new. */
async function ensureContact(admin: SupabaseClient, { user, contact }: DueEmail): Promise<ContactRow> {
  const email = user.email!.toLowerCase();
  if (contact && contact.user_id === user.id && contact.email === email) return contact;
  const { data, error } = await (contact
    ? admin.from("email_contacts").update({ user_id: user.id, email }).eq("id", contact.id)
    : admin.from("email_contacts").insert({ user_id: user.id, email, source: "signup" })
  )
    .select("id, user_id, email, source, unsubscribed_at, bounced_at")
    .single();
  if (error) throw error;
  return data as ContactRow;
}

export interface FunnelRunResult {
  /** Why nothing was tried, when that is so. */
  skipped?: "switched off" | "sender not configured" | "daily limit";
  due: number;
  sent: Partial<Record<AbandonmentKey, number>>;
  /** Found in the mailbox to be undeliverable, and never tried again. */
  bounced: number;
  /** Contact ids only: this goes to the function log. */
  failures: string[];
}

export async function runFunnel({
  admin,
  getSender,
  secret,
  now,
}: {
  admin: SupabaseClient;
  /** Asked for only once there is something to send. */
  getSender: () => Promise<FunnelSender | null>;
  secret: string;
  now: Date;
}): Promise<FunnelRunResult> {
  const result: FunnelRunResult = { due: 0, sent: {}, bounced: 0, failures: [] };
  if (!(await enabledParts(admin)).has("abandonment")) return { ...result, skipped: "switched off" };

  const started = Date.now();
  const due = await findDue(admin, now);
  result.due = due.length;
  if (due.length === 0) return result;

  const room = Math.min(MAX_SENDS_PER_RUN, DAILY_CAP - (await sentLastDay(admin, now)));
  if (room <= 0) return { ...result, skipped: "daily limit" };
  const sender = await getSender();
  if (!sender) return { ...result, skipped: "sender not configured" };

  for (const item of due.slice(0, room)) {
    if (Date.now() - started > TIME_BUDGET_MS) break;
    let contact: ContactRow;
    try {
      contact = await ensureContact(admin, item);
    } catch (err) {
      result.failures.push(`account ${item.user.id}: ${(err as { code?: string }).code ?? "contact failed"}`);
      continue;
    }

    // The mailbox knows two things the database doesn't: who got the win-back
    // email sent by hand, and which addresses bounced.
    const known = await sender.check(contact.email);
    const patch = {
      ...(known.winback && { winback_sent_at: now.toISOString() }),
      ...(known.bounced && { bounced_at: now.toISOString() }),
    };
    if (Object.keys(patch).length > 0) {
      const { error } = await admin.from("email_contacts").update(patch).eq("id", contact.id);
      if (error) throw error;
    }
    if (known.bounced) {
      result.bounced++;
      continue;
    }

    const outcome = await sendOnce(
      { admin, send: sender.send, secret, now },
      contact,
      item.key,
      abandonmentEmail(item.key, item.journal),
    );
    if (outcome === "sent") result.sent[item.key] = (result.sent[item.key] ?? 0) + 1;
    if (outcome === "refused" || outcome === "unknown") {
      // Whatever is wrong is likely wrong for the next person too.
      result.failures.push(`contact ${contact.id}: ${item.key} ${outcome}`);
      break;
    }
  }
  return result;
}

/** One line per email due, with the address masked. */
export function describeDue(due: DueEmail[]): string[] {
  return due.map(
    ({ user, key, journal }) =>
      `${maskEmail(user.email)}  ${key}  (${journal.closed} closed, ${journal.open} open, ${journal.pending} pending, ${journal.leftOut} not counted)`,
  );
}
