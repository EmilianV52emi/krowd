-- =============================================================================
-- Cancelling and moving a night out.
--   · Cancel (delete) any time: everyone who said "I'm coming" gets "X cancelled".
--   · Move the place and/or time once, and not in the last 5 hours before it starts:
--     everyone coming gets "X moved it". Other edits go through nothing else —
--     the direct UPDATE policy is gone, so the once-only rule can't be bypassed.
-- =============================================================================

alter table public.outings add column changed_at timestamptz;

-- Same columns as before, plus changed_at at the end (so the app knows a move was used).
create or replace view public.outing_cards with (security_invoker = true) as
select
  o.id, o.author_id, o.venue_name, o.address, o.google_place_id, o.lat, o.lng, o.city,
  o.message, o.starts_at, o.expires_at, o.visibility, o.created_at,
  p.display_name as author_name, p.username as author_username, p.avatar_url as author_avatar,
  (select count(*) from public.outing_joins j where j.outing_id = o.id) as join_count,
  exists (select 1 from public.outing_joins j where j.outing_id = o.id and j.user_id = auth.uid()) as joined_by_me,
  o.place_photo_url,
  o.changed_at
from public.outings o
join public.profiles p on p.id = o.author_id;

alter table public.notifications drop constraint notifications_kind_check;
alter table public.notifications add constraint notifications_kind_check check (kind in (
  'friend_request', 'friend_accepted', 'event_invite', 'rsvp', 'potluck_claim',
  'outing_invite', 'outing_join', 'event_reminder', 'outing_cancelled', 'outing_changed'
));

drop policy outings_update on public.outings;

-- Before the row goes, tell everyone who joined. Only when the author cancels a night
-- that hasn't ended — the hourly purge of expired outings stays silent.
-- The notice keeps no link to the outing (it's being deleted); the place and time travel in data.
create or replace function public.tg_outing_cancelled()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is distinct from old.author_id or old.expires_at <= now() then
    return old;
  end if;
  insert into notifications (user_id, actor_id, kind, data)
  select j.user_id, old.author_id, 'outing_cancelled',
         jsonb_build_object('venue', old.venue_name, 'starts_at', old.starts_at)
  from outing_joins j
  where j.outing_id = old.id and j.user_id <> old.author_id;
  return old;
end;
$$;
create trigger outing_cancelled before delete on public.outings
  for each row execute function public.tg_outing_cancelled();

create or replace function public.change_outing(
  p_outing uuid,
  p_starts_at timestamptz,
  p_venue_name text default null,
  p_lat double precision default null,
  p_lng double precision default null,
  p_address text default null,
  p_google_place_id text default null,
  p_city text default null,
  p_place_photo_url text default null
) returns void language plpgsql security definer set search_path = public as $$
declare
  o outings;
  v_moved_place boolean := p_lat is not null and p_lng is not null;
begin
  select * into o from outings where id = p_outing for update;
  if not found or o.author_id is distinct from auth.uid() then
    raise exception 'Only the person going out can change it';
  end if;
  if o.changed_at is not null then
    raise exception 'already_changed';
  end if;
  if o.starts_at - now() < interval '5 hours' then
    raise exception 'too_late';
  end if;
  if p_starts_at <= now() then
    raise exception 'Pick a time in the future';
  end if;
  if not v_moved_place and p_starts_at = o.starts_at then
    raise exception 'Nothing to change';
  end if;

  update outings set
    starts_at = p_starts_at,
    -- keep the same length of night
    expires_at = p_starts_at + (o.expires_at - o.starts_at),
    venue_name = case when v_moved_place then p_venue_name else venue_name end,
    lat = case when v_moved_place then p_lat else lat end,
    lng = case when v_moved_place then p_lng else lng end,
    address = case when v_moved_place then p_address else address end,
    google_place_id = case when v_moved_place then p_google_place_id else google_place_id end,
    city = case when v_moved_place then p_city else city end,
    place_photo_url = case when v_moved_place then p_place_photo_url else place_photo_url end,
    changed_at = now()
  where id = p_outing;

  insert into notifications (user_id, actor_id, kind, outing_id, data)
  select j.user_id, o.author_id, 'outing_changed', o.id,
         jsonb_build_object(
           'venue', case when v_moved_place then p_venue_name else o.venue_name end,
           'starts_at', p_starts_at,
           'moved_place', v_moved_place,
           'moved_time', p_starts_at <> o.starts_at)
  from outing_joins j
  where j.outing_id = o.id and j.user_id <> o.author_id;
end;
$$;

revoke all on function public.change_outing(uuid, timestamptz, text, double precision, double precision, text, text, text, text) from public, anon;
grant execute on function public.change_outing(uuid, timestamptz, text, double precision, double precision, text, text, text, text) to authenticated;
