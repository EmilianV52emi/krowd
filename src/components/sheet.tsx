import type { PropsWithChildren } from 'react';
import { KeyboardAvoidingView, Modal, Platform, Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { ThemedText } from '@/components/themed-text';
import { Button, ErrorText, Icon, Row, type IconName } from '@/components/ui';
import { Radius, Spacing, type ThemeColor } from '@/constants/theme';
import { useDesignStyles } from '@/hooks/use-design-styles';
import { useTheme } from '@/hooks/use-theme';
import { useT } from '@/lib/i18n';

// Our own bottom sheets. Alert.alert with buttons (and ActionSheetIOS) do nothing in
// react-native-web, so anything the PWA must be able to answer goes through these.

/** A sheet from the bottom, themed, above the home indicator; tap outside to close. */
export function Sheet({ visible, onClose, children }: PropsWithChildren<{ visible: boolean; onClose: () => void }>) {
  const styles = useDesignStyles(makeStyles);
  const theme = useTheme();
  const t = useT();
  const insets = useSafeAreaInsets();
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose} statusBarTranslucent>
      {/* Top inset: a tall sheet stops below the notch / Dynamic Island instead of running under it. */}
      <KeyboardAvoidingView style={{ flex: 1, paddingTop: insets.top }} behavior="padding" enabled={Platform.OS !== 'web'}>
        <Pressable style={styles.backdrop} onPress={onClose} accessibilityRole="button" accessibilityLabel={t('common.close')} />
        <View
          style={[
            styles.sheet,
            { flexShrink: 1, backgroundColor: theme.background, borderColor: theme.border, paddingBottom: Spacing.four + insets.bottom },
          ]}>
          {children}
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

export type SheetAction = { label: string; icon: IconName; onPress: () => void; destructive?: boolean };

/** A menu: a list of actions, then Cancel. The sheet closes before the action runs. */
export function ActionSheet({
  visible,
  onClose,
  title,
  actions,
}: {
  visible: boolean;
  onClose: () => void;
  title?: string;
  actions: SheetAction[];
}) {
  const styles = useDesignStyles(makeStyles);
  const theme = useTheme();
  const t = useT();
  return (
    <Sheet visible={visible} onClose={onClose}>
      {title ? (
        <ThemedText type="bold" numberOfLines={1} themeColor="textSecondary">
          {title}
        </ThemedText>
      ) : null}
      <View>
        {actions.map((a) => {
          const color: ThemeColor = a.destructive ? 'danger' : 'text';
          return (
            <Pressable
              key={a.label}
              accessibilityRole="button"
              onPress={() => {
                onClose();
                a.onPress();
              }}
              style={({ pressed }) => [styles.action, { borderColor: theme.border, opacity: pressed ? 0.6 : 1 }]}>
              <Row>
                <Icon name={a.icon} color={color} />
                <ThemedText themeColor={color} style={{ flex: 1 }}>
                  {a.label}
                </ThemedText>
              </Row>
            </Pressable>
          );
        })}
      </View>
      <Button title={t('common.cancel')} variant="secondary" onPress={onClose} />
    </Sheet>
  );
}

/** "Are you sure?" with a destructive button that shows progress and the real error. */
export function ConfirmSheet({
  visible,
  onClose,
  title,
  body,
  cancelLabel,
  confirmLabel,
  busy,
  error,
  onConfirm,
  confirmVariant = 'danger',
  children,
}: PropsWithChildren<{
  visible: boolean;
  onClose: () => void;
  title: string;
  body?: string;
  cancelLabel: string;
  confirmLabel: string;
  busy?: boolean;
  error?: string | null;
  onConfirm: () => void;
  /** 'danger' (default) for deleting / removing; 'primary' for a positive action. */
  confirmVariant?: 'danger' | 'primary';
}>) {
  return (
    <Sheet visible={visible} onClose={busy ? () => {} : onClose}>
      <ThemedText type="heading">{title}</ThemedText>
      {body ? <ThemedText themeColor="textSecondary">{body}</ThemedText> : null}
      {children}
      {error ? <ErrorText message={error} /> : null}
      <Row>
        <Button title={cancelLabel} variant="secondary" style={{ flex: 1 }} disabled={busy} onPress={onClose} />
        <Button title={confirmLabel} variant={confirmVariant} style={{ flex: 1 }} loading={busy} onPress={onConfirm} />
      </Row>
    </Sheet>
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
    action: { minHeight: 48, justifyContent: 'center', borderBottomWidth: StyleSheet.hairlineWidth },
  });
