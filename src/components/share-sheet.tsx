import { useState } from 'react';
import { Modal, Platform, ScrollView, Share, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { FriendPicker } from '@/components/friend-picker';
import { ThemedText } from '@/components/themed-text';
import { Button, Divider, ErrorText, Icon, IconButton, Row } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { useSharePost, type SharedPost } from '@/features/share';
import { useTheme } from '@/hooks/use-theme';
import { formatWhen } from '@/lib/format';
import { useT } from '@/lib/i18n';

/**
 * Where the web version lives (e.g. https://pypa.ro). Until it's set, shared text carries no link:
 * an app link only opens for people who already have PYPA and shows up broken everywhere else.
 */
const WEB_URL = process.env.EXPO_PUBLIC_WEB_URL?.replace(/\/$/, '') || null;

type Props = {
  visible: boolean;
  onClose: () => void;
  post: SharedPost;
  /** App route of the post, for the web link sent to other apps (once EXPO_PUBLIC_WEB_URL is set). */
  path: string;
  title: string;
  startsAt: string;
};

/** Share a post: to friends or whole groups inside PYPA (they get a notification), or to other apps. */
export function ShareSheet({ visible, onClose, ...props }: Props) {
  return (
    <Modal visible={visible} animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
      {/* Mounted only while open, so every share starts with nobody picked. */}
      {visible ? <ShareBody onClose={onClose} {...props} /> : null}
    </Modal>
  );
}

function ShareBody({ onClose, post, path, title, startsAt }: Omit<Props, 'visible'>) {
  const t = useT();
  const theme = useTheme();
  const share = useSharePost();
  const [selected, setSelected] = useState<string[]>([]);
  const [done, setDone] = useState<'sent' | 'already' | null>(null);
  // How many actually got it: friends who had it today, or can't open this post, are skipped.
  const [sentCount, setSentCount] = useState(0);
  const [copied, setCopied] = useState(false);

  const send = () =>
    share.mutate(
      { post, to: selected },
      {
        onSuccess: (n) => {
          setSentCount(n);
          setDone(n > 0 ? 'sent' : 'already');
          // Everyone got it: close by itself. Some skipped: stay open so the note can be read.
          if (n === selected.length) setTimeout(onClose, 1200);
        },
      },
    );

  // WhatsApp, Instagram, Messenger… through the phone's share sheet; on a computer, the text is copied.
  // One plain line: apps cut multi-line text and long app links (pypa://, exp://) into fragments.
  const otherApps = async () => {
    const message = t('feed.shareMessage', { title, when: formatWhen(startsAt) });
    const link = WEB_URL ? WEB_URL + path : null;
    const withLink = link ? `${message} ${link}` : message;
    if (Platform.OS === 'ios') {
      // iOS takes the link on its own, so WhatsApp can show a preview.
      await Share.share(link ? { message, url: link } : { message }).catch(() => {});
    } else if (Platform.OS !== 'web') {
      await Share.share({ message: withLink }).catch(() => {});
    } else if (typeof navigator.share === 'function') {
      await navigator.share(link ? { text: message, url: link } : { text: message }).catch(() => {});
    } else {
      await navigator.clipboard.writeText(withLink).catch(() => {});
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    }
  };

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: theme.background }} edges={['top', 'bottom']}>
      <View style={{ padding: Spacing.three, gap: Spacing.three, flex: 1 }}>
        <Row style={{ justifyContent: 'space-between' }}>
          <View style={{ flex: 1, gap: 2 }}>
            <ThemedText type="heading">{t('share.title')}</ThemedText>
            <ThemedText type="small" themeColor="textSecondary" numberOfLines={1}>
              {title}
            </ThemedText>
          </View>
          <IconButton name="close" label={t('common.close')} onPress={onClose} />
        </Row>

        <ScrollView style={{ flex: 1 }} contentContainerStyle={{ paddingBottom: Spacing.three }} keyboardShouldPersistTaps="handled">
          <FriendPicker selected={selected} onChange={setSelected} />
        </ScrollView>

        {done === 'sent' ? (
          <Row gap={Spacing.two}>
            <Icon name="checkmark-circle" color="success" />
            <ThemedText themeColor="success" style={{ flex: 1 }}>
              {sentCount === selected.length ? t('share.sent') : t('share.sentSome', { n: sentCount, total: selected.length })}
            </ThemedText>
          </Row>
        ) : done === 'already' ? (
          <ThemedText type="small" themeColor="textSecondary">
            {t('share.already')}
          </ThemedText>
        ) : null}
        {share.error ? <ErrorText message={share.error.message} /> : null}

        <Button
          title={selected.length ? t('share.sendTo', { n: selected.length }) : t('share.send')}
          icon="paper-plane-outline"
          disabled={!selected.length || done === 'sent'}
          loading={share.isPending}
          onPress={send}
        />
        <Divider />
        <Button
          title={copied ? t('feed.linkCopied') : t('share.otherApps')}
          icon={copied ? 'checkmark' : 'share-outline'}
          variant="secondary"
          // Smaller text and side padding, so the whole label fits on one line even on narrow phones.
          small
          onPress={otherApps}
        />
      </View>
    </SafeAreaView>
  );
}
