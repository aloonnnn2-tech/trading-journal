-- MANUAL APPLY REQUIRED: paste this file into the Supabase SQL editor and
-- run it. No Supabase CLI in this project -- migrations are applied by hand.
-- Apply after 0084 (trade_lots), and before the code goes live: the app keeps working
-- without it, but the "Followed your rules?" answers given in the meantime
-- are not kept, and the daily review stays hidden.
-- Down:
--   drop table if exists public.daily_reviews;
--   alter table user_settings drop column if exists pattern_report_seen_at;
--   alter table trades drop column if exists rules_followed;
--   (then the 0064 source check, once no review carries the two new sources)
--
-- The retention fixes (Dec 2026): a free pattern report at 10 closed trades,
-- and a short review after the market closes.

-- 1. Did you follow your rules on this trade? --------------------------------
-- The user's own answer. Null: not answered, which counts neither way. A
-- saved rule the app can check for itself wins over it (src/lib/pattern-report).
alter table trades add column if not exists rules_followed boolean;

comment on column trades.rules_followed is
  'The user''s own answer to "Followed your rules?". Null: not answered. Rules the app can check win over it.';

-- 2. The first pattern report has been opened --------------------------------
alter table user_settings add column if not exists pattern_report_seen_at timestamptz;

-- REQUIRED: 0024 grants user_settings column by column.
grant insert (pattern_report_seen_at) on user_settings to authenticated;
grant update (pattern_report_seen_at) on user_settings to authenticated;

-- 3. Two new moments a review can be asked for at ----------------------------
-- The earlier ones stay allowed: existing reviews carry them.
alter table app_reviews drop constraint if exists app_reviews_source_check;
alter table app_reviews add constraint app_reviews_source_check
  check (source in (
    'closed_trades', 'wow_import', 'wow_ai_review', 'two_weeks', 'homepage', 'account_menu',
    'pattern_report', 'third_day'
  ));

-- 4. The after-close review --------------------------------------------------
-- One per user per trading day. review_date is the New York session the
-- review is about, not the user's own calendar date. "No trade" is a
-- complete review: the note is what they watched, and it is optional.
create table if not exists public.daily_reviews (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  review_date date not null,
  traded boolean not null,
  note text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint daily_reviews_one_a_day unique (user_id, review_date),
  constraint daily_reviews_note_size check (note is null or char_length(note) between 1 and 300)
);

drop trigger if exists daily_reviews_set_updated_at on public.daily_reviews;
create trigger daily_reviews_set_updated_at
  before update on public.daily_reviews
  for each row execute function set_updated_at();

alter table public.daily_reviews enable row level security;
drop policy if exists "daily_reviews owner access" on public.daily_reviews;
create policy "daily_reviews owner access"
  on public.daily_reviews for all
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

-- One a trading day: 5,000 is about twenty years.
drop trigger if exists daily_reviews_user_row_cap on public.daily_reviews;
create trigger daily_reviews_user_row_cap
  after insert on public.daily_reviews
  referencing new table as new_rows
  for each statement execute function public.enforce_user_row_cap('5000');

notify pgrst, 'reload schema';

-- Self-recording, as every migration since 0040.
insert into schema_migrations (filename)
values ('0085_first_report_and_daily_reviews.sql')
on conflict do nothing;
