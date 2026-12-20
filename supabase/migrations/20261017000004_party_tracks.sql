-- =============================================================================
-- "Music for the night": guests share Spotify / YouTube links (songs or playlists)
-- instead of filling in the old music questionnaire. Everyone on the guest list sees
-- them on the party page. The old rsvp_music / vibe_cache data stays but isn't used.
-- =============================================================================

create table public.event_tracks (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.events on delete cascade,
  user_id uuid not null default auth.uid() references public.profiles on delete cascade,
  url text not null check (
    char_length(url) <= 500
    and url ~* '^https://((open\.)?spotify\.com|spotify\.link|(www\.|m\.|music\.)?youtube\.com|youtu\.be)/'
  ),
  platform text not null check (platform in ('spotify', 'youtube', 'youtube_music')),
  kind text not null default 'track' check (kind in ('track', 'playlist', 'album', 'artist', 'video', 'other')),
  -- Read from the platform's oEmbed when shared; best-effort, may stay empty.
  title text check (char_length(title) <= 200),
  thumbnail_url text check (char_length(thumbnail_url) <= 1000),
  created_at timestamptz not null default now(),
  unique (event_id, user_id, url)
);
create index event_tracks_event_idx on public.event_tracks (event_id, created_at);

-- At most 10 links per guest per party.
create or replace function public.tg_track_limit()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if (select count(*) from event_tracks where event_id = new.event_id and user_id = new.user_id) >= 10 then
    raise exception 'You can share up to 10 links per party';
  end if;
  return new;
end;
$$;
create trigger track_limit before insert on public.event_tracks
  for each row execute function public.tg_track_limit();

alter table public.event_tracks enable row level security;

create policy tracks_read on public.event_tracks for select to authenticated
  using (public.is_event_member(event_id));
-- Guests who said going or maybe (the same people who can bring something).
create policy tracks_insert on public.event_tracks for insert to authenticated
  with check (user_id = auth.uid() and public.can_bring(event_id));
create policy tracks_delete on public.event_tracks for delete to authenticated
  using (user_id = auth.uid() or public.is_event_host(event_id));

alter publication supabase_realtime add table public.event_tracks;
