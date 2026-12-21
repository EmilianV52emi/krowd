import { useState } from 'react';
import { KeyboardAvoidingView, Modal, Platform, Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { ThemedText } from '@/components/themed-text';
import { Button, ErrorText, Row, TextField } from '@/components/ui';
import { Radius, Spacing } from '@/constants/theme';
import { useCancelEvent } from '@/features/events';
import { useDesignStyles } from '@/hooks/use-design-styles';
import { useInFlight } from '@/hooks/use-in-flight';
import { useTheme } from '@/hooks/use-theme';
import { errorMessage } from '@/lib/errors';
import { useT } from '@/lib/i18n';

type Props = { eventId: string; visible: boolean; onClose: () => void; onCanceled: () => void };

/**
 * "Cancel party?" with an optional reason. Our own sheet rather than Alert.alert, which
 * does nothing on the web (no dialog, no callback) — the old "Delete party" was dead in the PWA.
 */
export function CancelPartyModal({ eventId, visible, onClose, onCanceled }: Props) {
  const styles = useDesignStyles(makeStyles);
  const t = useT();
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const cancel = useCancelEvent(eventId);
  const once = useInFlight();
  const [reason, setReason] = useState('');

  const close = () => {
    if (cancel.isPending) return;
    cancel.reset();
    onClose();
  };

  const confirm = () =>
    once('cancel', (done) => cancel.mutate(reason, { onSuccess: onCanceled, onSettled: done }));

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={close} statusBarTranslucent>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior="padding" enabled={Platform.OS !== 'web'}>
        <Pressable style={styles.backdrop} onPress={close} accessibilityLabel={t('cancel.keep')} />
        <View
          style={[
            styles.sheet,
            { backgroundColor: theme.background, borderColor: theme.border, paddingBottom: Spacing.four + insets.bottom },
          ]}>
          <ThemedText type="heading">{t('cancel.title')}</ThemedText>
          <ThemedText themeColor="textSecondary">{t('cancel.body')}</ThemedText>
          <TextField
            label={t('cancel.reasonLabel')}
            placeholder={t('cancel.reasonPlaceholder')}
            value={reason}
            onChangeText={setReason}
            maxLength={300}
            multiline
            editable={!cancel.isPending}
          />
          {cancel.error ? <ErrorText message={errorMessage(cancel.error)} /> : null}
          <Row>
            <Button title={t('cancel.keep')} variant="secondary" style={{ flex: 1 }} disabled={cancel.isPending} onPress={close} />
            <Button title={t('cancel.confirm')} variant="danger" style={{ flex: 1 }} loading={cancel.isPending} onPress={confirm} />
          </Row>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const makeStyles = () =>
  StyleSheet.create({
    // A scrim, not a colour of its own: dims whatever theme is underneath.
    backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.45)' },
    sheet: {
      borderTopLeftRadius: Radius.lg,
      borderTopRightRadius: Radius.lg,
      borderWidth: 1,
      borderBottomWidth: 0,
      padding: Spacing.four,
      gap: Spacing.three,
      width: '100%',
      maxWidth: 560,
      alignSelf: 'center',
    },
  });
