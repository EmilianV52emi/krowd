-- =============================================================================
-- Party app — core schema
-- Every user is equal: permissions derive only from relationships
-- (author / host / guest / friend / nearby), never from roles.
-- =============================================================================

create extension if not exists postgis with schema extensions;

-- -----------------------------------------------------------------------------
-- PROFILES
-- -----------------------------------------------------------------------------
create table public.profiles (
  id uuid primary key references auth.users on delete cascade,
  username text unique not null check (username ~ '^[a-z0-9_]{3,20}$'),
  display_name text not null check (char_length(display_name) between 1 and 50),
  avatar_url text,
  bio text check (char_length(bio) <= 160),
  home_city text,
  base_music jsonb not null default '{}'::jsonb,   -- default taste, pre-fills the RSVP form
  created_at timestamptz not null default now()
);

-- Push tokens live apart from profiles so they are never readable by others.
create table public.push_tokens (
  user_id uuid primary key references public.profiles on delete cascade,
  token text not null,
  updated_at timestamptz not null default now()
);

-- -----------------------------------------------------------------------------
-- FRIENDSHIPS — one row per pair, canonical order (user_a < user_b)
-- 'blocked' rows use requested_by as the blocker.
-- -----------------------------------------------------------------------------
create type public.friend_status as enum ('pending', 'accepted', 'blocked');

create table public.friendships (
  user_a uuid not null references public.profiles on delete cascade,
  user_b uuid not null references public.profiles on delete cascade,
  requested_by uuid not null references public.profiles on delete cascade,
  status public.friend_status not null default 'pending',
  created_at timestamptz not null default now(),
  primary key (user_a, user_b),
  check (user_a < user_b),
  check (requested_by in (user_a, user_b))
);
create index friendships_user_b_idx on public.friendships (user_b);

create or replace function public.are_friends(a uuid, b uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from friendships
    where user_a = least(a, b) and user_b = greatest(a, b) and status = 'accepted'
  );
$$;

create or replace function public.is_blocked(a uuid, b uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from friendships
    where user_a = least(a, b) and user_b = greatest(a, b) and status = 'blocked'
  );
$$;

-- -----------------------------------------------------------------------------
-- PRIVATE EVENTS
-- -----------------------------------------------------------------------------
create table public.events (
  id uuid primary key default gen_random_uuid(),
  host_id uuid not null default auth.uid() references public.profiles on delete cascade,
  title text not null check (char_length(title) between 1 and 80),
  theme text check (char_length(theme) <= 80),
  description text check (char_length(description) <= 1000),
  starts_at timestamptz not null,
  ends_at timestamptz,
  place_name text,
  address text,
  google_place_id text,
  lat double precision,
  lng double precision,
  location extensions.geography(point, 4326) generated always as (
    case when lat is not null and lng is not null
      then extensions.st_setsrid(extensions.st_makepoint(lng, lat), 4326)::extensions.geography
    end
  ) stored,
  cover_url text,
  guest_can_invite boolean not null default false,
  invite_code text unique not null default substr(replace(gen_random_uuid()::text, '-', ''), 1, 10),
  vibe_cache jsonb,
  reminder_sent boolean not null default false,
  created_at timestamptz not null default now(),
  check (ends_at is null or ends_at > starts_at)
);
create index events_host_idx on public.events (host_id, starts_at);
create index events_starts_idx on public.events (starts_at) where reminder_sent = false;

create type public.rsvp_status as enum ('invited', 'going', 'maybe', 'declined');

create table public.event_guests (
  event_id uuid not null references public.events on delete cascade,
  user_id uuid not null references public.profiles on delete cascade,
  invited_by uuid references public.profiles on delete set null,
  status public.rsvp_status not null default 'invited',
  plus_ones smallint not null default 0 check (plus_ones between 0 and 5),
  responded_at timestamptz,
  created_at timestamptz not null default now(),
  primary key (event_id, user_id)
);
create index event_guests_user_idx on public.event_guests (user_id, status);

-- Each guest's music questionnaire. Private to its owner; only the
-- aggregated vibe (events.vibe_cache) is visible to the party.
create table public.rsvp_music (
  event_id uuid not null,
  user_id uuid not null,
  prefs jsonb not null,
  updated_at timestamptz not null default now(),
  primary key (event_id, user_id),
  foreign key (event_id, user_id) references public.event_guests (event_id, user_id) on delete cascade
);

