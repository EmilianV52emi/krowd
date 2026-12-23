// Fans out rows inserted into public.notifications to Expo push.
// Wire it up with a Database Webhook: table `notifications`, event INSERT,
// type "Supabase Edge Functions" -> send-push, and add the header
// `x-webhook-secret: <WEBHOOK_SECRET>`.
import { createClient } from 'npm:@supabase/supabase-js@2';

type NotificationRow = {
  id: string;
  user_id: string;
  actor_id: string | null;
  kind: string;
  event_id: string | null;
  outing_id: string | null;
  data: Record<string, unknown>;
};

const supabase = createClient(
  Deno.env.get('SUPABASE_URL')!,
  Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,
);

Deno.serve(async (req) => {
  if (req.headers.get('x-webhook-secret') !== Deno.env.get('WEBHOOK_SECRET')) {
    return new Response('unauthorized', { status: 401 });
  }

  const payload = await req.json();
  const n = payload.record as NotificationRow | undefined;
  if (payload.type !== 'INSERT' || !n) return new Response('ignored');

  const [{ data: token }, { data: actor }, { data: event }, { data: outing }] = await Promise.all([
    supabase.from('push_tokens').select('token').eq('user_id', n.user_id).maybeSingle(),
    n.actor_id
      ? supabase.from('profiles').select('display_name').eq('id', n.actor_id).maybeSingle()
      : Promise.resolve({ data: null }),
    n.event_id
      ? supabase.from('events').select('title').eq('id', n.event_id).maybeSingle()
      : Promise.resolve({ data: null }),
    n.outing_id
      ? supabase.from('outings').select('venue_name').eq('id', n.outing_id).maybeSingle()
      : Promise.resolve({ data: null }),
  ]);

  if (!token?.token) return new Response('no token');

  const who = actor?.display_name ?? 'Someone';
  const { title, body } = render(n, who, event?.title, outing?.venue_name);

  const res = await fetch('https://exp.host/--/api/v2/push/send', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify({
      to: token.token,
      title,
      body,
      sound: 'default',
      data: { kind: n.kind, eventId: n.event_id, outingId: n.outing_id, actorId: n.actor_id },
    }),
  });

  const result = await res.json();
  // Drop tokens Expo reports as dead so we stop sending to them.
  if (result?.data?.details?.error === 'DeviceNotRegistered') {
    await supabase.from('push_tokens').delete().eq('user_id', n.user_id);
  }
  return Response.json(result);
});

function render(n: NotificationRow, who: string, eventTitle?: string, venue?: string) {
  switch (n.kind) {
    case 'friend_request':
      return { title: 'New friend request', body: `${who} wants to be friends` };
    case 'friend_accepted':
      return { title: 'Friend request accepted', body: `You and ${who} are now friends` };
    case 'event_invite':
      return { title: "You're invited 🎉", body: `${who} invited you to ${eventTitle ?? 'a party'}` };
    case 'rsvp':
      return { title: eventTitle ?? 'RSVP', body: `${who} is ${String(n.data.status ?? 'responding')}` };
    case 'potluck_claim':
      return { title: eventTitle ?? 'Potluck', body: `${who} is bringing ${n.data.qty}× ${n.data.item}` };
    case 'outing_invite':
      return { title: 'Going out?', body: `${who} is heading to ${venue ?? 'a spot'} — join?` };
    case 'outing_join':
      return { title: venue ?? 'Going out', body: `${who} is coming too 🙌` };
    case 'friend_out':
      return n.data.venue
        ? { title: 'Going out?', body: `${who} is going out: ${String(n.data.venue)} — join?` }
        : { title: 'Going out?', body: `${who} is going out tonight — who's in?` };
    case 'outing_cancelled':
      return { title: 'Plan cancelled', body: `${who} cancelled going out to ${String(n.data.venue ?? 'a spot')}` };
    case 'outing_changed':
      return { title: 'Plan moved', body: `${who} moved going out to ${String(n.data.venue ?? 'a spot')}` };
    case 'post_shared':
      return n.event_id
        ? { title: "You're invited 🎉", body: `${who} invited you to ${String(n.data.title ?? eventTitle ?? 'a party')}` }
        : { title: 'Going out?', body: `${who} wants you to come to ${String(n.data.title ?? 'a night out')}` };
    case 'event_canceled': {
      const title = String(n.data.title ?? eventTitle ?? 'Your party');
      return { title: 'Party canceled', body: n.data.reason ? `${who} canceled ${title}: ${String(n.data.reason)}` : `${who} canceled ${title}` };
    }
    case 'event_reminder':
      return { title: 'Starting soon', body: `${eventTitle ?? 'Your party'} starts in under 2 hours` };
    default:
      return { title: 'Party app', body: 'You have a new notification' };
  }
}
