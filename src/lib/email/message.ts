import { SITE_NAME } from "@/lib/site";

/**
 * Turns an email's content into the plain-text and HTML versions that are
 * sent together. Every funnel email goes through here, so each one is signed
 * "Trading Lenz" and carries its unsubscribe link without having to remember.
 */
export interface EmailContent {
  subject: string;
  /** Paragraphs before the button. Plain text: escaped for the HTML version. */
  before: string[];
  button: { label: string; url: string };
  /** Paragraphs after the button. */
  after?: string[];
}

/** Why this person gets email from us, said in the footer. */
export type ContactSource = "signup" | "checklist";

const REASON: Record<ContactSource, string> = {
  signup: "You're getting this because you signed up for Trading Lenz.",
  checklist: "You're getting this because you asked for the stop-loss checklist.",
};

export function escapeHtml(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export function renderEmail(
  content: EmailContent,
  {
    unsubscribeUrl,
    source,
    openUrl,
    postalAddress,
  }: {
    unsubscribeUrl: string;
    source: ContactSource;
    openUrl?: string;
    /** Marketing email must show one (US law). One line. */
    postalAddress?: string;
  },
): { subject: string; text: string; html: string } {
  const { subject, before, button, after = [] } = content;

  const text = [
    ...before,
    `${button.label}:\n${button.url}`,
    ...after,
    SITE_NAME,
    `--\n${REASON[source]}\nUnsubscribe: ${unsubscribeUrl}${postalAddress ? `\n${SITE_NAME}, ${postalAddress}` : ""}`,
  ].join("\n\n");

  // Tables and inline styles: mail apps ignore most other CSS.
  const p = (s: string) => `<p style="margin:0 0 16px">${escapeHtml(s)}</p>`;
  const html =
    `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8">` +
    `<meta name="viewport" content="width=device-width"><title>${escapeHtml(subject)}</title></head>` +
    `<body style="margin:0;padding:0;background:#ffffff">` +
    `<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:32px 20px">` +
    `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:520px"><tr>` +
    `<td style="font:16px/1.55 -apple-system,'Segoe UI',Roboto,Arial,sans-serif;color:#18181b;text-align:left">` +
    before.map(p).join("") +
    `<table role="presentation" cellpadding="0" cellspacing="0" style="margin:8px 0 24px"><tr>` +
    `<td style="background:#18181b;border-radius:8px"><a href="${escapeHtml(button.url)}" ` +
    `style="display:inline-block;padding:12px 22px;color:#ffffff;font-weight:600;text-decoration:none">` +
    `${escapeHtml(button.label)}</a></td></tr></table>` +
    after.map(p).join("") +
    p(SITE_NAME) +
    `<p style="margin:32px 0 0;padding-top:16px;border-top:1px solid #e4e4e7;font-size:12px;color:#71717a">` +
    `${escapeHtml(REASON[source])} ` +
    `<a href="${escapeHtml(unsubscribeUrl)}" style="color:#71717a;text-decoration:underline">Unsubscribe</a>` +
    (postalAddress ? `<br>${escapeHtml(`${SITE_NAME}, ${postalAddress}`)}` : "") +
    `</p>` +
    (openUrl ? `<img src="${escapeHtml(openUrl)}" width="1" height="1" alt="" style="display:block">` : "") +
    `</td></tr></table></td></tr></table></body></html>`;

  return { subject, text, html };
}
