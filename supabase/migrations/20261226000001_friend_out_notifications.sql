-- =============================================================================
-- "X is going out": when someone posts a night out for their friends (or for
-- anyone nearby), every friend gets a notice in the bell, with a link to it
-- (and a push, through the existing send-push webhook). Home no longer has a
-- "friends in town" section; the bell carries it.
-- Hand-picked outings ('specific') already notify their audience.
-- Safe to run more than once.
-- =============================================================================

-- New notification kind. Same list as before plus 'friend_out'.
alter table public.notifications drop constraint if exists notifications_kind_check;
alter table public.notifications add constraint notifications_kind_check check (kind in (
  'friend_request', 'friend_accepted', 'event_invite', 'rsvp', 'potluck_claim',
  'outing_invite', 'outing_join', 'event_reminder', 'outing_cancelled', 'outing_changed',
  'post_shared', 'event_canceled', 'friend_out'
));

create or replace function public.tg_outing_friends_notify()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.visibility in ('friends', 'nearby') then
    insert into notifications (user_id, actor_id, kind, outing_id, data)
    select case when f.user_a = new.author_id then f.user_b else f.user_a end,
           new.author_id, 'friend_out', new.id,
           jsonb_build_object('venue', new.venue_name, 'starts_at', new.starts_at)
    from friendships f
    where f.status = 'accepted'
      and new.author_id in (f.user_a, f.user_b);
  end if;
  return new;
end $$;
revoke execute on function public.tg_outing_friends_notify() from public, anon, authenticated;
drop trigger if exists outing_friends_notify on public.outings;
create trigger outing_friends_notify after insert on public.outings
  for each row execute function public.tg_outing_friends_notify();

notify pgrst, 'reload schema';
