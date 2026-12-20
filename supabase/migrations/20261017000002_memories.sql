-- =============================================================================
-- "I was there" — parties on your profile, Instagram-style, with your own photo.
-- You can only post one if you'd said you were going and the party has started.
-- Each post keeps a copy of the party's name, date, place and banner, so it stays
-- on your profile even if the host deletes the party later, and anyone visiting your
-- profile can see it without being on that guest list.
-- =============================================================================

create table public.event_memories (
  id uuid primary key default gen_random_uuid(),
  event_id uuid references public.events on delete set null,
  user_id uuid not null default auth.uid() references public.profiles on delete cascade,
  photo_url text check (char_length(photo_url) <= 1000),
  caption text check (char_length(caption) <= 300),
  -- copied from the party when posted
  title text not null,
  starts_at timestamptz not null,
  place_name text,
  banner_url text,
  created_at timestamptz not null default now(),
  unique (event_id, user_id)
);
create index event_memories_user_idx on public.event_memories (user_id, starts_at desc);

create or replace function public.can_post_memory(p_event uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1
    from event_guests g
    join events e on e.id = g.event_id
    where g.event_id = p_event
      and g.user_id = auth.uid()
      and g.status = 'going'
      and e.starts_at <= now()
  );
$$;

-- Fills the copy on insert and keeps it (and the party link) fixed on edits.
-- A home party shows its area, never the street address.
create or replace function public.tg_memory_snapshot()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  e events;
begin
  if tg_op = 'UPDATE' then
    -- Only the party's deletion may unlink it (on delete set null).
    if new.event_id is not null then new.event_id := old.event_id; end if;
    new.user_id := old.user_id;
    new.title := old.title;
    new.starts_at := old.starts_at;
    new.place_name := old.place_name;
    new.banner_url := old.banner_url;
    new.created_at := old.created_at;
    return new;
  end if;

  select * into e from events where id = new.event_id;
  if not found then raise exception 'Party not found'; end if;
  new.title := e.title;
  new.starts_at := e.starts_at;
  new.place_name := case when e.place_photo_url is not null then e.place_name else e.area end;
  new.banner_url := coalesce(e.cover_url, e.place_photo_url);
  return new;
end;
$$;
create trigger memory_snapshot before insert or update on public.event_memories
  for each row execute function public.tg_memory_snapshot();

alter table public.event_memories enable row level security;

-- Public on your profile, like your name and photo (your friends list is the private part).
-- Hidden from anyone either of you blocked.
create policy memories_read on public.event_memories for select to authenticated
  using (user_id = auth.uid() or not public.is_blocked(auth.uid(), user_id));
create policy memories_insert on public.event_memories for insert to authenticated
  with check (user_id = auth.uid() and public.can_post_memory(event_id));
create policy memories_update on public.event_memories for update to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy memories_delete on public.event_memories for delete to authenticated
  using (user_id = auth.uid());

-- Photos: memories/<uid>/<file>, publicly readable like avatars and covers.
insert into storage.buckets (id, name, public)
values ('memories', 'memories', true)
on conflict (id) do nothing;
create policy memories_photo_read on storage.objects for select to authenticated
  using (bucket_id = 'memories');
create policy memories_photo_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'memories' and (storage.foldername(name))[1] = auth.uid()::text);
create policy memories_photo_update on storage.objects for update to authenticated
  using (bucket_id = 'memories' and (storage.foldername(name))[1] = auth.uid()::text);
create policy memories_photo_delete on storage.objects for delete to authenticated
  using (bucket_id = 'memories' and (storage.foldername(name))[1] = auth.uid()::text);
