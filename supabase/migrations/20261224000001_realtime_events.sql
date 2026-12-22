-- =============================================================================
-- Realtime on the parties themselves: guests see an edit, a cancellation or a
-- switch the host flips (split bill, songs) without reopening the app.
-- Realtime only sends each subscriber the rows RLS lets them read.
-- Safe to run more than once.
-- =============================================================================
do $$
declare t text;
begin
  foreach t in array array['events', 'event_guests', 'potluck_items', 'potluck_contributions', 'event_bills'] loop
    if not exists (select 1 from pg_publication_tables
                   where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = t) then
      execute format('alter publication supabase_realtime add table public.%I', t);
    end if;
  end loop;
end $$;

notify pgrst, 'reload schema';
