import { serverSecret } from "@/lib/server-env";
import { HELP_EMAIL } from "@/lib/help/config";

/**
 * Sends mail from the Trading Lenz Gmail account itself, through a Google
 * Apps Script web app that account owns (scripts/gmail-sender.gs). Mail
 * genuinely comes from tradinglenz@gmail.com: no app password (Google blocks
 * those on this account) and no third-party sender, which would need a
 * domain of our own. A personal account may send to 100 recipients a day.
 *
 * Netlify environment variables:
 *   GMAIL_SCRIPT_URL     the web app's /exec URL (Deploy -> Manage deployments)
 *   GMAIL_SCRIPT_SECRET  the same value as the script's SECRET property
 *
 * Unset means "not configured": the caller runs as a dry run.
 */
export interface OutgoingMail {
  to: string;
  subject: string;
  text: string;
  /** The HTML version. Without it the email is plain text only. */
  html?: string;
  /** The script passes on only the List-Unsubscribe ones. */
  headers?: Record<string, string>;
}

export type SendMail = (mail: OutgoingMail) => Promise<void>;

/** The only address funnel email may come from. */
export const SENDER_EMAIL = HELP_EMAIL;

/** The script answered that it did NOT send. Any other error leaves it open. */
export class SendRefused extends Error {}

interface ScriptReply {
  ok?: boolean;
  error?: string;
  /** With ok:false: Gmail failed part way, so the email may have gone out. */
  unsure?: boolean;
  from?: string;
  remaining?: number;
  oneClick?: boolean;
  winback?: boolean;
  bounced?: boolean;
}

type Call = (payload: Record<string, unknown>) => Promise<ScriptReply>;

function scriptCaller(fetchImpl: typeof fetch): Call | null {
  const url = serverSecret("GMAIL_SCRIPT_URL");
  const secret = serverSecret("GMAIL_SCRIPT_SECRET");
  if (!url || !secret) return null;

  return async (payload) => {
    // Apps Script answers a POST with a redirect to the output; fetch follows it.
    const res = await fetchImpl(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ secret, ...payload }),
      redirect: "follow",
      signal: AbortSignal.timeout(20_000),
    });
    const raw = await res.text().catch(() => "");
    let parsed: ScriptReply;
    try {
      parsed = JSON.parse(raw) as ScriptReply;
    } catch {
      // An HTML page instead of JSON: usually the deployment isn't shared
      // with "Anyone", so Google shows a sign-in page.
      throw new Error(`Gmail script ${res.status}: ${raw.slice(0, 120)}`);
    }
    if (parsed.ok === true && res.ok) return parsed;
    const message = `Gmail script ${res.status}: ${parsed.error ?? "refused"}`;
    throw parsed.ok === false && !parsed.unsure ? new SendRefused(message) : new Error(message);
  };
}

export function emailSender(fetchImpl: typeof fetch = fetch): SendMail | null {
  const call = scriptCaller(fetchImpl);
  if (!call) return null;
  return async ({ to, subject, text, html, headers }) => {
    await call({ to, subject, text, html, headers });
  };
}

/** What the script knows about one address, from the mailbox itself. */
export type CheckAddress = (to: string) => Promise<{ winback: boolean; bounced: boolean }>;

export interface FunnelSender {
  send: SendMail;
  check: CheckAddress;
  /** Recipients Gmail still allows today. */
  remaining: number;
  /** The mail app's own Unsubscribe button works (needs the Gmail API service). */
  oneClick: boolean;
}

/**
 * The sender for funnel emails, checked before anything is sent: the script
 * must answer, be the current version, and belong to the Trading Lenz Gmail.
 * Throws otherwise, so a run stops before it has touched anyone. Null when
 * the environment variables aren't set.
 */
export async function funnelSender(fetchImpl: typeof fetch = fetch): Promise<FunnelSender | null> {
  const call = scriptCaller(fetchImpl);
  const send = emailSender(fetchImpl);
  if (!call || !send) return null;
  const status = await call({ action: "status" });
  if (status.from?.toLowerCase() !== SENDER_EMAIL) {
    throw new Error("The Gmail script does not send from the Trading Lenz account; nothing was sent.");
  }
  return {
    send,
    check: async (to) => {
      const r = await call({ action: "check", to });
      return { winback: r.winback === true, bounced: r.bounced === true };
    },
    remaining: Math.max(0, status.remaining ?? 0),
    oneClick: status.oneClick === true,
  };
}