create or replace function public.is_event_host(eid uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from events where id = eid and host_id = auth.uid());
$$;

create or replace function public.is_event_member(eid uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from event_guests where event_id = eid and user_id = auth.uid());
$$;

-- -----------------------------------------------------------------------------
-- POTLUCK
-- -----------------------------------------------------------------------------
create table public.potluck_items (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.events on delete cascade,
  name text not null check (char_length(name) between 1 and 60),
  category text not null default 'other'
    check (category in ('drinks', 'snacks', 'food', 'supplies', 'other')),
  qty_needed int not null default 1 check (qty_needed between 1 and 99),
  created_by uuid default auth.uid() references public.profiles on delete set null,
  sort int not null default 0,
  created_at timestamptz not null default now()
);
create index potluck_items_event_idx on public.potluck_items (event_id);

create table public.potluck_claims (
  item_id uuid not null references public.potluck_items on delete cascade,
  event_id uuid not null references public.events on delete cascade, -- denormalized for realtime filters
  user_id uuid not null references public.profiles on delete cascade,
  qty int not null default 1 check (qty > 0),
  created_at timestamptz not null default now(),
  primary key (item_id, user_id)
);
create index potluck_claims_event_idx on public.potluck_claims (event_id);

-- -----------------------------------------------------------------------------
-- GOING OUT / RADAR
-- -----------------------------------------------------------------------------
create type public.outing_visibility as enum ('specific', 'friends', 'nearby');

create table public.outings (
  id uuid primary key default gen_random_uuid(),
  author_id uuid not null default auth.uid() references public.profiles on delete cascade,
  venue_name text not null check (char_length(venue_name) between 1 and 80),
  address text,
  google_place_id text,
  lat double precision not null,
  lng double precision not null,
  location extensions.geography(point, 4326) generated always as (
    extensions.st_setsrid(extensions.st_makepoint(lng, lat), 4326)::extensions.geography
  ) stored,
  city text,
  message text check (char_length(message) <= 200),
  starts_at timestamptz not null,
  expires_at timestamptz not null,
  visibility public.outing_visibility not null default 'friends',
  created_at timestamptz not null default now(),
  check (expires_at > starts_at and expires_at <= starts_at + interval '24 hours')
);
create index outings_location_idx on public.outings using gist (location);
create index outings_expires_idx on public.outings (expires_at);
create index outings_author_idx on public.outings (author_id);

create table public.outing_audience (
  outing_id uuid not null references public.outings on delete cascade,
  user_id uuid not null references public.profiles on delete cascade,
  primary key (outing_id, user_id)
);
create index outing_audience_user_idx on public.outing_audience (user_id);

create table public.outing_joins (
  outing_id uuid not null references public.outings on delete cascade,
  user_id uuid not null references public.profiles on delete cascade,
  created_at timestamptz not null default now(),
  primary key (outing_id, user_id)
);

create or replace function public.is_outing_author(oid uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from outings where id = oid and author_id = auth.uid());
$$;

-- -----------------------------------------------------------------------------
-- NOTIFICATIONS (in-app inbox; a webhook on insert fans out to Expo push)
-- -----------------------------------------------------------------------------
create table public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles on delete cascade,
  actor_id uuid references public.profiles on delete cascade,
  kind text not null check (kind in (
    'friend_request', 'friend_accepted', 'event_invite', 'rsvp', 'potluck_claim',
    'outing_invite', 'outing_join', 'event_reminder'
  )),
  event_id uuid references public.events on delete cascade,
  outing_id uuid references public.outings on delete cascade,
  data jsonb not null default '{}'::jsonb,
  read_at timestamptz,
  created_at timestamptz not null default now()
);
create index notifications_user_idx on public.notifications (user_id, created_at desc);

-- -----------------------------------------------------------------------------
-- SAFETY
-- -----------------------------------------------------------------------------
create table public.reports (
  id uuid primary key default gen_random_uuid(),
  reporter_id uuid not null default auth.uid() references public.profiles on delete cascade,
  target_type text not null check (target_type in ('profile', 'event', 'outing')),
  target_id uuid not null,
  reason text not null check (char_length(reason) between 1 and 500),
  created_at timestamptz not null default now()
);

