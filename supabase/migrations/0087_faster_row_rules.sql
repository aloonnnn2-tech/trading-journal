-- MANUAL APPLY REQUIRED: paste this file into the Supabase SQL editor and
-- run it. No Supabase CLI in this project -- migrations are applied by hand.
-- Apply after 0086. Safe before or after any deploy: no code depends on it.
-- Changes no data and nobody's access. Safe to run twice.
-- Down:
--   drop index if exists public.trades_user_created_at_idx;
--   drop index if exists public.trades_user_exit_date_idx;
--   (the policies need no undoing: they allow exactly what they did before)
--
-- 1. The same 33 row rules, with auth.uid() written as (select auth.uid()).
--    The bare call can run again for every row; inside a select Postgres works
--    it out once per query. Supabase's advisor flags each one as
--    "auth_rls_initplan". alter policy changes the rule in place, so no table
--    is ever without it.
-- 2. Indexes for the two orders trades are listed in.

-- Give up rather than queue behind a long query and hold up the site.
select set_config('lock_timeout', '5s', true);

-- 1. Row rules -----------------------------------------------------------------
alter policy "account_transactions owner access" on public.account_transactions
  using (((select auth.uid()) = user_id))
  with check (((select auth.uid()) = user_id));
alter policy "ai_conversations owner access" on public.ai_conversations
  using (((select auth.uid()) = user_id))
  with check (((select auth.uid()) = user_id));
alter policy "ai_messages owner access" on public.ai_messages
  using ((((select auth.uid()) = user_id) AND (EXISTS ( SELECT 1 FROM ai_conversations c WHERE ((c.id = ai_messages.conversation_id) AND (c.user_id = (select auth.uid())))))))
  with check ((((select auth.uid()) = user_id) AND (EXISTS ( SELECT 1 FROM ai_conversations c WHERE ((c.id = ai_messages.conversation_id) AND (c.user_id = (select auth.uid())))))));
alter policy "ai_proposals owner access" on public.ai_proposals
  using ((((select auth.uid()) = user_id) AND (EXISTS ( SELECT 1 FROM ai_conversations c WHERE ((c.id = ai_proposals.conversation_id) AND (c.user_id = (select auth.uid())))))))
  with check ((((select auth.uid()) = user_id) AND (EXISTS ( SELECT 1 FROM ai_conversations c WHERE ((c.id = ai_proposals.conversation_id) AND (c.user_id = (select auth.uid())))))));
alter policy "ai_provider_consents owner access" on public.ai_provider_consents
  using (((select auth.uid()) = user_id))
  with check (((select auth.uid()) = user_id));
alter policy "ai_review_messages owner access" on public.ai_review_messages
  using ((((select auth.uid()) = user_id) AND (EXISTS ( SELECT 1 FROM ai_reviews r WHERE ((r.id = ai_review_messages.review_id) AND (r.user_id = (select auth.uid())))))))
  with check ((((select auth.uid()) = user_id) AND (EXISTS ( SELECT 1 FROM ai_reviews r WHERE ((r.id = ai_review_messages.review_id) AND (r.user_id = (select auth.uid())))))));
alter policy "ai_review_versions owner access" on public.ai_review_versions
  using ((((select auth.uid()) = user_id) AND (EXISTS ( SELECT 1 FROM ai_reviews r WHERE ((r.id = ai_review_versions.review_id) AND (r.user_id = (select auth.uid())))))))
  with check ((((select auth.uid()) = user_id) AND (EXISTS ( SELECT 1 FROM ai_reviews r WHERE ((r.id = ai_review_versions.review_id) AND (r.user_id = (select auth.uid())))))));
alter policy "ai_reviews owner access" on public.ai_reviews
  using (((select auth.uid()) = user_id))
  with check (((select auth.uid()) = user_id));
alter policy "analytics_events admin select" on public.analytics_events
  using ((EXISTS ( SELECT 1 FROM user_settings s WHERE ((s.user_id = (select auth.uid())) AND s.is_admin))));
alter policy "analytics_sessions admin select" on public.analytics_sessions
  using ((EXISTS ( SELECT 1 FROM user_settings s WHERE ((s.user_id = (select auth.uid())) AND s.is_admin))));
alter policy "own review: edit" on public.app_reviews
  using (((select auth.uid()) = user_id))
  with check (((select auth.uid()) = user_id));
alter policy "own review: read" on public.app_reviews
  using (((select auth.uid()) = user_id));
alter policy "own review: remove" on public.app_reviews
  using (((select auth.uid()) = user_id));
