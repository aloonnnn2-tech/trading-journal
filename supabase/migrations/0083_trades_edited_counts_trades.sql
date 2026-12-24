-- MANUAL APPLY REQUIRED: paste this file into the Supabase SQL editor and
-- run it (live project, and the dev project for the tests).
--
-- 0083: "Trades edited" on the admin pages counts trades, not autosaves.
--
-- A trade_edited event is logged per save, and the trade page autosaves
-- 600ms after each pause in typing, so one person filling in one trade read
-- as "164 trades edited". All three admin functions that count events now
-- count the distinct trades behind them. The events are untouched and
-- counted at read time, so past numbers are corrected as soon as this runs.
--
-- admin_user_detail also returns `edit_bursts`: runs of edits to one trade
-- with no pause longer than 10 seconds, added up over the user's trades.
--
-- Signatures are unchanged (create or replace), so existing grants stay.

-- 1. The per-user page -------------------------------------------------------

create or replace function admin_user_detail(p_user_id uuid, p_days int default 90)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  since timestamptz := now() - (p_days || ' days')::interval;
  result jsonb;
begin
  if not exists (select 1 from user_settings us where us.user_id = auth.uid() and us.is_admin) then
    raise exception 'not authorized';
  end if;

  select jsonb_build_object(
    'event_counts', (
      select coalesce(jsonb_agg(jsonb_build_object('event_name', x.event_name, 'count', x.c) order by x.c desc), '[]'::jsonb)
      from (
        select e.event_name,
               case when e.event_name = 'trade_edited'
                 then count(distinct e.event_props->>'tradeId')
                 else count(*) end as c
        from analytics_events e
        where e.user_id = p_user_id and e.created_at >= since
        group by e.event_name
      ) x
    ),
    'edit_bursts', (
      select count(*) filter (where x.gap is null or x.gap > interval '10 seconds')
      from (
        select e.created_at - lag(e.created_at) over (
                 partition by e.event_props->>'tradeId' order by e.created_at) as gap
        from analytics_events e
        where e.user_id = p_user_id and e.event_name = 'trade_edited' and e.created_at >= since
      ) x
    ),
    'top_clicks', (
      select coalesce(jsonb_agg(jsonb_build_object('label', x.label, 'count', x.c) order by x.c desc), '[]'::jsonb)
      from (
        select coalesce(e.event_props->>'label', '(unlabelled)') as label, count(*) as c
        from analytics_events e
        where e.user_id = p_user_id and e.event_name = 'click' and e.created_at >= since
        group by 1
        order by 2 desc
        limit 30
      ) x
    ),
    'top_pages', (
      select coalesce(jsonb_agg(jsonb_build_object('path', x.path, 'count', x.c) order by x.c desc), '[]'::jsonb)
      from (
        select coalesce(e.event_props->>'path', '?') as path, count(*) as c
        from analytics_events e
        where e.user_id = p_user_id and e.event_name = 'page_view' and e.created_at >= since
        group by 1
        order by 2 desc
        limit 20
      ) x
    ),
    'recent_events', (
      select coalesce(jsonb_agg(jsonb_build_object('created_at', x.created_at, 'event_name', x.event_name, 'props', x.event_props) order by x.created_at desc), '[]'::jsonb)
      from (
        select e.created_at, e.event_name, e.event_props
        from analytics_events e
        where e.user_id = p_user_id
        order by e.created_at desc
        limit 100
      ) x
    )
  ) into result;

  return result;
end;
$$;

-- 2. Feature usage on the Analytics tab --------------------------------------

