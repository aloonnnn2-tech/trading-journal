-- MANUAL APPLY REQUIRED: paste this file into the Supabase SQL editor and
-- run it (live project, and the dev project for the tests).
--
-- 0084: sizing forex, gold and silver in lots.
--
-- `shares` stays the unit count everything reads. `lots` and `contract_size`
-- record what the user typed: 0.05 lots x 100,000 = 5,000 units. Existing
-- trades keep both empty, and every number they have.
--
-- Safe before or after the code: without the columns the trade page shows
-- Number of Shares as before.
-- Down: re-run 0079's dashboard_stats, then
--   alter table public.trades drop column if exists lots, drop column if exists contract_size;

alter table public.trades
  add column if not exists lots numeric,
  add column if not exists contract_size numeric;

alter table public.trades drop constraint if exists trades_lots_valid;
alter table public.trades
  add constraint trades_lots_valid check (
    (lots is null or lots >= 0) and (contract_size is null or contract_size > 0)
  );

-- dashboard_stats as in 0079, one line changed, marked CHANGED (0084): an open
-- trade in lots ties up only the margin the user entered (position_size), as
-- getAccountBalance does. create or replace keeps its grants.

create or replace function dashboard_stats(
  p_today_start timestamptz,
  p_today_end timestamptz,
  p_month_start timestamptz,
  p_month_end timestamptz,
  p_timezone text
)
returns table (
  status_all bigint,
  status_pending bigint,
  status_open bigint,
  status_closed bigint,
  closed_total bigint,
  wins bigint,
  today_pl numeric,
  monthly_pl jsonb,
  deposited numeric,
  trade_pl numeric,
  committed_cash numeric,
  has_transactions boolean,
  best_setup jsonb,
  worst_setup jsonb
)
language plpgsql
set search_path = public, pg_temp
as $$
begin
  return query
  with
  status_counts as (
    select
      count(*) as n_all,
      count(*) filter (where status = 'pending') as n_pending,
      count(*) filter (where status = 'open') as n_open,
      count(*) filter (where status = 'closed') as n_closed
    from trades
    where user_id = auth.uid()
  ),
  win_stats as (
    select
      count(*) as n_closed_total,
      count(*) filter (where dollar_pl > 0) as n_wins
    from trades
    where user_id = auth.uid() and status = 'closed' and exit_date is not null
      and mode <> 'investment'
  ),
  today_stats as (
    select coalesce(sum(dollar_pl), 0) as v_today_pl
    from trades
    where user_id = auth.uid() and status = 'closed'
      and exit_date >= p_today_start and exit_date < p_today_end
  ),
  monthly_stats as (
    select coalesce(
      jsonb_agg(jsonb_build_object('day', day_num, 'dollar_pl', day_pl)),
      '[]'::jsonb
    ) as v_monthly_pl
    from (
      select
        extract(day from (exit_date at time zone p_timezone))::int as day_num,
        sum(dollar_pl) as day_pl
      from trades
      where user_id = auth.uid() and status = 'closed'
        and exit_date >= p_month_start and exit_date < p_month_end
      group by 1
    ) by_day
  ),
  account_stats as (
    select
      coalesce((select sum(amount) from account_transactions where user_id = auth.uid()), 0) as v_deposited,
      coalesce(
        (select sum(dollar_pl) from trades where user_id = auth.uid() and status = 'closed' and dollar_pl is not null),
        0
      )
      -- CHANGED (0079): plus partial sells on positions still open.
      + coalesce(
        (
          select sum(trade_partial_realized(partial_exits, entry_price, direction))
          from trades
          where user_id = auth.uid() and status = 'open' and mode <> 'investment'
        ),
        0
      ) as v_trade_pl,
      coalesce(
        (
          select sum(
            case
              when mode = 'investment' then
                case
                  when custom_fields->>'average_cost' ~ '^-?[0-9]+(\.[0-9]+)?$'
                   and custom_fields->>'total_shares' ~ '^-?[0-9]+(\.[0-9]+)?$'
                  then (custom_fields->>'average_cost')::numeric * (custom_fields->>'total_shares')::numeric
                  else 0
                end
              else
                -- CHANGED (0084): a trade in lots is on margin, not paid in full.
                coalesce(position_size, case when lots is null and entry_price is not null and shares is not null
                  then entry_price * shares end, 0)
                -- CHANGED (0079): only the part still held.
                * trade_held_fraction(partial_exits, shares)
            end
          )
          -- CHANGED (0027): open AND pending -- see header comment.
          from trades
          where user_id = auth.uid() and status in ('open', 'pending')
        ),
        0
      ) as v_committed_cash,
      exists(select 1 from account_transactions where user_id = auth.uid()) as v_has_tx
  ),
  setup_stats as (
    select
      s.name as setup_tag,
      count(*) as setup_trades,
      count(*) filter (where t.dollar_pl > 0) as setup_wins,
      sum(t.dollar_pl) as setup_total_pl
    from trades t
    join trade_strategies ts on ts.trade_id = t.id
    join strategies s on s.id = ts.strategy_id
    where t.user_id = auth.uid() and t.status = 'closed' and t.mode <> 'investment'
    group by s.name
  ),
  best_row as (
    select setup_tag, setup_trades, setup_wins, setup_total_pl
    from setup_stats order by setup_total_pl desc limit 1
  ),
  worst_row as (
    select setup_tag, setup_trades, setup_wins, setup_total_pl
    from setup_stats order by setup_total_pl asc limit 1
  )
  select
    status_counts.n_all, status_counts.n_pending,
    status_counts.n_open, status_counts.n_closed,
    win_stats.n_closed_total, win_stats.n_wins,
    today_stats.v_today_pl,
    monthly_stats.v_monthly_pl,
    account_stats.v_deposited, account_stats.v_trade_pl,
    account_stats.v_committed_cash, account_stats.v_has_tx,
    (
      select jsonb_build_object(
        'tag', setup_tag, 'trades', setup_trades, 'wins', setup_wins, 'totalPL', setup_total_pl
      )
      from best_row
    ),
    case
      when (select setup_total_pl from worst_row) = (select setup_total_pl from best_row) then null
      else (
        select jsonb_build_object(
          'tag', setup_tag, 'trades', setup_trades, 'wins', setup_wins, 'totalPL', setup_total_pl
        )
        from worst_row
      )
    end
  from status_counts, win_stats, today_stats, monthly_stats, account_stats;
end;
$$;

notify pgrst, 'reload schema';

-- Self-recording, as every migration since 0040.
insert into schema_migrations (filename)
values ('0084_trade_lots.sql')
on conflict do nothing;
