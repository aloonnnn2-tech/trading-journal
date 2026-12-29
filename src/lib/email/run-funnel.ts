import type { SupabaseClient, User } from "@supabase/supabase-js";
import { accountGroup, maskEmail } from "@/lib/accounts/classify";
import { fetchAllRows } from "@/lib/supabase/fetch-all";
import { hasNoDollar } from "@/lib/trades/lots";
import { abandonmentEmail, pickAbandonment, type AbandonmentKey, type JournalState } from "./abandonment";
import { isStats, isTip } from "./campaign";
import { comebackEmail, pickComeback } from "./comeback";
import { DAILY_CAP, sendOnce, sentLastDay } from "./contact-send";
import type { ContactSource, EmailContent } from "./message";
import { readOnboardingState } from "./onboarding";
import { COLD_AFTER_MS, lastEngagedAt, segmentOf, type Segment, type SendMark } from "./segment";
import type { FunnelSender } from "./send";
import { loadStats, newThisWeek, pickStats, statsEmail, type StatsKey } from "./stats";
import { pickTip, TIP_KEYS, tipEmail, type TipKey } from "./tips";
import { pickWelcome, welcomeEmail, type WelcomeKey } from "./welcome";

/** Each send is two or three calls to the Gmail script, a few seconds in all,
 *  and the function that calls this gives up after 25. The rest go next hour. */
export const MAX_SENDS_PER_RUN = 5;
const TIME_BUDGET_MS = 14_000;
/** Nobody gets two emails from us within a day. */
const MIN_GAP_MS = 24 * 3600_000;

/** Most important first: when two are due, the other waits a day. */
const PRIORITY: string[] = ["report-ready", "welcome-0", "trades-away", "welcome-2", "welcome-4", "log-one-trade", "stats", ...TIP_KEYS, "comeback"];
const rank = (key: EmailKey) => PRIORITY.indexOf(isStats(key) ? "stats" : key);
/** Hours (UTC) that are daytime in both Europe and the US. Only the first
 *  welcome, which someone is waiting for, goes out at any hour. */
const DAYTIME = { from: 13, until: 21 };

export type EmailKey = AbandonmentKey | WelcomeKey | "comeback" | TipKey | StatsKey;
export type Part = "abandonment" | "welcome" | "popup" | "comeback" | "tips" | "stats";
/** The parts that send email from here. */
export const SENDING_PARTS: Part[] = ["abandonment", "welcome", "comeback", "tips", "stats"];
/** These are marketing, which US law wants a postal address in. Until there is
 *  one (EMAIL_POSTAL_ADDRESS), they stay off whatever their switch says. */
export const NEED_ADDRESS: Part[] = ["comeback", "tips", "stats"];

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
  created_at: string;
  unsubscribed_at: string | null;
  bounced_at: string | null;
  winback_sent_at: string | null;
  segment: Segment;
}

const CONTACT_COLUMNS =
  "id, user_id, email, source, created_at, unsubscribed_at, bounced_at, winback_sent_at, segment";

interface TradeRow {
  user_id: string;
  ticker: string | null;
  status: string;
  mode: string;
  exit_date: string | null;
  dollar_pl: number | null;
  created_at: string;
}

/** `user` is null for someone who only asked for the checklist. */
export type DueEmail = { key: EmailKey; email: string } & (
  | { user: User; contact: ContactRow | null; journal: JournalState }
  | { user: null; contact: ContactRow; journal: null }
);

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

