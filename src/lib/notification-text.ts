import { formatWhen } from '@/lib/format';
import type { useT } from '@/lib/i18n';
import type { AppNotification } from '@/lib/types';

// One sentence per notification, shared by the activity panel and the web's system alerts.

type T = ReturnType<typeof useT>;

/** A notification with who did it and the party / night out it's about. */
export const NOTIFICATION_SELECT =
  '*, actor:profiles!notifications_actor_id_fkey(id, display_name, avatar_url), event:events(id, title), outing:outings(id, venue_name)';

export function describeNotification(t: T, n: AppNotification): string {
  const who = n.actor?.display_name ?? t('notif.someone');
  const event = n.event?.title ?? t('notif.aParty');
  const venue = n.outing?.venue_name ?? t('notif.aSpot');
  switch (n.kind) {
    case 'rsvp':
      if (n.data.public) return t('notif.rsvp_public', { who, event });
      return t(n.data.status === 'declined' ? 'notif.rsvp_declined' : n.data.status === 'maybe' ? 'notif.rsvp_maybe' : 'notif.rsvp_going', { who, event });
    case 'event_canceled': {
      // The title travels in the notice, in case the party is renamed or gone later.
      const title = (n.data.title as string | null) ?? event;
      const reason = n.data.reason as string | null;
      return reason ? t('notif.event_canceled_reason', { who, event: title, reason }) : t('notif.event_canceled', { who, event: title });
    }
    case 'friend_out': {
      // The venue travels in the notice; no venue yet means "who's in?".
      const where = n.data.venue as string | null;
      return where ? t('notif.friend_out', { who, venue: where }) : t('notif.friend_out_open', { who });
    }
    case 'outing_cancelled':
      return t('notif.outing_cancelled', { who, venue: (n.data.venue as string | null) ?? t('notif.aSpot') });
    case 'outing_changed':
      return t('notif.outing_changed', {
        who,
        venue: (n.data.venue as string | null) ?? t('notif.aSpot'),
        when: formatWhen(String(n.data.starts_at)),
      });
    case 'post_shared':
      // The title travels in the notice: someone not on the guest list can't read the party itself.
      return n.event_id
        ? t('notif.post_shared_event', { who, event: (n.data.title as string | null) ?? event })
        : t('notif.post_shared_outing', { who, venue: (n.data.title as string | null) ?? t('notif.aSpot') });
    case 'potluck_claim':
      // Older notifications carry a quantity; new ones carry what the guest wrote.
      return n.data.qty != null
        ? t('notif.potluck_claim', { who, event, qty: String(n.data.qty), item: String(n.data.item) })
        : t('notif.bring', { who, event, item: String(n.data.item) });
    default:
      return t(`notif.${n.kind}`, { who, event, venue });
  }
}

/** Where tapping a notification goes (null: the notice is the whole story). */
export function hrefFor(n: AppNotification) {
  // A cancelled night out is gone; the notice is the whole story.
  if (n.kind === 'outing_cancelled') return null;
  // A cancelled party may have been deleted since; then the notice is the whole story too.
  if (n.kind === 'event_canceled' && !n.event_id) return null;
  if (n.event_id) return `/event/${n.event_id}` as const;
  if (n.outing_id) return `/outing/${n.outing_id}` as const;
  if (n.actor_id) return `/user/${n.actor_id}` as const;
  return null;
}
