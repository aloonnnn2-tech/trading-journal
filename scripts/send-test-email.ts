/**
 * Sends one test email through the real sender, to look at in a real inbox.
 *
 *   npm run email:test
 *
 * Goes only to EMAIL_TEST_TO in .env.local, never to an address typed on the
 * command line, so it can't reach a user by mistake. Records nothing and
 * never touches the database. Needs GMAIL_SCRIPT_URL, GMAIL_SCRIPT_SECRET.
 */
import { renderEmail } from "../src/lib/email/message";
import { funnelSender } from "../src/lib/email/send";
import { contactUnsubscribeUrl, oneClickContactUnsubscribeUrl } from "../src/lib/email/unsubscribe-token";
import { SITE_URL } from "../src/lib/site";

/** No such contact: the link opens the page but unsubscribes nobody. */
const NOBODY = "00000000-0000-4000-8000-000000000000";

async function main() {
  const to = process.env.EMAIL_TEST_TO;
  if (!to) throw new Error("Set EMAIL_TEST_TO in .env.local.");
  const sender = await funnelSender();
  if (!sender) throw new Error("Set GMAIL_SCRIPT_URL and GMAIL_SCRIPT_SECRET in .env.local.");

  const secret = process.env.CRON_SECRET || "test-only";
  const mail = renderEmail(
    {
      subject: "[Test] The new Trading Lenz emails",
      before: ["Hey,", "This is a test of how Trading Lenz emails will look. The real ones come next."],
      button: { label: "Open Trading Lenz", url: `${SITE_URL}/dashboard` },
      after: ["Check three things: the sender says Trading Lenz, the button works, and it isn't in spam."],
    },
    { unsubscribeUrl: contactUnsubscribeUrl(NOBODY, secret), source: "signup" },
  );
  await sender.send({
    to,
    ...mail,
    headers: {
      "List-Unsubscribe": `<${oneClickContactUnsubscribeUrl(NOBODY, secret)}>`,
      "List-Unsubscribe-Post": "List-Unsubscribe=One-Click",
    },
  });
  console.log(`Sent. Left today: ${sender.remaining - 1}. Mail app's own Unsubscribe button: ${sender.oneClick ? "on" : "off"}.`);
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
