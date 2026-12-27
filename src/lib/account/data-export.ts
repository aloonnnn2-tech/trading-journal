import type { SupabaseClient } from "@supabase/supabase-js";
import { fetchAllRows } from "@/lib/supabase/fetch-all";
import { isMissingTableError } from "@/lib/supabase/errors";

/**
 * "Download all my data" (security hardening, Part B): everything this app
 * stores about one account, as one JSON document. The trades-only export
 * (/api/trades/export) is a journal tool; this is the access copy.
 *
 * Every table holding a user's rows is listed here, so a new table is a
 * one-line addition, and data-export.test.ts fails if a migration adds a
 * user-owned table that is missing from this list or EXCLUDED below.
 */

export interface ExportSection {
  /** Key in the output document. */
  name: string;
  /** Reads this user's rows, page by page. */
  rows: (ctx: ExportContext) => Promise<unknown[]>;
}

export interface ExportContext {
  /** The user's own RLS-bound client: can only ever see their rows. */
  db: SupabaseClient;
  /** Service-role client, used ONLY for the analytics tables, which a user
   *  cannot read through RLS (0013), always filtered by `userId`. */
  admin: SupabaseClient | null;
  userId: string;
}

const own =
  (table: string, columns = "*", order = "created_at") =>
  ({ db }: ExportContext) =>
    fetchAllRows((from, to) => db.from(table).select(columns).order(order).range(from, to));

export const EXPORT_SECTIONS: ExportSection[] = [
  { name: "settings", rows: own("user_settings", "*", "user_id") },
  { name: "trades", rows: own("trades") },
  { name: "trade_history", rows: own("trade_history") },
  { name: "trade_excursions", rows: own("trade_excursions", "*", "computed_at") },
  { name: "strategies", rows: own("strategies") },
  { name: "trade_strategies", rows: own("trade_strategies", "*", "trade_id") },
  { name: "strategy_rules", rows: own("strategy_rules") },
  // Overall rules and their stored results (0081), read leniently: the
  // tables arrive with a hand-applied migration.
  {
    name: "overall_rules",
    rows: (ctx) => own("overall_rules")(ctx).catch((err: unknown) => {
      if (isMissingTableError(err)) return [];
      throw err;
    }),
  },
  {
    name: "rule_checks",
    rows: (ctx) => own("trade_rule_checks", "*", "computed_at")(ctx).catch((err: unknown) => {
      if (isMissingTableError(err)) return [];
      throw err;
    }),
  },
  {
    // Read leniently: the table arrives with 0085, applied by hand.
    name: "daily_reviews",
    rows: (ctx) => own("daily_reviews")(ctx).catch((err: unknown) => {
      if (isMissingTableError(err)) return [];
      throw err;
    }),
  },
  { name: "folders", rows: own("folders") },
  { name: "trade_folders", rows: own("trade_folders", "*", "trade_id") },
  { name: "custom_fields", rows: own("field_definitions") },
  { name: "goals", rows: own("goals") },
  { name: "review_of_trading_lenz", rows: own("app_reviews") },
  { name: "cash_entries", rows: own("account_transactions") },
  { name: "monthly_costs", rows: own("monthly_costs") },
  { name: "monthly_cost_postings", rows: own("monthly_cost_postings") },
  { name: "fees", rows: own("commission_rules") },
  { name: "ai_reviews", rows: own("ai_reviews") },
  {
    // Read leniently: the table arrives with 0071, applied by hand.
    name: "ai_review_versions",
    rows: (ctx) => own("ai_review_versions")(ctx).catch((err: unknown) => {
      if (isMissingTableError(err)) return [];
      throw err;
    }),
  },
  {
    // Read leniently: the table arrives with 0071, applied by hand.
    name: "ai_review_discussions",
    rows: (ctx) => own("ai_review_messages")(ctx).catch((err: unknown) => {
      if (isMissingTableError(err)) return [];
      throw err;
    }),
  },
  { name: "ai_conversations", rows: own("ai_conversations") },
  { name: "ai_messages", rows: own("ai_messages") },
  {
    // Changes Ask suggested and what became of them (0070). Read leniently:
    // until that migration is applied the table doesn't exist, and the export
    // must not fail for it.
    name: "ai_suggested_changes",
    rows: (ctx) => own("ai_proposals")(ctx).catch((err: unknown) => {
      if (isMissingTableError(err)) return [];
      throw err;
    }),
  },
  { name: "ai_provider_consents", rows: own("ai_provider_consents", "*", "accepted_at") },
  {
    // Public columns only: the encrypted key is never readable by the user
    // (0058) and is not "their data" in any useful sense -- they hold the key.
    name: "ai_keys",
    rows: own(
      "user_api_keys",
      "id, provider, label, last_four, is_active, model, created_at, updated_at, last_validated_at, last_used_at",
    ),
  },
  {
    // Screenshot files live in Storage; the export lists them with a link
    // that works for an hour rather than inlining megabytes of base64.
    name: "screenshots",
    rows: async (ctx) => {
      const images = (await own("trade_images")(ctx)) as unknown as { storage_path: string }[];
      if (images.length === 0) return [];
      const { data } = await ctx.db.storage.from("trade-images").createSignedUrls(
        images.map((i) => i.storage_path),
        3600,
      );
      const urlByPath = new Map((data ?? []).map((d) => [d.path, d.signedUrl]));
      return images.map((i) => ({ ...i, download_url_valid_1h: urlByPath.get(i.storage_path) ?? null }));
    },
  },
  {
    name: "usage_events",
    rows: async ({ admin, userId }) =>
      admin
        ? fetchAllRows((from, to) =>
            admin
              .from("analytics_events")
              .select("created_at, event_name, event_props, session_id")
              .eq("user_id", userId)
              .order("created_at")
              .range(from, to),
          )
        : [],
  },
  {
    name: "usage_sessions",
    rows: async ({ admin, userId }) =>
      admin
        ? fetchAllRows((from, to) =>
            admin
              .from("analytics_sessions")
              .select("started_at, last_seen_at, duration_seconds")
              .eq("user_id", userId)
              .order("started_at")
              .range(from, to),
          )
        : [],
  },
  {
    // Help requests sent while signed in (0075). Service-role only, like the
    // usage events; one sent signed out carries no account, so it can't be
    // told apart from anyone else's and isn't here. Read leniently: the
    // table arrives with 0075, applied by hand.
    name: "help_requests",
    rows: async ({ admin, userId }) => {
      if (!admin) return [];
      const { data, error } = await admin
        .from("help_requests")
        .select("created_at, email, name, topic, message, page, status, handled_at")
        .eq("user_id", userId)
        .order("created_at");
      if (error) {
        if (isMissingTableError(error)) return [];
        throw error;
      }
      return data ?? [];
    },
  },
  {
    // The email funnel (0086): the address we email and what was sent to it.
    // Service-role only. Read leniently: the tables arrive with 0086.
    name: "emails_from_us",
    rows: async ({ admin, userId }) => {
      if (!admin) return [];
      const { data, error } = await admin
        .from("email_contacts")
        .select(
          "email, source, source_path, segment, unsubscribed_at, bounced_at, winback_sent_at, created_at, email_sends(email_key, status, created_at, sent_at, opened_at, clicked_at)",
        )
        .eq("user_id", userId);
      if (error) {
        if (isMissingTableError(error)) return [];
        throw error;
      }
      return data ?? [];
    },
  },
];

