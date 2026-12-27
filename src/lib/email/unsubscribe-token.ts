import { createHmac, timingSafeEqual } from "node:crypto";
import { SITE_URL } from "@/lib/site";

/**
 * The unsubscribe link in onboarding emails: /unsubscribe?u=<user id>&t=<token>.
 * The token is an HMAC of the user id, so a link opts out only the account it
 * was sent to and cannot be made up for anyone else. Keyed off CRON_SECRET
 * (already set wherever the sender runs) with its own label, so the token
 * says nothing about the secret and cannot be reused elsewhere.
 */
function hmac(label: string, secret: string): string {
  return createHmac("sha256", secret).update(label).digest("base64url");
}

function matches(token: string, expected: string): boolean {
  const a = Buffer.from(token);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

function tokenFor(userId: string, secret: string): string {
  return hmac(`unsubscribe-onboarding:${userId}`, secret);
}

export function unsubscribeToken(userId: string, secret: string): string {
  return tokenFor(userId, secret);
}

export function verifyUnsubscribeToken(userId: string, token: string, secret: string): boolean {
  if (!userId || !token || !secret) return false;
  return matches(token, tokenFor(userId, secret));
}

export function unsubscribeUrl(userId: string, secret: string): string {
  const q = new URLSearchParams({ u: userId, t: tokenFor(userId, secret) });
  return `${SITE_URL}/unsubscribe?${q.toString()}`;
}

/** Where the mailbox's one-click "Unsubscribe" button posts (RFC 8058). */
export function oneClickUnsubscribeUrl(userId: string, secret: string): string {
  const q = new URLSearchParams({ u: userId, t: tokenFor(userId, secret) });
  return `${SITE_URL}/api/email/unsubscribe?${q.toString()}`;
}

/**
 * The same for the email funnel (0086), where the person may have no account:
 * /unsubscribe?c=<contact id>&t=<token>. A label of its own, so neither kind
 * of token works as the other.
 */
function contactQuery(contactId: string, secret: string): string {
  return new URLSearchParams({ c: contactId, t: hmac(`unsubscribe-contact:${contactId}`, secret) }).toString();
}

export function verifyContactToken(contactId: string, token: string, secret: string): boolean {
  if (!contactId || !token || !secret) return false;
  return matches(token, hmac(`unsubscribe-contact:${contactId}`, secret));
}

export function contactUnsubscribeUrl(contactId: string, secret: string): string {
  return `${SITE_URL}/unsubscribe?${contactQuery(contactId, secret)}`;
}

export function oneClickContactUnsubscribeUrl(contactId: string, secret: string): string {
  return `${SITE_URL}/api/email/unsubscribe?${contactQuery(contactId, secret)}`;
}
