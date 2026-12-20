-- =============================================================================
-- Settings → connected devices.
-- Supabase keeps one row per signed-in device in auth.sessions, but its user agent
-- is just the HTTP client ("okhttp/4.12"). The app names its own session here
-- ("Pixel 8 · Android 15"), and my_sessions() joins the two so only live sessions show.
-- =============================================================================

create table public.user_devices (
  session_id uuid primary key,
  user_id uuid not null references auth.users on delete cascade,
  label text not null check (char_length(label) <= 80),
  platform text not null check (platform in ('ios', 'android', 'web')),
  last_seen timestamptz not null default now()
);

create index user_devices_user_idx on public.user_devices (user_id);

-- No client policies: rows are written and read only through the functions below.
alter table public.user_devices enable row level security;

-- Called by the app on start; names the session the caller is using right now.
create or replace function public.touch_device(p_label text, p_platform text)
returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_session uuid := nullif(auth.jwt() ->> 'session_id', '')::uuid;
begin
  if auth.uid() is null or v_session is null then
    return;
  end if;

  insert into public.user_devices (session_id, user_id, label, platform, last_seen)
  values (v_session, auth.uid(), left(p_label, 80), p_platform, now())
  on conflict (session_id) do update
    set label = excluded.label, platform = excluded.platform, last_seen = now()
    where public.user_devices.user_id = auth.uid();

  -- Forget devices whose session has ended.
  delete from public.user_devices d
  where d.user_id = auth.uid()
    and not exists (select 1 from auth.sessions s where s.id = d.session_id);
end $$;

create or replace function public.my_sessions()
returns table (
  id uuid,
  label text,
  platform text,
  user_agent text,
  created_at timestamptz,
  last_active timestamptz,
  is_current boolean
)
language plpgsql stable security definer set search_path = '' as $$
begin
  return query
    select
      s.id,
      d.label,
      d.platform,
      s.user_agent,
      s.created_at,
      greatest(s.created_at, s.updated_at, s.refreshed_at at time zone 'utc', d.last_seen),
      s.id::text = coalesce(auth.jwt() ->> 'session_id', '')
    from auth.sessions s
    left join public.user_devices d on d.session_id = s.id
    where s.user_id = auth.uid()
    order by 7 desc, 6 desc;
end $$;

-- Signs one of my other devices out. Its refresh token dies with the session,
-- so that device is logged out at its next token refresh (within the hour).
create or replace function public.revoke_session(p_session uuid)
returns void
language plpgsql security definer set search_path = '' as $$
begin
  delete from auth.sessions where id = p_session and user_id = auth.uid();
  delete from public.user_devices where session_id = p_session and user_id = auth.uid();
end $$;

revoke all on function public.touch_device(text, text) from public, anon;
revoke all on function public.my_sessions() from public, anon;
revoke all on function public.revoke_session(uuid) from public, anon;
grant execute on function public.touch_device(text, text) to authenticated;
grant execute on function public.my_sessions() to authenticated;
grant execute on function public.revoke_session(uuid) to authenticated;
