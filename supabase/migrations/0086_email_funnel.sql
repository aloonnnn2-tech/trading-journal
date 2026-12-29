-- MANUAL APPLY REQUIRED: paste this file into the Supabase SQL editor and
-- run it. No Supabase CLI in this project -- migrations are applied by hand.
-- Apply after 0085, and before the code goes live. Safe before the code:
-- nothing reads these tables until then, and every part starts switched off.
-- Down:
--   drop table if exists public.email_sends;
--   drop table if exists public.email_contacts;
--   drop table if exists public.email_settings;
--   drop function if exists public.email_contacts_table_cap();
--   (loses who unsubscribed and what was already sent: never do this and
--    then switch the emails back on)
--
-- The email funnel (Dec 2026). Same posture as the waitlist (0050): service
-- role only, RLS on with NO policies, every grant revoked. No trigger on
-- auth.users or trades, so nothing here can get in the way of signing up,
-- signing in or saving a trade.

-- 1. Who can be emailed --------------------------------------------------------
create table if not exists public.email_contacts (
  id uuid primary key default gen_random_uuid(),
  -- Null: asked for the checklist and has no account. Goes with the account.
  user_id uuid unique references auth.users (id) on delete cascade,
  email text not null unique check (char_length(email) between 3 and 254 and email = lower(email)),
  source text not null check (source in ('signup', 'checklist')),
  -- The page the checklist was asked for on.
  source_path text check (source_path is null or char_length(source_path) <= 200),
  -- Used the app or opened an email in the last 30 days, or not.
  segment text not null default 'engaged' check (segment in ('engaged', 'cold')),
  segment_at timestamptz not null default now(),
  unsubscribed_at timestamptz,
  bounced_at timestamptz,
  -- Got the manual win-back email: never gets the automatic comeback one.
  winback_sent_at timestamptz,
  created_at timestamptz not null default now()
);

-- 2. What was sent -------------------------------------------------------------
-- The unique constraint is what makes "never the same email twice" true: the
-- row is written before the email goes out, and a second one is refused.
create table if not exists public.email_sends (
  id uuid primary key default gen_random_uuid(),
  contact_id uuid not null references public.email_contacts (id) on delete cascade,
  -- Which email: 'welcome-0', 'report-ready', 'tip-03', 'stats-2026-W53'.
  email_key text not null check (char_length(email_key) between 1 and 60),
  -- 'unknown': the sender never answered, so it may have gone out. Never retried.
  status text not null default 'sending' check (status in ('sending', 'sent', 'unknown')),
  created_at timestamptz not null default now(),
  sent_at timestamptz,
  opened_at timestamptz,
  clicked_at timestamptz,
  constraint email_sends_once unique (contact_id, email_key)
);

create index if not exists email_sends_created_idx on public.email_sends (created_at desc);

-- 3. The on/off switch for each part -------------------------------------------
create table if not exists public.email_settings (
  part text primary key check (part in ('abandonment', 'welcome', 'popup', 'comeback', 'tips', 'stats')),
  enabled boolean not null default false,
  updated_at timestamptz not null default now()
);

insert into public.email_settings (part)
values ('abandonment'), ('welcome'), ('popup'), ('comeback'), ('tips'), ('stats')
on conflict do nothing;

alter table public.email_contacts enable row level security;
alter table public.email_sends enable row level security;
alter table public.email_settings enable row level security;
revoke all on public.email_contacts from anon, authenticated;
revoke all on public.email_sends from anon, authenticated;
revoke all on public.email_settings from anon, authenticated;

-- A ceiling on the whole list: signed-out visitors can add to it.
create or replace function public.email_contacts_table_cap()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if (select count(*) from public.email_contacts) > 20000 then
    raise exception 'Row limit reached: email_contacts allows at most 20000 rows.'
      using errcode = '54000';
  end if;
  return null;
end;
$$;

drop trigger if exists email_contacts_table_cap on public.email_contacts;
create trigger email_contacts_table_cap
  after insert on public.email_contacts
  for each statement execute function public.email_contacts_table_cap();

notify pgrst, 'reload schema';

-- Self-recording, as every migration since 0040.
insert into schema_migrations (filename)
values ('0086_email_funnel.sql')
on conflict do nothing;