-- =============================================================================
-- ROW LEVEL SECURITY
-- =============================================================================
alter table public.profiles        enable row level security;
alter table public.push_tokens     enable row level security;
alter table public.friendships     enable row level security;
alter table public.events          enable row level security;
alter table public.event_guests    enable row level security;
alter table public.rsvp_music      enable row level security;
alter table public.potluck_items   enable row level security;
alter table public.potluck_claims  enable row level security;
alter table public.outings         enable row level security;
alter table public.outing_audience enable row level security;
alter table public.outing_joins    enable row level security;
alter table public.notifications   enable row level security;
alter table public.reports         enable row level security;

-- profiles
create policy profiles_read on public.profiles for select to authenticated
  using (not public.is_blocked(auth.uid(), id));
create policy profiles_insert on public.profiles for insert to authenticated
  with check (id = auth.uid());
create policy profiles_update on public.profiles for update to authenticated
  using (id = auth.uid()) with check (id = auth.uid());

-- push tokens: owner only
create policy push_tokens_own on public.push_tokens for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());

-- friendships: participants can read; blocks are only visible to the blocker.
-- All writes go through the friend RPCs below.
create policy friendships_read on public.friendships for select to authenticated
  using (auth.uid() in (user_a, user_b) and (status <> 'blocked' or requested_by = auth.uid()));

-- events
create policy events_read on public.events for select to authenticated
  using (host_id = auth.uid() or public.is_event_member(id));
create policy events_insert on public.events for insert to authenticated
  with check (host_id = auth.uid());
create policy events_update on public.events for update to authenticated
  using (host_id = auth.uid()) with check (host_id = auth.uid());
create policy events_delete on public.events for delete to authenticated
  using (host_id = auth.uid());

-- event_guests: members see the guest list. Invites are inserts; RSVPs go through rsvp().
create policy guests_read on public.event_guests for select to authenticated
  using (public.is_event_member(event_id));
create policy guests_invite on public.event_guests for insert to authenticated
  with check (
    invited_by = auth.uid()
    and status = 'invited'
    and public.are_friends(auth.uid(), user_id)
    and (
      public.is_event_host(event_id)
      or (public.is_event_member(event_id)
          and exists (select 1 from public.events e where e.id = event_id and e.guest_can_invite))
    )
  );
create policy guests_remove on public.event_guests for delete to authenticated
  using (
    (user_id = auth.uid() and not public.is_event_host(event_id))   -- leave
    or (public.is_event_host(event_id) and user_id <> auth.uid())   -- host removes a guest
  );

-- music answers: owner only (writes go through rsvp())
create policy rsvp_music_own on public.rsvp_music for select to authenticated
  using (user_id = auth.uid());

-- potluck
create policy items_read on public.potluck_items for select to authenticated
  using (public.is_event_member(event_id));
create policy items_host_insert on public.potluck_items for insert to authenticated
  with check (public.is_event_host(event_id));
create policy items_host_update on public.potluck_items for update to authenticated
  using (public.is_event_host(event_id)) with check (public.is_event_host(event_id));
create policy items_host_delete on public.potluck_items for delete to authenticated
  using (public.is_event_host(event_id));

create policy claims_read on public.potluck_claims for select to authenticated
  using (public.is_event_member(event_id));
create policy claims_unclaim on public.potluck_claims for delete to authenticated
  using (user_id = auth.uid() or public.is_event_host(event_id));

-- outings
create policy outings_read on public.outings for select to authenticated
  using (
    expires_at > now()
    and not public.is_blocked(auth.uid(), author_id)
    and (
      author_id = auth.uid()
      or visibility = 'nearby'
      or (visibility = 'friends' and public.are_friends(auth.uid(), author_id))
      or (visibility = 'specific' and exists (
            select 1 from public.outing_audience a
            where a.outing_id = outings.id and a.user_id = auth.uid()))
    )
  );
create policy outings_insert on public.outings for insert to authenticated
  with check (author_id = auth.uid());
create policy outings_update on public.outings for update to authenticated
  using (author_id = auth.uid()) with check (author_id = auth.uid());
create policy outings_delete on public.outings for delete to authenticated
  using (author_id = auth.uid());

create policy audience_read on public.outing_audience for select to authenticated
  using (user_id = auth.uid() or public.is_outing_author(outing_id));
create policy audience_insert on public.outing_audience for insert to authenticated
  with check (public.is_outing_author(outing_id) and public.are_friends(auth.uid(), user_id));
create policy audience_delete on public.outing_audience for delete to authenticated
  using (public.is_outing_author(outing_id));

