import { describe, expect, it } from "vitest";
import { renderEmail } from "./message";

const mail = renderEmail(
  {
    subject: "A <b> subject",
    before: ["Hey,", "Your setup <script>x</script> & \"Breakout\""],
    button: { label: "Open it", url: "https://x.test/a?b=1&c=2" },
    after: ["Bye"],
  },
  { unsubscribeUrl: "https://x.test/unsubscribe?c=1&t=2", source: "signup" },
);

describe("renderEmail", () => {
  it("puts the button link and the unsubscribe link in both versions", () => {
    expect(mail.text).toContain("https://x.test/a?b=1&c=2");
    expect(mail.text).toContain("Unsubscribe: https://x.test/unsubscribe?c=1&t=2");
    expect(mail.html).toContain('href="https://x.test/a?b=1&amp;c=2"');
    expect(mail.html).toContain('href="https://x.test/unsubscribe?c=1&amp;t=2"');
  });

  it("is signed Trading Lenz, the last thing before the footer", () => {
    expect(mail.text.split("\n\n--\n")[0].endsWith("\n\nTrading Lenz")).toBe(true);
    expect(mail.html).toContain(">Trading Lenz</p>");
  });

  it("escapes what people typed, such as a setup's name", () => {
    expect(mail.html).not.toContain("<script>");
    expect(mail.html).toContain("&lt;script&gt;");
  });
});
