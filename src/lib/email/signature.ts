import { createHmac, timingSafeEqual } from "node:crypto";

/** The signature on links in our emails. Each use has a label of its own, so
 *  a token made for one never works as another. */
export function hmac(label: string, secret: string): string {
  return createHmac("sha256", secret).update(label).digest("base64url");
}

export function matches(token: string, expected: string): boolean {
  const a = Buffer.from(token);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}
