-- =============================================================================
-- 1. "Who brings what": the host only creates categories (potluck_items now
--    act as categories, qty_needed is ignored); guests write what they bring.
-- 2. Friend groups — personal lists like playlists ("Uni", "High school").
-- 3. Discover feed: banner (custom upload or the venue's Google photo) and
--    ticket price.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. WHO BRINGS WHAT
-- -----------------------------------------------------------------------------
create table public.potluck_contributions (
  id uuid primary key default gen_random_uuid(),
  item_id uuid not null references public.potluck_items on delete cascade,
  event_id uuid not null references public.events on delete cascade, -- denormalized for realtime filters
  user_id uuid not null default auth.uid() references public.profiles on delete cascade,
  body text not null check (char_length(btrim(body)) between 1 and 120),
  created_at timestamptz not null default now()
);
create index potluck_contributions_event_idx on public.potluck_contributions (event_id);

alter table public.potluck_contributions enable row level security;

create or replace function public.can_bring(eid uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from event_guests
    where event_id = eid and user_id = auth.uid() and status in ('going', 'maybe')
  );
$$;

create policy contributions_read on public.potluck_contributions for select to authenticated
  using (public.is_event_member(event_id));
create policy contributions_insert on public.potluck_contributions for insert to authenticated
  with check (
    user_id = auth.uid()
    and public.can_bring(event_id)
    and exists (select 1 from public.potluck_items i where i.id = item_id and i.event_id = potluck_contributions.event_id)
  );
create policy contributions_update on public.potluck_contributions for update to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid() and public.can_bring(event_id));
create policy contributions_delete on public.potluck_contributions for delete to authenticated
  using (user_id = auth.uid() or public.is_event_host(event_id));

-- Tell the host what someone is bringing.
create or replace function public.tg_contribution_notify()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_host uuid;
  v_category text;
begin
  select e.host_id, i.name into v_host, v_category
  from potluck_items i join events e on e.id = i.event_id
  where i.id = new.item_id;
  if v_host is distinct from new.user_id then
    insert into notifications (user_id, actor_id, kind, event_id, data)
    values (v_host, new.user_id, 'potluck_claim', new.event_id,
            jsonb_build_object('item', new.body, 'category', v_category));
  end if;
  return new;
end;
$$;
create trigger contribution_notify after insert on public.potluck_contributions
  for each row execute function public.tg_contribution_notify();

-- Someone who can't come (or leaves) isn't bringing anything any more.
create or replace function public.tg_guest_drop_contributions()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'DELETE' then
    delete from potluck_contributions where event_id = old.event_id and user_id = old.user_id;
    return old;
  end if;
  if new.status = 'declined' then
    delete from potluck_contributions where event_id = new.event_id and user_id = new.user_id;
  end if;
  return new;
end;
$$;
create trigger guest_drop_contributions after update of status or delete on public.event_guests
  for each row execute function public.tg_guest_drop_contributions();

alter publication supabase_realtime add table public.potluck_contributions;

-- -----------------------------------------------------------------------------
-- 2. FRIEND GROUPS — private to their owner, members must be friends
-- -----------------------------------------------------------------------------
create table public.friend_groups (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references public.profiles on delete cascade,
  name text not null check (char_length(btrim(name)) between 1 and 40),
  color text not null default 'amber' check (color in ('amber', 'rose', 'sage', 'cream')),
  created_at timestamptz not null default now()
);
create index friend_groups_owner_idx on public.friend_groups (owner_id);

create table public.friend_group_members (
  group_id uuid not null references public.friend_groups on delete cascade,
  user_id uuid not null references public.profiles on delete cascade,
  added_at timestamptz not null default now(),
  primary key (group_id, user_id)
);
create index friend_group_members_user_idx on public.friend_group_members (user_id);

alter table public.friend_groups enable row level security;
alter table public.friend_group_members enable row level security;

create or replace function public.is_group_owner(gid uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from friend_groups where id = gid and owner_id = auth.uid());
$$;

create policy groups_own on public.friend_groups for all to authenticated
  using (owner_id = auth.uid()) with check (owner_id = auth.uid());

create policy group_members_read on public.friend_group_members for select to authenticated
  using (public.is_group_owner(group_id));
create policy group_members_insert on public.friend_group_members for insert to authenticated
  with check (public.is_group_owner(group_id) and public.are_friends(auth.uid(), user_id));
create policy group_members_delete on public.friend_group_members for delete to authenticated
  using (public.is_group_owner(group_id));

-- Unfriending or blocking takes each person out of the other's groups.
create or replace function public.tg_friendship_ended()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'UPDATE' and new.status <> 'blocked' then return new; end if;
  delete from friend_group_members m
  using friend_groups g
  where m.group_id = g.id
    and ((g.owner_id = old.user_a and m.user_id = old.user_b)
      or (g.owner_id = old.user_b and m.user_id = old.user_a));
  return coalesce(new, old);
end;
$$;
create trigger friendship_ended after update of status or delete on public.friendships
  for each row execute function public.tg_friendship_ended();

-- -----------------------------------------------------------------------------
-- 3. FEED: banner + ticket price
-- -----------------------------------------------------------------------------
alter table public.events
  add column ticket_price numeric(8, 2) check (ticket_price >= 0 and ticket_price <= 100000),
  -- The venue's Google photo, filled when the host picks a place (cover_url, if set, wins).
  add column place_photo_url text,
  -- True when the place is a business (club, bar…): its name may be shown before joining.
  add column venue_public boolean not null default false;

alter table public.outings add column place_photo_url text;

