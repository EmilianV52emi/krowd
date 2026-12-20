-- =============================================================================
-- Share a Discover post with friends inside PYPA: they get a notification
-- "Ana invited you to Karaoke at Manuc's Inn" that opens the post.
--
-- Only posts the recipient can actually open: public parties, and outings they
-- are allowed to see. Only to your friends. The same post from the same person
-- reaches someone at most once a day, so the bell can't be spammed.
-- =============================================================================

alter table public.notifications drop constraint notifications_kind_check;
alter table public.notifications add constraint notifications_kind_check check (kind in (
  'friend_request', 'friend_accepted', 'event_invite', 'rsvp', 'potluck_claim',
  'outing_invite', 'outing_join', 'event_reminder', 'outing_cancelled', 'outing_changed',
  'post_shared'
));

-- Returns how many people were notified (friends who already got it today are skipped).
create or replace function public.share_post(p_event uuid default null, p_outing uuid default null, p_to uuid[] default '{}')
returns int language plpgsql security definer set search_path = public as $$
declare
  me uuid := auth.uid();
  v_title text;
  v_starts timestamptz;
  v_owner uuid;
  v_vis public.outing_visibility;
  v_sent int;
begin
  if me is null then raise exception 'Sign in first'; end if;
  if (p_event is null) = (p_outing is null) then raise exception 'Share one party or one night out'; end if;
  if coalesce(array_length(p_to, 1), 0) > 300 then raise exception 'Too many people at once'; end if;

  if p_event is not null then
    select e.title, e.starts_at, e.host_id into v_title, v_starts, v_owner
    from events e
    where e.id = p_event
      and e.visibility = 'public'
      and e.starts_at > now() - interval '3 hours'
      and not is_blocked(me, e.host_id);
    if not found then raise exception 'This party can''t be shared'; end if;
  else
    select o.venue_name, o.starts_at, o.author_id, o.visibility into v_title, v_starts, v_owner, v_vis
    from outings o
    where o.id = p_outing
      and o.expires_at > now()
      and not is_blocked(me, o.author_id)
      and (o.author_id = me
           or o.visibility = 'nearby'
           or (o.visibility = 'friends' and are_friends(me, o.author_id))
           or (o.visibility = 'specific' and exists (
                 select 1 from outing_audience a where a.outing_id = o.id and a.user_id = me)));
    if not found then raise exception 'This night out can''t be shared'; end if;
  end if;

  insert into notifications (user_id, actor_id, kind, event_id, outing_id, data)
  select r, me, 'post_shared', p_event, p_outing, jsonb_build_object('title', v_title, 'starts_at', v_starts)
  from (select distinct unnest(p_to) as r) t
  where r <> me
    and are_friends(me, r)
    and not is_blocked(r, v_owner)
    -- a friends-only or picked-friends outing only goes to people who may open it
    and (p_outing is null
         or r = v_owner
         or v_vis = 'nearby'
         or (v_vis = 'friends' and are_friends(r, v_owner))
         or (v_vis = 'specific' and exists (select 1 from outing_audience a where a.outing_id = p_outing and a.user_id = r)))
    and not exists (
      select 1 from notifications n
      where n.user_id = r and n.actor_id = me and n.kind = 'post_shared'
        and n.event_id is not distinct from p_event and n.outing_id is not distinct from p_outing
        and n.created_at > now() - interval '1 day');
  get diagnostics v_sent = row_count;
  return v_sent;
end;
$$;

revoke execute on function public.share_post(uuid, uuid, uuid[]) from public, anon;
grant execute on function public.share_post(uuid, uuid, uuid[]) to authenticated;
