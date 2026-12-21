import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Animated, Easing, Modal, Pressable, ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { ThemedText } from '@/components/themed-text';
import { Avatar, AvatarStack, EmptyState, Icon, IconButton, Loading, QueryError, Row } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { useMarkAllRead, useNotifications, useUnreadCount } from '@/features/notifications';
import { useTheme, useThemeFonts } from '@/hooks/use-theme';
import { formatWhen, timeAgo } from '@/lib/format';
import { useT } from '@/lib/i18n';
import type { AppNotification } from '@/lib/types';

function useDescribe() {
  const t = useT();
  return (n: AppNotification) => {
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
  };
}

/** What a guest is bringing, without the "who … to which party" around it (for the expanded group). */
function bringItem(n: AppNotification) {
  return n.data.qty != null ? `${String(n.data.qty)}× ${String(n.data.item)}` : String(n.data.item);
}

type Item = { kind: 'single'; n: AppNotification } | { kind: 'bring'; eventId: string; list: AppNotification[] };

/**
 * "Who brings what" notices pile up fast (every guest, every party), so each party's are folded
 * into one row where the newest of them was. Everything else stays as it is.
 */
function groupNotifications(all: AppNotification[]): Item[] {
  const items: Item[] = [];
  const groups = new Map<string, AppNotification[]>();
  for (const n of all) {
    if (n.kind === 'potluck_claim' && n.event_id) {
      const g = groups.get(n.event_id);
      if (g) g.push(n);
      else {
        const list = [n];
        groups.set(n.event_id, list);
        items.push({ kind: 'bring', eventId: n.event_id, list });
      }
    } else items.push({ kind: 'single', n });
  }
  return items;
}

function hrefFor(n: AppNotification) {
  // A cancelled night out is gone; the notice is the whole story.
  if (n.kind === 'outing_cancelled') return null;
  // A cancelled party may have been deleted since; then the notice is the whole story too.
  if (n.kind === 'event_canceled' && !n.event_id) return null;
  if (n.event_id) return `/event/${n.event_id}` as const;
  if (n.outing_id) return `/outing/${n.outing_id}` as const;
  if (n.actor_id) return `/user/${n.actor_id}` as const;
  return null;
}

/** The bell: opens the activity panel from the right instead of a separate page. */
export function NotificationsBell() {
  const t = useT();
  const theme = useTheme();
  const unread = useUnreadCount();
  const [open, setOpen] = useState(false);
  return (
    <View>
      <IconButton
        outlined
        name="notifications-outline"
        label={unread ? `${t('home.notifications')}, ${t('home.unread', { n: unread })}` : t('home.notifications')}
        onPress={() => setOpen(true)}
      />
      {unread > 0 ? (
        <View
          pointerEvents="none"
          style={{ position: 'absolute', top: 10, right: 11, width: 8, height: 8, borderRadius: 4, backgroundColor: theme.primaryFill }}
        />
      ) : null}
      <NotificationsDrawer visible={open} onClose={() => setOpen(false)} />
    </View>
  );
}

/** Activity panel sliding in from the right over the current screen. Mounted only while open. */
export function NotificationsDrawer({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  if (!visible) return null;
  return <Drawer onClose={onClose} />;
}

function Drawer({ onClose }: { onClose: () => void }) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const panelWidth = Math.min(width * 0.86, 420);
  const [progress] = useState(() => new Animated.Value(0));

  useEffect(() => {
    Animated.timing(progress, { toValue: 1, duration: 260, easing: Easing.out(Easing.cubic), useNativeDriver: true }).start();
  }, [progress]);

  // Slide out first, then unmount.
  const close = (then?: () => void) =>
    Animated.timing(progress, { toValue: 0, duration: 200, easing: Easing.in(Easing.cubic), useNativeDriver: true }).start(() => {
      onClose();
      then?.();
    });

  const translateX = progress.interpolate({ inputRange: [0, 1], outputRange: [panelWidth, 0] });
  const backdrop = progress.interpolate({ inputRange: [0, 1], outputRange: [0, 0.55] });

  return (
    <Modal visible transparent animationType="none" onRequestClose={() => close()} statusBarTranslucent>
      <Animated.View style={[StyleSheet.absoluteFill, { backgroundColor: '#05060C', opacity: backdrop }]}>
        <Pressable style={StyleSheet.absoluteFill} onPress={() => close()} />
      </Animated.View>
      <Animated.View
        style={[
          styles.panel,
          {
            width: panelWidth,
            backgroundColor: theme.background,
            borderLeftColor: theme.border,
            paddingTop: insets.top + Spacing.three,
            paddingBottom: insets.bottom,
            transform: [{ translateX }],
          },
        ]}>
        <Panel onClose={close} />
      </Animated.View>
    </Modal>
  );
}