create or replace function admin_feature_usage(p_days int default 30)
returns table (event_name text, count bigint)
language plpgsql
security definer
set search_path = public
as $$
begin
  if not exists (select 1 from user_settings where user_id = auth.uid() and is_admin) then
    raise exception 'not authorized';
  end if;

  return query
  select e.event_name,
         case when e.event_name = 'trade_edited'
           then count(distinct e.event_props->>'tradeId')
           else count(*) end as count
  from analytics_events e
  join auth.users u on u.id = e.user_id
  left join user_settings s on s.user_id = e.user_id
  where e.created_at >= now() - (p_days || ' days')::interval
    and e.event_name not in ('page_view', 'session_start')
    and not coalesce(s.excluded_from_analytics, false)
    and not coalesce(u.email ~* '@[^@]+\.(test|invalid|example|localhost)$', false)
  group by e.event_name
  order by count desc
  limit 20;
end;
$$;

-- 3. The user directory ------------------------------------------------------

create or replace function admin_user_directory()
returns table (
  id uuid,
  email text,
  signed_up_at timestamptz,
  plan text,
  admin boolean,
  excluded boolean,
  trade_count bigint,
  open_trades bigint,
  closed_trades bigint,
  session_count bigint,
  active_seconds bigint,
  last_active_at timestamptz,
  events_total bigint,
  clicks_total bigint,
  trades_created bigint,
  trades_edited bigint,
  trades_deleted bigint,
  imports bigint,
  ai_questions bigint,
  ai_reviews bigint,
  exports bigint
)
language plpgsql
security definer
set search_path = public
as $$
begin
  if not exists (select 1 from user_settings us where us.user_id = auth.uid() and us.is_admin) then
    raise exception 'not authorized';
  end if;

  return query
  select
    u.id,
    u.email::text,
    u.created_at,
    coalesce(s.plan, 'free'),
    coalesce(s.is_admin, false),
    coalesce(s.excluded_from_analytics, false)
      or coalesce(u.email ~* '@[^@]+\.(test|invalid|example|localhost)$', false),
    coalesce(t.trade_count, 0),
    coalesce(t.open_trades, 0),
    coalesce(t.closed_trades, 0),
    coalesce(ss.session_count, 0),
    coalesce(ss.active_seconds, 0),
    ss.last_active_at,
    coalesce(ev.events_total, 0),
    coalesce(ev.clicks_total, 0),
    coalesce(ev.trades_created, 0),
    coalesce(ev.trades_edited, 0),
    coalesce(ev.trades_deleted, 0),
    coalesce(ev.imports, 0),
    coalesce(ev.ai_questions, 0),
    coalesce(ev.ai_reviews, 0),
    coalesce(ev.exports, 0)
  from auth.users u
  left join user_settings s on s.user_id = u.id
  left join (
    select tr.user_id,
           count(*) as trade_count,
           count(*) filter (where tr.status in ('open', 'pending')) as open_trades,
           count(*) filter (where tr.status = 'closed') as closed_trades
    from trades tr
    group by tr.user_id
  ) t on t.user_id = u.id
  left join (
    select se.user_id,
           count(*) as session_count,
           coalesce(sum(se.duration_seconds), 0)::bigint as active_seconds,
           max(se.last_seen_at) as last_active_at
    from analytics_sessions se
    group by se.user_id
  ) ss on ss.user_id = u.id
  left join (
    select e.user_id,
           count(*) as events_total,
           count(*) filter (where e.event_name = 'click') as clicks_total,
           count(*) filter (where e.event_name = 'trade_created') as trades_created,
           count(distinct e.event_props->>'tradeId')
             filter (where e.event_name = 'trade_edited') as trades_edited,
           count(*) filter (where e.event_name = 'trade_deleted') as trades_deleted,
           count(*) filter (where e.event_name = 'import_used') as imports,
           count(*) filter (where e.event_name = 'ai_question_answered') as ai_questions,
           count(*) filter (where e.event_name = 'ai_review_generated') as ai_reviews,
           count(*) filter (where e.event_name = 'export_used') as exports
    from analytics_events e
    group by e.user_id
  ) ev on ev.user_id = u.id
  order by ss.last_active_at desc nulls last, u.created_at desc;
end;
$$;

notify pgrst, 'reload schema';

-- Self-recording, as every migration since 0040.
insert into schema_migrations (filename)
values ('0083_trades_edited_counts_trades.sql')
on conflict do nothing;