/** The trades the pattern report rests on (pattern-report/queries.ts). */
function countedClosed(trades: TradeRow[]): TradeRow[] {
  return trades.filter((t) => t.mode !== "investment" && t.status === "closed" && t.exit_date !== null && t.dollar_pl !== null);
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
  const closed = countedClosed(trades).length;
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

export interface FunnelReview {
  /** Who is due which email right now, most important first. */
  due: DueEmail[];
  /** Contacts whose stored segment is out of date, by the one they belong in. */
  moved: Record<Segment, string[]>;
  /** Everyone who may be emailed, whether or not they are a contact yet. */
  counts: Record<Segment, number>;
}

/** Everyone's segment, and who is due what from the given parts. Reads only. */
export async function reviewFunnel(admin: SupabaseClient, now: Date, parts: ReadonlySet<Part>): Promise<FunnelReview> {
  const daytime = now.getUTCHours() >= DAYTIME.from && now.getUTCHours() < DAYTIME.until;
  const activeSince = new Date(now.getTime() - COLD_AFTER_MS).toISOString();
  type Settings = { user_id: string; excluded_from_analytics: boolean | null; pattern_report_seen_at: string | null };
  type Session = { user_id: string; last_seen_at: string };
  type Send = SendMark & { contact_id: string };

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
      admin.from("email_contacts").select(CONTACT_COLUMNS).order("id").range(a, b),
    ),
    fetchAllRows<Send>((a, b) =>
      admin.from("email_sends").select("contact_id, email_key, created_at, opened_at, clicked_at").order("id").range(a, b),
    ),
  ]);

  const settingsOf = new Map(settings.map((s) => [s.user_id, s]));
  const tradesOf = Map.groupBy(trades, (t) => t.user_id);
  const seenOf = new Map<string, string>();
  for (const s of sessions) seenOf.set(s.user_id, latest(s.last_seen_at, seenOf.get(s.user_id)));
  const contactByUser = new Map(contacts.filter((c) => c.user_id).map((c) => [c.user_id, c]));
  const contactByEmail = new Map(contacts.map((c) => [c.email, c]));
  const sendsOf = Map.groupBy(sends, (s) => s.contact_id);

  /** The first of these that is allowed now, unsent and not too soon. */
  const choose = (candidates: (EmailKey | null)[], sent: ReadonlySet<string>, sentAt: (string | null | undefined)[]) => {
    if (sentAt.some((at) => at && now.getTime() - Date.parse(at) < MIN_GAP_MS)) return null;
    const open = candidates.filter((k): k is EmailKey => k !== null && !sent.has(k) && (daytime || k === "welcome-0"));
    return open.sort((a, b) => rank(a) - rank(b))[0] ?? null;
  };

  const due: DueEmail[] = [];
  const moved: FunnelReview["moved"] = { engaged: [], cold: [] };
  const counts: FunnelReview["counts"] = { engaged: 0, cold: 0 };
  const place = (contact: ContactRow | null, lastEngaged: string): Segment => {
    const segment = segmentOf(lastEngaged, now);
    counts[segment]++;
    if (contact && contact.segment !== segment) moved[segment].push(contact.id);
    return segment;
  };
  const accountEmails = new Set<string>();
  for (const user of users) {
    if (!user.email || !user.email_confirmed_at) continue;
    accountEmails.add(user.email.toLowerCase());
    const group = accountGroup(user.email);
    if (group === "keep" || group === "test" || settingsOf.get(user.id)?.excluded_from_analytics) continue;
    const onboarding = readOnboardingState(user.app_metadata);
    if (onboarding.optedOut) continue;

    const contact = contactByUser.get(user.id) ?? contactByEmail.get(user.email.toLowerCase()) ?? null;
    if (contact?.unsubscribed_at || contact?.bounced_at) continue;

    const mine = contact ? (sendsOf.get(contact.id) ?? []) : [];
    const inApp = journalOf(
      user,
      tradesOf.get(user.id) ?? [],
      seenOf.get(user.id),
      Boolean(settingsOf.get(user.id)?.pattern_report_seen_at),
    );
    const journal = { ...inApp, lastActiveAt: lastEngagedAt(inApp.lastActiveAt, mine) };
    const segment = place(contact, journal.lastActiveAt);
    const sent = new Set(mine.map((s) => s.email_key));
    // The welcome from before the funnel: they carry on from day 2.
    if (onboarding.welcomeSentAt) sent.add("welcome-0");
    const weekly = { segment, startedAt: user.email_confirmed_at, sends: mine };
    const fresh = newThisWeek(countedClosed(tradesOf.get(user.id) ?? []), now);
    const stats = parts.has("stats") ? pickStats({ ...weekly, closed: journal.closed, fresh }, now) : null;
    const key = choose(
      [
        parts.has("abandonment") ? pickAbandonment(journal, now) : null,
        parts.has("welcome") ? pickWelcome({ startedAt: user.email_confirmed_at, sent, closed: journal.closed }, now) : null,
        parts.has("comeback") ? pickComeback(segment, contact?.winback_sent_at) : null,
        // Their own numbers instead of the tip, never both.
        stats ?? (parts.has("tips") ? pickTip(weekly, now) : null),
      ],
      sent,
      [...mine.map((s) => s.created_at), onboarding.welcomeSentAt, onboarding.nudgeSentAt],
    );
    if (key) due.push({ user, contact, email: user.email.toLowerCase(), key, journal });
  }

  // Asked for the checklist and has no account (yet).
  for (const contact of contacts) {
    if (contact.user_id || accountEmails.has(contact.email) || contact.unsubscribed_at || contact.bounced_at) continue;
    const mine = sendsOf.get(contact.id) ?? [];
    const sent = new Set(mine.map((s) => s.email_key));
    const segment = place(contact, lastEngagedAt(contact.created_at, mine));
    const key = choose(
      [
        parts.has("welcome") ? pickWelcome({ startedAt: contact.created_at, sent, closed: 0 }, now) : null,
        parts.has("comeback") ? pickComeback(segment, contact.winback_sent_at) : null,
      ],
      sent,
      mine.map((s) => s.created_at),
    );
    if (key) due.push({ user: null, contact, email: contact.email, key, journal: null });
  }
  due.sort((a, b) => rank(a.key) - rank(b.key));
  return { due, moved, counts };
}

