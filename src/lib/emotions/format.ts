// Shared by the Emotions page (server) and its rows (client): a function in a
// "use client" file can't be called while rendering on the server.

export { formatR } from "@/lib/format/figure";

export function pct(rate: number | null): string {
  return rate == null ? "—" : `${Math.round(rate * 100)}%`;
}