/**
 * Tables deliberately NOT in the export, with the reason. Anything not in
 * EXPORT_SECTIONS must be here, or the drift test fails.
 */
export const EXCLUDED_TABLES: Record<string, string> = {
  rate_limit_counters: "Abuse counters keyed by user id or IP; operational, expire within a day.",
  idempotency_keys: "Copies of the answer to a create request, kept a day so a repeat isn't run twice; operational.",
  schema_migrations: "Not user data.",
  admin_audit_log:
    "The operator's security record of admin actions and exports (0072): who did what, when -- ids and paths only, no journal contents.",
  email_settings: "On/off switches for the email funnel; nothing per person.",
  waitlist: "Not linked to an account (anyone can join with any address).",
  public_page_views: "Anonymous daily totals; nothing per person.",
  account_deletion_requests:
    "A pending 'delete my account' link (0076): exists only for the hour before the account is deleted.",
};

/** Tables the sections above read, for the drift test. */
export const EXPORTED_TABLES = [
  "user_settings",
  "trades",
  "trade_history",
  "trade_excursions",
  "strategies",
  "trade_strategies",
  "strategy_rules",
  "overall_rules",
  "trade_rule_checks",
  "folders",
  "trade_folders",
  "field_definitions",
  "daily_reviews",
  "goals",
  "app_reviews",
  "account_transactions",
  "monthly_costs",
  "monthly_cost_postings",
  "commission_rules",
  "ai_reviews",
  "ai_review_versions",
  "ai_review_messages",
  "ai_conversations",
  "ai_messages",
  "ai_proposals",
  "ai_provider_consents",
  "user_api_keys",
  "trade_images",
  "analytics_events",
  "analytics_sessions",
  "help_requests",
  "email_contacts",
  "email_sends",
];