/** Writes down who changed segment. The run itself never reads it back: it is
 *  for looking at in the table. */
async function saveSegments(admin: SupabaseClient, moved: FunnelReview["moved"], now: Date): Promise<void> {
  for (const segment of ["engaged", "cold"] as const) {
    for (let i = 0; i < moved[segment].length; i += 100) {
      const { error } = await admin
        .from("email_contacts")
        .update({ segment, segment_at: now.toISOString() })
        .in("id", moved[segment].slice(i, i + 100));
      if (error) throw error;
    }
  }
}

function partOf(key: EmailKey): Part {
  if (isTip(key)) return "tips";
  if (isStats(key)) return "stats";
  if (key === "comeback") return "comeback";
  return key.startsWith("welcome-") ? "welcome" : "abandonment";
}

/** Null: there is nothing to say after all. */
async function contentOf(admin: SupabaseClient, { key, journal, user }: DueEmail, now: Date): Promise<EmailContent | null> {
  if (isStats(key)) {
    const stats = user && (await loadStats(admin, user.id, now));
    return stats && statsEmail(stats);
  }
  if (isTip(key)) return tipEmail(key);
  switch (key) {
    case "welcome-0":
    case "welcome-2":
    case "welcome-4":
      return welcomeEmail(key, journal && journal.ownTrades);
    case "comeback":
      return comebackEmail(journal);
    default:
      if (!journal) throw new Error(`${key} needs an account`);
      return abandonmentEmail(key, journal);
  }
}

/** This person's contact row: linked to an earlier checklist one, or new. */
async function ensureContact(admin: SupabaseClient, { user, contact, email }: DueEmail): Promise<ContactRow> {
  if (!user) return contact;
  if (contact && contact.user_id === user.id && contact.email === email) return contact;
  const { data, error } = await (contact
    ? admin.from("email_contacts").update({ user_id: user.id, email }).eq("id", contact.id)
    : admin.from("email_contacts").insert({ user_id: user.id, email, source: "signup" })
  )
    .select(CONTACT_COLUMNS)
    .single();
  if (error) throw error;
  return data as ContactRow;
}

export interface FunnelRunResult {
  /** Why nothing was tried, when that is so. */
  skipped?: "switched off" | "no postal address" | "sender not configured" | "daily limit";
  due: number;
  sent: Partial<Record<EmailKey, number>>;
  /** Found in the mailbox to be undeliverable, and never tried again. */
  bounced: number;
  /** Left out of the comeback email: they already got the one sent by hand. */
  wonBackByHand: number;
  /** Contact ids only: this goes to the function log. */
  failures: string[];
}

export async function runFunnel({
  admin,
  getSender,
  secret,
  now,
  postalAddress,
}: {
  admin: SupabaseClient;
  /** Asked for only once there is something to send. */
  getSender: () => Promise<FunnelSender | null>;
  secret: string;
  now: Date;
  postalAddress?: string;
}): Promise<FunnelRunResult> {
  const result: FunnelRunResult = { due: 0, sent: {}, bounced: 0, wonBackByHand: 0, failures: [] };
  const parts = await enabledParts(admin);
  if (!SENDING_PARTS.some((p) => parts.has(p))) return { ...result, skipped: "switched off" };
  if (!postalAddress) for (const p of NEED_ADDRESS) parts.delete(p);
  if (!SENDING_PARTS.some((p) => parts.has(p))) return { ...result, skipped: "no postal address" };

  const started = Date.now();
  const { due, moved } = await reviewFunnel(admin, now, parts);
  await saveSegments(admin, moved, now);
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
      result.failures.push(`account ${item.user?.id}: ${(err as { code?: string }).code ?? "contact failed"}`);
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
    if (item.key === "comeback" && known.winback) {
      result.wonBackByHand++;
      continue;
    }

    const content = await contentOf(admin, item, now);
    if (!content) continue;
    const outcome = await sendOnce(
      { admin, send: sender.send, secret, now, postalAddress: NEED_ADDRESS.includes(partOf(item.key)) ? postalAddress : undefined },
      contact,
      item.key,
      content,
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
    ({ email, key, journal }) =>
      `${maskEmail(email)}  ${key}  ` +
      (journal
        ? `(${journal.closed} closed, ${journal.open} open, ${journal.pending} pending, ${journal.leftOut} not counted)`
        : "(checklist, no account)"),
  );
}
