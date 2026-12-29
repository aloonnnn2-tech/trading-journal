import { SITE_URL } from "@/lib/site";
import { hmac, matches } from "./signature";

/**
 * How we learn that an email was opened or its button used: a 1x1 picture and
 * a link that passes through us. Both carry the id of the email_sends row and
 * a token, so nobody can mark someone else's email, and the click link can
 * only lead to the page it was made for, never to another site.
 */
const openLabel = (sendId: string) => `email-open:${sendId}`;
const clickLabel = (sendId: string, path: string) => `email-click:${sendId}:${path}`;

export function openUrl(sendId: string, secret: string): string {
  return `${SITE_URL}/api/email/open?${new URLSearchParams({ s: sendId, t: hmac(openLabel(sendId), secret) })}`;
}

/** The button's link. Anything that isn't one of our own pages is left alone. */
export function clickUrl(sendId: string, url: string, secret: string): string {
  if (!url.startsWith(`${SITE_URL}/`)) return url;
  const to = url.slice(SITE_URL.length);
  return `${SITE_URL}/api/email/click?${new URLSearchParams({ s: sendId, to, t: hmac(clickLabel(sendId, to), secret) })}`;
}

export function verifyOpen(sendId: string, token: string, secret: string): boolean {
  return Boolean(sendId && token && secret) && matches(token, hmac(openLabel(sendId), secret));
}

export function verifyClick(sendId: string, path: string, token: string, secret: string): boolean {
  return Boolean(sendId && path && token && secret) && matches(token, hmac(clickLabel(sendId, path), secret));
}
