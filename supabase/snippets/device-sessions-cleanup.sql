-- =============================================================================
-- Krowd — "Signed-in devices": clean up duplicates. Safe to run any number of times
-- (SQL Editor), after `npx supabase db push` has applied 20261221000001_device_ids.sql.
-- =============================================================================

-- 1. Device rows whose session already ended (one was left behind per old sign-in).
delete from public.user_devices d
where not exists (select 1 from auth.sessions s where s.id = d.session_id);

-- 2. Same device signed in several times (rows that already carry a device_id):
--    keep the newest session, end the older ones.
with ranked as (
  select session_id,
         row_number() over (partition by user_id, device_id order by last_seen desc) as rn
  from public.user_devices
  where device_id is not null
)
delete from auth.sessions s using ranked r
where r.session_id = s.id and r.rn > 1;

delete from public.user_devices d
where not exists (select 1 from auth.sessions s where s.id = d.session_id);

-- 3. Constraint (also created by the migration): one row per (user, device).
create unique index if not exists user_devices_user_device_key
  on public.user_devices (user_id, device_id) where device_id is not null;

-- 4. Check: live sessions per user, and how many rows Settings will show.
select s.user_id,
       count(*) as live_sessions,
       count(distinct coalesce(d.device_id, s.id::text)) as devices_listed
from auth.sessions s
left join public.user_devices d on d.session_id = s.id
where s.not_after is null or s.not_after > now()
group by s.user_id
order by live_sessions desc;
