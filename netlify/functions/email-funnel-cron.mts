import type { Config } from "@netlify/functions";

/**
 * Hourly trigger for the email funnel, at a quarter past. The funnel itself
 * keeps everything but the first welcome to the daytime.
 * Thin, like auto-execute-cron.mts: it only calls /api/cron/email-funnel
 * with CRON_SECRET. Nothing is sent while the switches in email_settings are
 * off, or until GMAIL_SCRIPT_URL and GMAIL_SCRIPT_SECRET are set in Netlify.
 */
export default async function handler() {
  const secret = process.env.CRON_SECRET;
  const baseUrl = process.env.URL ?? process.env.DEPLOY_PRIME_URL;
  if (!secret || !baseUrl) {
    console.error("email-funnel cron: CRON_SECRET or site URL missing, skipping run");
    return new Response("Not configured", { status: 503 });
  }
  try {
    const res = await fetch(`${baseUrl}/api/cron/email-funnel`, {
      method: "POST",
      headers: { Authorization: `Bearer ${secret}` },
      signal: AbortSignal.timeout(25_000),
    });
    const body = await res.text();
    (res.ok ? console.log : console.error)(`email-funnel cron: ${res.status}`, body);
    return new Response(body, { status: res.status });
  } catch (err) {
    console.error("email-funnel cron: request failed", err);
    return new Response("Request failed", { status: 500 });
  }
}

export const config: Config = {
  schedule: "15 * * * *",
};