function Panel({ onClose }: { onClose: (then?: () => void) => void }) {
  const t = useT();
  const theme = useTheme();
  const fonts = useThemeFonts();
  const describe = useDescribe();
  const list = useNotifications();
  const markRead = useMarkAllRead();
  const hasUnread = !!list.data?.some((n) => !n.read_at);

  // Opening the panel marks everything read (the dots stay until it closes).
  useEffect(() => {
    if (hasUnread) markRead.mutate();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const open = (n: AppNotification) => {
    const href = hrefFor(n);
    onClose(href ? () => router.push(href) : undefined);
  };
  const [expanded, setExpanded] = useState<string | null>(null);

  return (
    <View style={{ flex: 1 }}>
      <Row style={{ justifyContent: 'space-between', paddingHorizontal: 20, paddingBottom: Spacing.three }}>
        <ThemedText type="title" style={{ fontSize: 34, lineHeight: 38 }}>
          {t('notif.title')}
        </ThemedText>
        <IconButton name="close" label={t('common.close')} onPress={() => onClose()} />
      </Row>
      {list.isPending ? (
        <Loading />
      ) : list.error ? (
        <QueryError error={list.error} onRetry={list.refetch} />
      ) : !list.data.length ? (
        <View style={{ padding: 20 }}>
          <EmptyState icon="notifications-outline" title={t('notif.empty')} />
        </View>
      ) : (
        <ScrollView contentContainerStyle={{ paddingHorizontal: 20, paddingBottom: Spacing.five }}>
          {groupNotifications(list.data).map((item) =>
            item.kind === 'bring' ? (
              <BringGroup
                key={`bring-${item.eventId}`}
                list={item.list}
                open={expanded === item.eventId}
                onToggle={() => setExpanded((e) => (e === item.eventId ? null : item.eventId))}
                onOpenParty={() => open(item.list[0])}
              />
            ) : (
              <Pressable key={item.n.id} onPress={() => open(item.n)} style={({ pressed }) => ({ opacity: pressed ? 0.6 : 1 })}>
                <Row gap={12} style={[styles.row, { borderBottomColor: theme.border }]}>
                  <Avatar uri={item.n.actor?.avatar_url} name={item.n.actor?.display_name ?? 'P'} size={38} />
                  <View style={{ flex: 1, gap: 2 }}>
                    <ThemedText type="small" style={{ fontFamily: item.n.read_at ? fonts.sans : fonts.sansSemiBold }}>
                      {describe(item.n)}
                    </ThemedText>
                    <ThemedText type="mono" themeColor="textSecondary" style={{ fontSize: 11 }}>
                      {timeAgo(item.n.created_at)}
                    </ThemedText>
                  </View>
                  {!item.n.read_at ? <UnreadDot /> : null}
                </Row>
              </Pressable>
            ),
          )}
        </ScrollView>
      )}
    </View>
  );
}

function UnreadDot() {
  const theme = useTheme();
  return <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: theme.primaryFill }} />;
}

/** One row per party: who is bringing something. Tap to see what each of them brings. */
function BringGroup({
  list,
  open,
  onToggle,
  onOpenParty,
}: {
  list: AppNotification[];
  open: boolean;
  onToggle: () => void;
  onOpenParty: () => void;
}) {
  const t = useT();
  const theme = useTheme();
  const fonts = useThemeFonts();
  const event = list[0].event?.title ?? t('notif.aParty');
  // Distinct people, newest first.
  const people = [...new Map(list.map((n) => [n.actor_id ?? n.id, n.actor])).values()].filter(
    (p): p is NonNullable<AppNotification['actor']> => !!p,
  );
  const names = people.map((p) => p.display_name);
  const who =
    names.length <= 1
      ? t('notif.bringGroup1', { a: names[0] ?? t('notif.someone'), event })
      : names.length === 2
        ? t('notif.bringGroup2', { a: names[0], b: names[1], event })
        : t('notif.bringGroupMany', { a: names[0], b: names[1], n: names.length - 2, event });
  const unread = list.some((n) => !n.read_at);

  return (
    <View style={[styles.row, { borderBottomColor: theme.border, gap: Spacing.three }]}>
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        onPress={onToggle}
        style={({ pressed }) => ({ opacity: pressed ? 0.6 : 1 })}>
        <Row gap={12}>
          <View style={[styles.bringIcon, { backgroundColor: theme.warningSoft }]}>
            <Icon name="basket-outline" size={20} color="primary" />
          </View>
          <View style={{ flex: 1, gap: 4 }}>
            <ThemedText type="small" style={{ fontFamily: unread ? fonts.sansSemiBold : fonts.sans }}>
              {who}
            </ThemedText>
            <Row gap={Spacing.two}>
              <AvatarStack people={people} max={5} size={20} />
              <ThemedText type="mono" themeColor="textSecondary" style={{ fontSize: 11 }}>
                {timeAgo(list[0].created_at)}
              </ThemedText>
            </Row>
          </View>
          {unread ? <UnreadDot /> : null}
          <Icon name={open ? 'chevron-up' : 'chevron-down'} size={18} color="textSecondary" />
        </Row>
      </Pressable>

      {open ? (
        <View style={[styles.bringList, { borderLeftColor: theme.border }]}>
          {list.map((n) => (
            <Row key={n.id} gap={10} style={{ alignItems: 'flex-start' }}>
              <Avatar uri={n.actor?.avatar_url} name={n.actor?.display_name ?? 'P'} size={26} />
              <View style={{ flex: 1 }}>
                <ThemedText type="small">
                  <ThemedText type="smallBold">{n.actor?.display_name ?? t('notif.someone')}</ThemedText>
                  {': '}
                  {bringItem(n)}
                </ThemedText>
                <ThemedText type="mono" themeColor="textSecondary" style={{ fontSize: 10 }}>
                  {timeAgo(n.created_at)}
                </ThemedText>
              </View>
            </Row>
          ))}
          <Pressable accessibilityRole="link" onPress={onOpenParty} hitSlop={6} style={{ alignSelf: 'flex-start' }}>
            <ThemedText type="smallBold" themeColor="primary">
              {t('notif.openParty')}
            </ThemedText>
          </Pressable>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  bringIcon: { width: 38, height: 38, borderRadius: 19, alignItems: 'center', justifyContent: 'center' },
  bringList: { marginLeft: 18, paddingLeft: 30, borderLeftWidth: 1, gap: Spacing.three },
  panel: { position: 'absolute', top: 0, bottom: 0, right: 0, borderLeftWidth: StyleSheet.hairlineWidth },
  row: { paddingVertical: 14, borderBottomWidth: StyleSheet.hairlineWidth },
});