create policy joins_read on public.outing_joins for select to authenticated
  using (exists (select 1 from public.outings o where o.id = outing_id));  -- RLS on outings applies
create policy joins_insert on public.outing_joins for insert to authenticated
  with check (
    user_id = auth.uid()
    and exists (select 1 from public.outings o where o.id = outing_id and o.author_id <> auth.uid())
  );
create policy joins_delete on public.outing_joins for delete to authenticated
  using (user_id = auth.uid());

-- notifications: owner reads & marks read; inserts only come from definer functions
create policy notifications_read on public.notifications for select to authenticated
  using (user_id = auth.uid());
create policy notifications_mark_read on public.notifications for update to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());

-- reports: write-only
create policy reports_insert on public.reports for insert to authenticated
  with check (reporter_id = auth.uid());

-- =============================================================================
-- FRIEND RPCs
-- =============================================================================
create or replace function public.send_friend_request(target uuid)
returns public.friend_status language plpgsql security definer set search_path = public as $$
declare
  me uuid := auth.uid();
  f friendships;
begin
  if me is null or target is null or target = me then
    raise exception 'Invalid user';
  end if;

  select * into f from friendships
  where user_a = least(me, target) and user_b = greatest(me, target)
  for update;

  if not found then
    insert into friendships (user_a, user_b, requested_by, status)
    values (least(me, target), greatest(me, target), me, 'pending');
    insert into notifications (user_id, actor_id, kind) values (target, me, 'friend_request');
    return 'pending';
  end if;

  if f.status = 'blocked' then
    raise exception 'Not allowed';
  end if;

  -- they already asked me: sending back accepts
  if f.status = 'pending' and f.requested_by <> me then
    update friendships set status = 'accepted'
    where user_a = f.user_a and user_b = f.user_b;
    insert into notifications (user_id, actor_id, kind) values (target, me, 'friend_accepted');
    return 'accepted';
  end if;

  return f.status;
end;
$$;

create or replace function public.respond_friend_request(other uuid, accept boolean)
returns void language plpgsql security definer set search_path = public as $$
declare
  me uuid := auth.uid();
begin
  if accept then
    update friendships set status = 'accepted'
    where user_a = least(me, other) and user_b = greatest(me, other)
      and status = 'pending' and requested_by = other;
    if found then
      insert into notifications (user_id, actor_id, kind) values (other, me, 'friend_accepted');
    end if;
  else
    delete from friendships
    where user_a = least(me, other) and user_b = greatest(me, other)
      and status = 'pending' and requested_by = other;
  end if;
end;
$$;

