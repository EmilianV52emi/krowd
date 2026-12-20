-- =============================================================================
-- Settings → "Signed-in devices": one row per real device, not one per sign-in.
--
-- Before: user_devices was keyed only by the auth session, so every sign-in on the
-- same phone added a row (and an orphan once that session ended). The app now sends
-- a device_id it keeps in local storage for good (it survives sign-out), so:
--   * touch_device() ends this device's older sessions and their rows (they can no
--     longer be used: the device holds only its newest session);
--   * my_sessions() lists only live sessions, one per device, the newest per device;
--   * a unique index keeps it that way.
-- =============================================================================

alter table public.user_devices
  add column if not exists device_id text check (char_length(device_id) between 8 and 64);

-- Rows whose session already ended (they were only cleaned up opportunistically).
delete from public.user_devices d
where not exists (select 1 from auth.sessions s where s.id = d.session_id);

create unique index if not exists user_devices_user_device_key
  on public.user_devices (user_id, device_id) where device_id is not null;

-- Old 2-argument version: the new one keeps p_label/p_platform first, so app versions
-- still cached in a PWA keep working (p_device_id defaults to null).
drop function if exists public.touch_device(text, text);

create or replace function public.touch_device(p_label text, p_platform text, p_device_id text default null)
returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_session uuid := nullif(auth.jwt() ->> 'session_id', '')::uuid;
  v_device text := nullif(left(btrim(p_device_id), 64), '');
begin
  if auth.uid() is null or v_session is null then
    return;
  end if;
  if v_device is not null and char_length(v_device) < 8 then
    v_device := null;
  end if;

  if v_device is not null then
    -- This device signed in again: its earlier sessions are dead weight. End them
    -- (their refresh tokens die with them) and drop their rows, freeing the unique key.
    delete from auth.sessions s
    using public.user_devices d
    where d.session_id = s.id
      and d.user_id = auth.uid()
      and d.device_id = v_device
      and d.session_id <> v_session;
    delete from public.user_devices
    where user_id = auth.uid() and device_id = v_device and session_id <> v_session;
  end if;

  insert into public.user_devices (session_id, user_id, label, platform, device_id, last_seen)
  values (v_session, auth.uid(), left(p_label, 80), p_platform, v_device, now())
  on conflict (session_id) do update
    set label = excluded.label,
        platform = excluded.platform,
        device_id = coalesce(excluded.device_id, public.user_devices.device_id),
        last_seen = now()
    where public.user_devices.user_id = auth.uid();

  -- Forget devices whose session has ended.
  delete from public.user_devices d
  where d.user_id = auth.uid()
    and not exists (select 1 from auth.sessions s where s.id = d.session_id);
end $$;

-- Live sessions only (not expired), one per device: the current one, else the most
-- recently used. Sessions the app never named (no device row) are listed on their own.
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
    select x.id, x.label, x.platform, x.user_agent, x.created_at, x.last_active, x.is_current
    from (
      select distinct on (coalesce(d.device_id, s.id::text))
        s.id,
        d.label,
        d.platform,
        s.user_agent,
        s.created_at,
        greatest(s.created_at, s.updated_at, s.refreshed_at at time zone 'utc', d.last_seen) as last_active,
        s.id::text = coalesce(auth.jwt() ->> 'session_id', '') as is_current
      from auth.sessions s
      left join public.user_devices d on d.session_id = s.id
      where s.user_id = auth.uid()
        and (s.not_after is null or s.not_after > now())
      order by coalesce(d.device_id, s.id::text),
               (s.id::text = coalesce(auth.jwt() ->> 'session_id', '')) desc,
               greatest(s.created_at, s.updated_at, s.refreshed_at at time zone 'utc', d.last_seen) desc
    ) x
    order by x.is_current desc, x.last_active desc;
end $$;

revoke all on function public.touch_device(text, text, text) from public, anon;
revoke all on function public.my_sessions() from public, anon;
grant execute on function public.touch_device(text, text, text) to authenticated;
grant execute on function public.my_sessions() to authenticated;