alter policy "own review: write" on public.app_reviews
  with check (((select auth.uid()) = user_id));
alter policy "commission_rules owner access" on public.commission_rules
  using (((select auth.uid()) = user_id))
  with check (((select auth.uid()) = user_id));
alter policy "daily_reviews owner access" on public.daily_reviews
  using (((select auth.uid()) = user_id))
  with check (((select auth.uid()) = user_id));
alter policy "field_definitions owner access" on public.field_definitions
  using (((select auth.uid()) = user_id))
  with check (((select auth.uid()) = user_id));
alter policy "folders owner access" on public.folders
  using (((select auth.uid()) = user_id))
  with check (((select auth.uid()) = user_id));
alter policy "goals owner access" on public.goals
  using (((select auth.uid()) = user_id))
  with check (((select auth.uid()) = user_id));
alter policy "monthly_cost_postings owner access" on public.monthly_cost_postings
  using (((select auth.uid()) = user_id))
  with check (((select auth.uid()) = user_id));
alter policy "monthly_costs owner access" on public.monthly_costs
  using (((select auth.uid()) = user_id))
  with check (((select auth.uid()) = user_id));
alter policy "overall_rules owner access" on public.overall_rules
  using (((select auth.uid()) = user_id))
  with check (((select auth.uid()) = user_id));
alter policy "strategies owner access" on public.strategies
  using (((select auth.uid()) = user_id))
  with check (((select auth.uid()) = user_id));
alter policy "strategy_rules owner access" on public.strategy_rules
  using (((select auth.uid()) = user_id))
  with check (((select auth.uid()) = user_id));
alter policy "trade_excursions owner access" on public.trade_excursions
  using (((select auth.uid()) = user_id))
  with check (((select auth.uid()) = user_id));
alter policy "trade_folders owner access" on public.trade_folders
  using (((EXISTS ( SELECT 1 FROM folders f WHERE ((f.id = trade_folders.folder_id) AND (f.user_id = (select auth.uid()))))) AND (EXISTS ( SELECT 1 FROM trades t WHERE ((t.id = trade_folders.trade_id) AND (t.user_id = (select auth.uid())))))))
  with check (((EXISTS ( SELECT 1 FROM folders f WHERE ((f.id = trade_folders.folder_id) AND (f.user_id = (select auth.uid()))))) AND (EXISTS ( SELECT 1 FROM trades t WHERE ((t.id = trade_folders.trade_id) AND (t.user_id = (select auth.uid())))))));
alter policy "trade_history owner access" on public.trade_history
  using (((select auth.uid()) = user_id))
  with check (((select auth.uid()) = user_id));
alter policy "trade_images owner access" on public.trade_images
  using (((select auth.uid()) = user_id))
  with check (((select auth.uid()) = user_id));
alter policy "trade_rule_checks owner access" on public.trade_rule_checks
  using (((select auth.uid()) = user_id))
  with check (((select auth.uid()) = user_id));
alter policy "trade_strategies owner access" on public.trade_strategies
  using (((EXISTS ( SELECT 1 FROM strategies s WHERE ((s.id = trade_strategies.strategy_id) AND (s.user_id = (select auth.uid()))))) AND (EXISTS ( SELECT 1 FROM trades t WHERE ((t.id = trade_strategies.trade_id) AND (t.user_id = (select auth.uid())))))))
  with check (((EXISTS ( SELECT 1 FROM strategies s WHERE ((s.id = trade_strategies.strategy_id) AND (s.user_id = (select auth.uid()))))) AND (EXISTS ( SELECT 1 FROM trades t WHERE ((t.id = trade_strategies.trade_id) AND (t.user_id = (select auth.uid())))))));
alter policy "trades owner access" on public.trades
  using (((select auth.uid()) = user_id))
  with check (((select auth.uid()) = user_id));
alter policy "user_api_keys owner access" on public.user_api_keys
  using (((select auth.uid()) = user_id))
  with check (((select auth.uid()) = user_id));
alter policy "user_settings owner access" on public.user_settings
  using (((select auth.uid()) = user_id))
  with check (((select auth.uid()) = user_id));

-- 2. Trades, newest first ------------------------------------------------------
create index if not exists trades_user_created_at_idx on public.trades (user_id, created_at);
create index if not exists trades_user_exit_date_idx on public.trades (user_id, exit_date);

notify pgrst, 'reload schema';

-- Self-recording, as every migration since 0040.
insert into schema_migrations (filename)
values ('0087_faster_row_rules.sql')
on conflict do nothing;