create or replace view public.outing_cards with (security_invoker = true) as
select
  o.id, o.author_id, o.venue_name, o.address, o.google_place_id, o.lat, o.lng, o.city,
  o.message, o.starts_at, o.expires_at, o.visibility, o.created_at,
  p.display_name as author_name, p.username as author_username, p.avatar_url as author_avatar,
  (select count(*) from public.outing_joins j where j.outing_id = o.id) as join_count,
  exists (select 1 from public.outing_joins j where j.outing_id = o.id and j.user_id = auth.uid()) as joined_by_me,
  o.place_photo_url
from public.outings o
join public.profiles p on p.id = o.author_id;

drop function public.create_outing(text, double precision, double precision, timestamptz, public.outing_visibility,
                                   text, text, text, text, timestamptz, uuid[]);
create function public.create_outing(
  p_venue_name text,
  p_lat double precision,
  p_lng double precision,
  p_starts_at timestamptz,
  p_visibility public.outing_visibility,
  p_address text default null,
  p_google_place_id text default null,
  p_city text default null,
  p_message text default null,
  p_expires_at timestamptz default null,
  p_audience uuid[] default '{}',
  p_place_photo_url text default null
) returns uuid language plpgsql security invoker set search_path = public as $$
declare
  v_id uuid;
begin
  if p_visibility = 'specific' and coalesce(array_length(p_audience, 1), 0) = 0 then
    raise exception 'Pick at least one friend';
  end if;

  insert into outings (venue_name, lat, lng, starts_at, expires_at, visibility,
                       address, google_place_id, city, message, place_photo_url)
  values (p_venue_name, p_lat, p_lng, p_starts_at,
          coalesce(p_expires_at, p_starts_at + interval '10 hours'),
          p_visibility, p_address, p_google_place_id, p_city, p_message, p_place_photo_url)
  returning id into v_id;

  if p_visibility = 'specific' then
    insert into outing_audience (outing_id, user_id)
    select v_id, unnest(p_audience);   -- audience_insert policy enforces friends-only
  end if;

  return v_id;
end;
$$;

-- Discover cards gain banner, price and (for real venues) the venue name.
drop function public.discover_events(double precision, double precision, double precision);
create function public.discover_events(
  p_lat double precision,
  p_lng double precision,
  p_radius_m double precision default 10000
) returns table (
  id uuid, title text, theme text, starts_at timestamptz, area text,
  host_id uuid, host_name text, host_avatar text,
  going_count int, capacity smallint, distance_m double precision,
  approx_lat double precision, approx_lng double precision, joined boolean,
  venue_name text, banner_url text, ticket_price numeric
)
language sql stable security definer set search_path = public, extensions as $$
  select e.id, e.title, e.theme, e.starts_at, e.area,
         e.host_id, p.display_name, p.avatar_url,
         event_headcount(e.id), e.capacity,
         st_distance(e.location, st_setsrid(st_makepoint(p_lng, p_lat), 4326)::geography),
         round(e.lat::numeric, 2)::double precision, round(e.lng::numeric, 2)::double precision,
         exists (select 1 from event_guests g where g.event_id = e.id and g.user_id = auth.uid()),
         case when e.venue_public then e.place_name end,
         coalesce(e.cover_url, case when e.venue_public then e.place_photo_url end),
         e.ticket_price
  from events e
  join profiles p on p.id = e.host_id
  where e.visibility = 'public'
    and e.starts_at > now() - interval '3 hours'
    and e.location is not null
    and auth.uid() is not null
    and not is_blocked(auth.uid(), e.host_id)
    and st_dwithin(
      e.location,
      st_setsrid(st_makepoint(p_lng, p_lat), 4326)::geography,
      least(greatest(p_radius_m, 500), 50000)
    )
  order by e.starts_at
  limit 100;
$$;

drop function public.public_event_preview(uuid);
create function public.public_event_preview(p_event uuid)
returns table (
  id uuid, title text, theme text, description text, starts_at timestamptz, area text,
  host_id uuid, host_name text, host_avatar text, going_count int, capacity smallint,
  approx_lat double precision, approx_lng double precision,
  venue_name text, banner_url text, ticket_price numeric
)
language sql stable security definer set search_path = public as $$
  select e.id, e.title, e.theme, e.description, e.starts_at, e.area,
         e.host_id, p.display_name, p.avatar_url, event_headcount(e.id), e.capacity,
         round(e.lat::numeric, 2)::double precision, round(e.lng::numeric, 2)::double precision,
         case when e.venue_public then e.place_name end,
         coalesce(e.cover_url, case when e.venue_public then e.place_photo_url end),
         e.ticket_price
  from events e
  join profiles p on p.id = e.host_id
  where e.id = p_event
    and e.visibility = 'public'
    and e.starts_at > now() - interval '3 hours'
    and auth.uid() is not null
    and not is_blocked(auth.uid(), e.host_id);
$$;

revoke execute on function public.discover_events(double precision, double precision, double precision) from public, anon;
revoke execute on function public.public_event_preview(uuid) from public, anon;
grant execute on function public.discover_events(double precision, double precision, double precision) to authenticated;
grant execute on function public.public_event_preview(uuid) to authenticated;

-- Custom banners: covers/<uid>/<file>, publicly readable like avatars.
insert into storage.buckets (id, name, public)
values ('covers', 'covers', true)
on conflict (id) do nothing;

create policy covers_read on storage.objects for select to authenticated
  using (bucket_id = 'covers');
create policy covers_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'covers' and (storage.foldername(name))[1] = auth.uid()::text);
create policy covers_update on storage.objects for update to authenticated
  using (bucket_id = 'covers' and (storage.foldername(name))[1] = auth.uid()::text);
create policy covers_delete on storage.objects for delete to authenticated
  using (bucket_id = 'covers' and (storage.foldername(name))[1] = auth.uid()::text);
