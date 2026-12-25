import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import type { Trade } from "@/lib/trades/types";

// What the Result box is: a choice while there is no P/L, a figure once there
// is one. The server side of the same rule is settleClosedResult.

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: () => {}, refresh: () => {} }) }));
vi.mock("@/components/trade-card/PriceChart", () => ({ PriceChart: () => null }));

const { TradeCard } = await import("./TradeCard");

function render(over: Partial<Trade>): string {
  const trade = {
    id: "t1", user_id: "u1", mode: "trade", ticker: "XAUUSD", direction: "short", status: "closed",
    result: "win", entry_price: 3638, exit_price: 3642, stop_loss: null, take_profit: null, shares: null,
    position_size: null, dollar_amount: null, risk_amount: null, risk_percent: null, entry_date: null,
    exit_date: null, commission: null, commission_manual: false, dollar_pl: null, percent_return: null,
    r_multiple: null, risk_reward_ratio: null, custom_fields: {}, strategy_field_values: {}, partial_exits: [],
    time_in_force: "gtc", created_at: "2026-12-01T00:00:00Z", updated_at: "v1", ...over,
  } as unknown as Trade;
  const props = {
    trade, fieldDefinitions: [], folders: [], strategies: [], initialFolderIds: [],
    initialStrategyIds: [], initialImages: [], hiddenCoreFields: [], commissionRules: [], accountBalance: 500,
    strategyFieldDefinitions: {},
  };
  return renderToStaticMarkup(createElement(TradeCard as unknown as React.FC<Record<string, unknown>>, props));
}
const resultSelect = (html: string) =>
  html.split("<select").map((part) => part.split("</select>")[0]).find((part) => part.includes(`value="break_even"`));

describe("the Result box", () => {
  it("closed without a P/L: a dropdown holding the user's pick, without Open", () => {
    const select = resultSelect(render({}));
    expect(select).toMatch(/value="win" selected/);
    expect(select).not.toContain('value="open"');
  });

  it("closed with a P/L: plain text from the P/L, no dropdown", () => {
    const html = render({ shares: 2, dollar_pl: -8, result: "win" });
    expect(resultSelect(html)).toBeUndefined();
    expect(html).toMatch(/data-testid="calculated-result"[^>]*>Loss</);
  });

  it("open: still a dropdown, with Open", () => {
    expect(resultSelect(render({ status: "open", result: "open", dollar_pl: 5 }))).toContain('value="open"');
  });
});

describe("the size boxes", () => {
  it("gold: lots with the units under them, and no share or dollar box", () => {
    const html = render({ lots: 0.02, contract_size: 100, shares: 2 });
    expect(html).toContain('data-testid="lots-field"');
    expect(html).toMatch(/data-testid="lots-units"[^>]*>= (<!-- -->)?2/);
    expect(html).toContain("Position value");
    expect(html).not.toContain("Number of Shares");
    expect(html).not.toContain("Dollar Amount");
  });

  it("a gold trade from before lots shows what its units come to", () => {
    expect(render({ lots: null, contract_size: null, shares: 2 })).toMatch(/Lots(?:(?!<input).)*<input[^>]*value="0.02"/);
  });

  it("stocks, and any trade before migration 0084, keep Number of Shares", () => {
    expect(render({ ticker: "AAPL", lots: null, contract_size: null, shares: 2 })).toContain("Number of Shares");
    expect(render({ shares: 2 })).toContain("Number of Shares");
  });
});
