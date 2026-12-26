import type { SupabaseClient } from "@supabase/supabase-js";
import { describe, expect, it } from "vitest";
import { insertTrades } from "./import-insert";

/** A trades table that refuses, whole batches at a time, as Postgres does. */
function table(refuse: (rows: { n: number }[]) => { code: string } | null) {
  const stored: number[] = [];
  let calls = 0;
  const client = {
    from: () => ({
      insert: async (rows: { n: number }[]) => {
        calls += 1;
        const error = refuse(rows);
        if (!error) stored.push(...rows.map((r) => r.n));
        return { error };
      },
    }),
  } as unknown as SupabaseClient;
  return { client, stored, calls: () => calls };
}
const rows = (count: number) => Array.from({ length: count }, (_, n) => ({ n }));

describe("insertTrades", () => {
  it("saves every row but the one the database refuses", async () => {
    const t = table((r) => (r.some((x) => x.n === 321) ? { code: "23514" } : null));
    const out = await insertTrades(t.client, rows(700));
    expect(out).toMatchObject({ refused: [321], failed: 0, limitReached: false });
    expect(out.saved).toHaveLength(699);
    expect(new Set(t.stored).size).toBe(699);
  });
  it("gives up looking when everything is refused", async () => {
    const t = table(() => ({ code: "22003" }));
    const out = await insertTrades(t.client, rows(1000));
    expect(out.refused).toHaveLength(1000);
    expect(t.calls()).toBeLessThan(250);
  });
  it("doesn't split a batch when the database is down", async () => {
    const t = table(() => ({ code: "57P01" }));
    expect(await insertTrades(t.client, rows(600))).toMatchObject({ saved: [], refused: [], failed: 600 });
    expect(t.calls()).toBe(2);
  });
  it("stops at the account's limit", async () => {
    const t = table((r) => (r[0].n >= 500 ? { code: "54000" } : null));
    const out = await insertTrades(t.client, rows(1600));
    expect(out).toMatchObject({ limitReached: true, failed: 0 });
    expect(out.saved).toHaveLength(500);
    expect(t.calls()).toBe(2);
  });
});
