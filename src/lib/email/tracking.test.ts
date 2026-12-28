import { expect, it } from "vitest";
import { SITE_URL } from "@/lib/site";
import { clickUrl, openUrl, verifyClick, verifyOpen } from "./tracking";

const q = (url: string) => new URL(url).searchParams;

it("an open link marks only its own email", () => {
  const p = q(openUrl("s1", "k"));
  expect(verifyOpen("s1", p.get("t")!, "k")).toBe(true);
  expect(verifyOpen("s2", p.get("t")!, "k")).toBe(false);
  expect(verifyOpen("s1", p.get("t")!, "")).toBe(false);
});

it("a click link leads only where it was made to", () => {
  const p = q(clickUrl("s1", `${SITE_URL}/insights`, "k"));
  expect(p.get("to")).toBe("/insights");
  expect(verifyClick("s1", "/insights", p.get("t")!, "k")).toBe(true);
  expect(verifyClick("s1", "//evil.test", p.get("t")!, "k")).toBe(false);
  expect(verifyClick("s1", "/insights", q(openUrl("s1", "k")).get("t")!, "k")).toBe(false);
  expect(clickUrl("s1", "https://other.test/", "k")).toBe("https://other.test/");
});