-- Unfriend, or cancel my outgoing request
create or replace function public.remove_friend(other uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  delete from friendships
  where user_a = least(auth.uid(), other) and user_b = greatest(auth.uid(), other)
    and status in ('pending', 'accepted');
end;
$$;

create or replace function public.block_user(other uuid)
returns void language plpgsql security definer set search_path = public as $$
declare
  me uuid := auth.uid();
begin
  if me is null or other = me then raise exception 'Invalid user'; end if;
  insert into friendships (user_a, user_b, requested_by, status)
  values (least(me, other), greatest(me, other), me, 'blocked')
  on conflict (user_a, user_b) do update set status = 'blocked', requested_by = me;
  -- a block also removes them from my outings' audiences and joins
  delete from outing_joins j using outings o
  where j.outing_id = o.id and o.author_id = me and j.user_id = other;
end;
$$;

create or replace function public.unblock_user(other uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  delete from friendships
  where user_a = least(auth.uid(), other) and user_b = greatest(auth.uid(), other)
    and status = 'blocked' and requested_by = auth.uid();
end;
$$;

-- 'none' | 'friends' | 'incoming' | 'outgoing' | 'blocked'
create or replace function public.friendship_status(other uuid)
returns text language sql stable security definer set search_path = public as $$
  select coalesce((
    select case
      when status = 'accepted' then 'friends'
      when status = 'blocked' and requested_by = auth.uid() then 'blocked'
      when status = 'blocked' then 'none'
      when requested_by = auth.uid() then 'outgoing'
      else 'incoming'
    end
    from friendships
    where user_a = least(auth.uid(), other) and user_b = greatest(auth.uid(), other)
  ), 'none');
$$;

create or replace function public.my_friends()
returns setof public.profiles language sql stable security definer set search_path = public as $$
  select p.* from friendships f
  join profiles p on p.id = case when f.user_a = auth.uid() then f.user_b else f.user_a end
  where f.status = 'accepted' and auth.uid() in (f.user_a, f.user_b)
  order by p.display_name;
$$;

create or replace function public.incoming_friend_requests()
returns setof public.profiles language sql stable security definer set search_path = public as $$
  select p.* from friendships f
  join profiles p on p.id = f.requested_by
  where f.status = 'pending' and auth.uid() in (f.user_a, f.user_b) and f.requested_by <> auth.uid()
  order by f.created_at desc;
$$;

create or replace function public.outgoing_friend_requests()
returns setof public.profiles language sql stable security definer set search_path = public as $$
  select p.* from friendships f
  join profiles p on p.id = case when f.user_a = auth.uid() then f.user_b else f.user_a end
  where f.status = 'pending' and f.requested_by = auth.uid()
  order by f.created_at desc;
$$;

create or replace function public.blocked_users()
returns setof public.profiles language sql stable security definer set search_path = public as $$
  select p.* from friendships f
  join profiles p on p.id = case when f.user_a = auth.uid() then f.user_b else f.user_a end
  where f.status = 'blocked' and f.requested_by = auth.uid();
$$;

create or replace function public.search_profiles(q text)
returns setof public.profiles language sql stable security invoker set search_path = public as $$
  select * from profiles
  where id <> auth.uid()
    and char_length(trim(q)) >= 2
    and (username ilike trim(lower(q)) || '%' or display_name ilike '%' || trim(q) || '%')
  order by (username = lower(trim(q))) desc, display_name
  limit 25;
$$;

-- =============================================================================
-- EVENT RPCs & TRIGGERS
-- =============================================================================

-- The host is always the first "going" guest.
create or replace function public.tg_event_add_host()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into event_guests (event_id, user_id, invited_by, status, responded_at)
  values (new.id, new.host_id, new.host_id, 'going', now());
  return new;
end;
$$;
create trigger event_add_host after insert on public.events
  for each row execute function public.tg_event_add_host();

create or replace function public.tg_guest_invited()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.status = 'invited' and new.invited_by is not null and new.invited_by <> new.user_id then
    insert into notifications (user_id, actor_id, kind, event_id)
    values (new.user_id, new.invited_by, 'event_invite', new.event_id);
  end if;
  return new;
end;
$$;
create trigger guest_invited after insert on public.event_guests
  for each row execute function public.tg_guest_invited();

-- Validates the RSVP music questionnaire shape.
create or replace function public.validate_music_prefs(p jsonb)
returns jsonb language plpgsql immutable as $$
declare
  n int;
begin
  if p is null then return null; end if;
  if jsonb_typeof(p -> 'genres') <> 'array' then raise exception 'genres must be an array'; end if;
  n := jsonb_array_length(p -> 'genres');
  if n < 1 or n > 3 then raise exception 'Pick between 1 and 3 genres'; end if;
  if p ? 'energy' and ((p ->> 'energy')::numeric not between 1 and 5) then
    raise exception 'energy must be 1-5';
  end if;
  if p ? 'era' and ((p ->> 'era')::numeric not between 0 and 1) then
    raise exception 'era must be 0-1';
  end if;
  if char_length(coalesce(p ->> 'request', '')) > 120 then raise exception 'Song request too long'; end if;
  return jsonb_strip_nulls(jsonb_build_object(
    'genres', p -> 'genres',
    'veto', nullif(lower(trim(p ->> 'veto')), ''),
    'energy', (p ->> 'energy')::numeric,
    'era', (p ->> 'era')::numeric,
    'request', nullif(trim(p ->> 'request'), '')
  ));
end;
$$;

create or replace function public.rsvp(
  p_event uuid,
  p_status public.rsvp_status,
  p_plus_ones int default 0,
  p_music jsonb default null
) returns void language plpgsql security definer set search_path = public as $$
declare
  me uuid := auth.uid();
  v_old public.rsvp_status;
  v_host uuid;
begin
  if p_status = 'invited' then raise exception 'Invalid RSVP status'; end if;

  select status into v_old from event_guests
  where event_id = p_event and user_id = me
  for update;
  if not found then raise exception 'You are not on the guest list for this event'; end if;

  select host_id into v_host from events where id = p_event;
  if v_host = me and p_status <> 'going' then raise exception 'The host is always going'; end if;

  update event_guests set
    status = p_status,
    plus_ones = case when p_status = 'declined' then 0 else coalesce(p_plus_ones, 0) end,
    responded_at = now()
  where event_id = p_event and user_id = me;

  if p_music is not null then
    insert into rsvp_music (event_id, user_id, prefs)
    values (p_event, me, validate_music_prefs(p_music))
    on conflict (event_id, user_id) do update set prefs = excluded.prefs, updated_at = now();
  end if;

  if p_status = 'declined' then
    delete from potluck_claims where event_id = p_event and user_id = me;
  end if;

  if me <> v_host and p_status is distinct from v_old then
    insert into notifications (user_id, actor_id, kind, event_id, data)
    values (v_host, me, 'rsvp', p_event, jsonb_build_object('status', p_status));
  end if;
end;
$$;

-- Public-safe preview for invite links (no address until you join).
create or replace function public.event_preview_by_code(p_code text)
returns table (id uuid, title text, theme text, starts_at timestamptz, host_name text, host_avatar text, guest_count bigint)
language sql stable security definer set search_path = public as $$
  select e.id, e.title, e.theme, e.starts_at, p.display_name, p.avatar_url,
         (select count(*) from event_guests g where g.event_id = e.id and g.status = 'going')
  from events e join profiles p on p.id = e.host_id
  where e.invite_code = p_code
    and e.starts_at > now() - interval '12 hours'
    and not is_blocked(auth.uid(), e.host_id);
$$;

create or replace function public.join_event_by_code(p_code text)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  v_event events;
begin
  if auth.uid() is null then raise exception 'Sign in first'; end if;
  select * into v_event from events where invite_code = p_code;
  if not found or v_event.starts_at < now() - interval '12 hours' then
    raise exception 'This invite link is invalid or expired';
  end if;
  if is_blocked(auth.uid(), v_event.host_id) then raise exception 'Not allowed'; end if;
  insert into event_guests (event_id, user_id, invited_by, status)
  values (v_event.id, auth.uid(), auth.uid(), 'invited')
  on conflict (event_id, user_id) do nothing;
  return v_event.id;
end;
$$;

create or replace function public.regenerate_invite_code(p_event uuid)
returns text language plpgsql security definer set search_path = public as $$
declare
  v_code text := substr(replace(gen_random_uuid()::text, '-', ''), 1, 10);
begin
  update events set invite_code = v_code where id = p_event and host_id = auth.uid();
  if not found then raise exception 'Only the host can do that'; end if;
  return v_code;
end;
$$;

-- =============================================================================
-- POTLUCK RPC — race-free claiming
-- p_qty = 0 releases my claim. Returns how many are still needed.
-- =============================================================================
create or replace function public.claim_item(p_item uuid, p_qty int)
returns int language plpgsql security definer set search_path = public as $$
declare
  me uuid := auth.uid();
  v_item potluck_items;
  v_taken int;
  v_host uuid;
begin
  if p_qty < 0 then raise exception 'Invalid quantity'; end if;

  -- row lock serializes concurrent claims on the same item
  select * into v_item from potluck_items where id = p_item for update;
  if not found then raise exception 'Item not found'; end if;

  if not exists (
    select 1 from event_guests
    where event_id = v_item.event_id and user_id = me and status in ('going', 'maybe')
  ) then
    raise exception 'RSVP "going" or "maybe" to bring something';
  end if;

  select coalesce(sum(qty), 0) into v_taken
  from potluck_claims where item_id = p_item and user_id <> me;

  if p_qty = 0 then
    delete from potluck_claims where item_id = p_item and user_id = me;
    return v_item.qty_needed - v_taken;
  end if;

  if v_taken + p_qty > v_item.qty_needed then
    raise exception 'Only % left to claim', greatest(v_item.qty_needed - v_taken, 0);
  end if;

  insert into potluck_claims (item_id, event_id, user_id, qty)
  values (p_item, v_item.event_id, me, p_qty)
  on conflict (item_id, user_id) do update set qty = excluded.qty;

  select host_id into v_host from events where id = v_item.event_id;
  if v_host <> me then
    insert into notifications (user_id, actor_id, kind, event_id, data)
    values (v_host, me, 'potluck_claim', v_item.event_id,
            jsonb_build_object('item', v_item.name, 'qty', p_qty));
  end if;

  return v_item.qty_needed - v_taken - p_qty;
end;
$$;

-- =============================================================================
-- MUSIC VIBE
-- Weighted, rank-scored genre votes minus vetoes; weighted-median energy;
-- weighted-mean era. Cached on events.vibe_cache by trigger.
-- =============================================================================
create or replace function public.compute_event_vibe(p_event uuid)
returns jsonb language sql stable security definer set search_path = public as $$
  with g as (
    select m.prefs as mp,
           (case when eg.status = 'going' then 1.0 else 0.5 end)
           * (1 + 0.5 * eg.plus_ones)
           * (case when eg.user_id = e.host_id then 1.5 else 1.0 end) as w
    from event_guests eg
    join events e on e.id = eg.event_id
    join rsvp_music m on m.event_id = eg.event_id and m.user_id = eg.user_id
    where eg.event_id = p_event
      and eg.status in ('going', 'maybe')
  ),
  tot as (
    select coalesce(sum(w), 0) as total, count(*) as n from g
  ),
  pos as (
    select lower(x.genre) as genre, sum(g.w * (array[1.0, 0.7, 0.5])[x.ord]) as s
    from g, jsonb_array_elements_text(g.mp -> 'genres') with ordinality as x(genre, ord)
    where x.ord <= 3
    group by 1
  ),
  neg as (
    select g.mp ->> 'veto' as genre, sum(g.w) as s
    from g where g.mp ? 'veto'
    group by 1
  ),
  scored as (
    select coalesce(pos.genre, neg.genre) as genre,
           (coalesce(pos.s, 0) - 1.5 * coalesce(neg.s, 0)) / nullif(tot.total, 0) as score,
           coalesce(neg.s, 0) as veto_w
    from pos
    full join neg on neg.genre = pos.genre
    cross join tot
  ),
  top_genres as (
    select genre, score, score / sum(score) over () as share
    from (select * from scored where score > 0 order by score desc limit 5) t
  ),
  energy as (
    select (g.mp ->> 'energy')::numeric as e, g.w,
           sum(g.w) over (order by (g.mp ->> 'energy')::numeric rows unbounded preceding) as cum,
           sum(g.w) over () as total
    from g where g.mp ? 'energy'
  )
  select jsonb_build_object(
    'respondents', (select n from tot),
    'ready', (select n from tot) >= 3,
    'genres', coalesce((
      select jsonb_agg(jsonb_build_object('genre', genre, 'pct', round(share * 100)) order by score desc)
      from top_genres
    ), '[]'::jsonb),
    'avoid', coalesce((
      select jsonb_agg(genre order by veto_w desc)
      from (select genre, veto_w from scored where veto_w > 0 order by veto_w desc limit 3) v
    ), '[]'::jsonb),
    'energy', (select e from energy where cum >= total / 2 order by e limit 1),
    'era', (select round(sum(g.w * (g.mp ->> 'era')::numeric) / nullif(sum(g.w), 0), 2)
            from g where g.mp ? 'era'),
    'requests', coalesce((
      select jsonb_agg(g.mp ->> 'request') from g where g.mp ? 'request'
    ), '[]'::jsonb),
    'computed_at', now()
  );
$$;

create or replace function public.tg_refresh_vibe()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  eid uuid := coalesce(new.event_id, old.event_id);
begin
  update events set vibe_cache = compute_event_vibe(eid) where id = eid;
  return null;
end;
$$;
create trigger refresh_vibe
  after delete or update of status, plus_ones on public.event_guests
  for each row execute function public.tg_refresh_vibe();
create trigger refresh_vibe_music
  after insert or update or delete on public.rsvp_music
  for each row execute function public.tg_refresh_vibe();

-- =============================================================================
-- OUTING RPCs, VIEW & TRIGGERS
-- =============================================================================

-- Card shape for feeds; security_invoker so outings RLS still applies.
create view public.outing_cards with (security_invoker = true) as
select
  o.id, o.author_id, o.venue_name, o.address, o.google_place_id, o.lat, o.lng, o.city,
  o.message, o.starts_at, o.expires_at, o.visibility, o.created_at,
  p.display_name as author_name, p.username as author_username, p.avatar_url as author_avatar,
  (select count(*) from public.outing_joins j where j.outing_id = o.id) as join_count,
  exists (select 1 from public.outing_joins j where j.outing_id = o.id and j.user_id = auth.uid()) as joined_by_me
from public.outings o
join public.profiles p on p.id = o.author_id;

create or replace function public.create_outing(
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
  p_audience uuid[] default '{}'
) returns uuid language plpgsql security invoker set search_path = public as $$
declare
  v_id uuid;
begin
  if p_visibility = 'specific' and coalesce(array_length(p_audience, 1), 0) = 0 then
    raise exception 'Pick at least one friend';
  end if;

  insert into outings (venue_name, lat, lng, starts_at, expires_at, visibility,
                       address, google_place_id, city, message)
  values (p_venue_name, p_lat, p_lng, p_starts_at,
          coalesce(p_expires_at, p_starts_at + interval '10 hours'),
          p_visibility, p_address, p_google_place_id, p_city, p_message)
  returning id into v_id;

  if p_visibility = 'specific' then
    insert into outing_audience (outing_id, user_id)
    select v_id, unnest(p_audience);   -- audience_insert policy enforces friends-only
  end if;

  return v_id;
end;
$$;

create or replace function public.feed_outings()
returns setof public.outing_cards language sql stable security invoker set search_path = public as $$
  select c.* from outing_cards c
  where c.author_id = auth.uid()
     or (c.visibility in ('friends', 'nearby') and are_friends(auth.uid(), c.author_id))
     or exists (select 1 from outing_audience a where a.outing_id = c.id and a.user_id = auth.uid())
  order by c.starts_at
  limit 100;
$$;

create or replace function public.nearby_outings(
  p_lat double precision,
  p_lng double precision,
  p_radius_m double precision default 10000
) returns setof public.outing_cards
language sql stable security invoker set search_path = public, extensions as $$
  select c.* from outing_cards c
  join outings o on o.id = c.id
  where c.visibility = 'nearby'
    and st_dwithin(
      o.location,
      st_setsrid(st_makepoint(p_lng, p_lat), 4326)::geography,
      least(greatest(p_radius_m, 500), 50000)
    )
  order by c.starts_at
  limit 100;
$$;

create or replace function public.tg_outing_audience_notify()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into notifications (user_id, actor_id, kind, outing_id)
  select new.user_id, o.author_id, 'outing_invite', o.id from outings o where o.id = new.outing_id;
  return new;
end;
$$;
create trigger outing_audience_notify after insert on public.outing_audience
  for each row execute function public.tg_outing_audience_notify();

create or replace function public.tg_outing_join_notify()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into notifications (user_id, actor_id, kind, outing_id)
  select o.author_id, new.user_id, 'outing_join', o.id from outings o where o.id = new.outing_id;
  return new;
end;
$$;
create trigger outing_join_notify after insert on public.outing_joins
  for each row execute function public.tg_outing_join_notify();

-- =============================================================================
-- SCHEDULED JOBS (called by pg_cron, see next migration)
-- =============================================================================
create or replace function public.send_event_reminders()
returns void language plpgsql security definer set search_path = public as $$
begin
  with due as (
    update events set reminder_sent = true
    where reminder_sent = false
      and starts_at between now() and now() + interval '2 hours'
    returning id, host_id
  )
  insert into notifications (user_id, actor_id, kind, event_id)
  select g.user_id, due.host_id, 'event_reminder', due.id
  from due join event_guests g on g.event_id = due.id
  where g.status in ('going', 'maybe');
end;
$$;

create or replace function public.purge_expired_outings()
returns void language sql security definer set search_path = public as $$
  delete from outings where expires_at < now() - interval '1 day';
$$;

-- Internal helpers should not be callable from the API.
revoke execute on function public.compute_event_vibe(uuid) from public, anon, authenticated;
revoke execute on function public.send_event_reminders() from public, anon, authenticated;
revoke execute on function public.purge_expired_outings() from public, anon, authenticated;

-- =============================================================================
-- STORAGE — avatars/<uid>/<file>
-- =============================================================================
insert into storage.buckets (id, name, public)
values ('avatars', 'avatars', true)
on conflict (id) do nothing;

create policy avatars_read on storage.objects for select to authenticated
  using (bucket_id = 'avatars');
create policy avatars_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text);
create policy avatars_update on storage.objects for update to authenticated
  using (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text);
create policy avatars_delete on storage.objects for delete to authenticated
  using (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text);

-- =============================================================================
-- REALTIME
-- =============================================================================
alter publication supabase_realtime add table
  public.potluck_items, public.potluck_claims, public.event_guests,
  public.outing_joins, public.notifications;
