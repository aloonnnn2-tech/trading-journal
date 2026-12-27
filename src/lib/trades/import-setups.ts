import type { SupabaseClient } from "@supabase/supabase-js";
import { createStrategy, listStrategies } from "@/lib/strategies/queries";

const BATCH = 500;
const plain = (name: string) => name.trim().toLowerCase();

/**
 * Gives imported trades the setup named on their row, making the ones that
 * don't exist yet. `setups` is trade id to setup name, and must hold only
 * trades this request has just inserted for this user: trade_strategies' own
 * row security checks the strategy's owner, not the trade's.
 */
export async function linkSetups(supabase: SupabaseClient, userId: string, setups: Map<string, string>): Promise<void> {
  const ids = new Map((await listStrategies(supabase)).map((s) => [plain(s.name), s.id]));
  for (const name of setups.values()) {
    if (!ids.has(plain(name))) ids.set(plain(name), (await createStrategy(supabase, userId, { name: name.trim() })).id);
  }
  const links = [...setups].map(([trade_id, name]) => ({ trade_id, strategy_id: ids.get(plain(name))! }));
  for (let i = 0; i < links.length; i += BATCH) {
    const { error } = await supabase.from("trade_strategies").insert(links.slice(i, i + BATCH));
    if (error) throw error;
  }
}
