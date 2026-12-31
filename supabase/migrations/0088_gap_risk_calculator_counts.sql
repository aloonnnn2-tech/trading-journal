-- MANUAL APPLY REQUIRED: paste this file into the Supabase SQL editor and
-- run it. No Supabase CLI in this project -- migrations are applied by hand.
--
-- ORDER: before or after the deploy, either is safe. Until it is applied the
-- new page works normally; its counts are refused quietly and are lost.
--
-- Lets the anonymous daily counter (0043) also count /gap-risk-calculator:
-- views, times used, and clicks on its two sign-up buttons. Same function,
-- four more allowed keys. Still one number per day and key, nothing about the
-- visitor. The list mirrors src/lib/tracking/public-counts.ts.

create or replace function record_public_view(p_path text)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if p_path not in (
    '/', '/paid-plan', '/privacy', '/terms', '/cookies', '/contact',
    '/gap-risk-calculator',
    '/gap-risk-calculator#used',
    '/gap-risk-calculator#signup-results',
    '/gap-risk-calculator#signup-footer'
  ) then
    raise exception 'path not tracked';
  end if;

  insert into public_page_views as v (day, path, views)
    values (current_date, p_path, 1)
  on conflict (day, path) do update
    set views = v.views + 1;
end;
$$;

-- Server only, as 0068 set it. Repeated so this file is right on its own.
revoke all on function public.record_public_view(text) from public, anon, authenticated;
grant execute on function public.record_public_view(text) to service_role;

-- Self-recording, as every migration since 0040.
insert into schema_migrations (filename)
values ('0088_gap_risk_calculator_counts.sql')
on conflict do nothing;
