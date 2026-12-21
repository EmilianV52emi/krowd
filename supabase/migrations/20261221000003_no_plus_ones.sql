-- =============================================================================
-- "+1s" are gone from the app: a guest who wants to bring a friend sends them the
-- invite link instead, so everyone at the party is a person on the list.
-- The column stays (rsvp(), join and capacity code read it) but is always 0:
-- old app versions (and the demo reset) may still send a number, and it's ignored.
-- Safe to run more than once.
-- =============================================================================

create or replace function public.tg_guest_no_plus_ones()
returns trigger language plpgsql set search_path = public as $$
begin
  new.plus_ones := 0;
  return new;
end $$;
revoke execute on function public.tg_guest_no_plus_ones() from public, anon, authenticated;

drop trigger if exists guest_no_plus_ones on public.event_guests;
create trigger guest_no_plus_ones before insert or update on public.event_guests
  for each row execute function public.tg_guest_no_plus_ones();

-- Existing +1s stop counting toward headcount, capacity and the music vibe.
update public.event_guests set plus_ones = 0 where plus_ones <> 0;
