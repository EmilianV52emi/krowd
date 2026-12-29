import type { PropsWithChildren } from 'react';
import { KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StyleSheet, View, type ViewStyle } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { ThemedText } from '@/components/themed-text';
import { Button, ErrorText, Icon, Row, type IconName } from '@/components/ui';
import { Radius, Spacing, type ThemeColor } from '@/constants/theme';
import { useDesignStyles } from '@/hooks/use-design-styles';
import { useLayout } from '@/hooks/use-layout';
import { useTheme } from '@/hooks/use-theme';
import { useT } from '@/lib/i18n';

// Our own bottom sheets. Alert.alert with buttons (and ActionSheetIOS) do nothing in
// react-native-web, so anything the PWA must be able to answer goes through these.

/** Full-viewport fixed positioning on web so modals/sheets always sit above the sidebar with no clipped scrim. */
const WEB_FULL_VIEWPORT: ViewStyle | null =
  Platform.OS === 'web'
    ? ({ position: 'fixed', top: 0, left: 0, right: 0, bottom: 0, width: '100vw', height: '100vh', zIndex: 1000 } as unknown as ViewStyle)
    : null;

/** Bottom sheet on a phone, centred modal card on desktop; full-viewport backdrop behind both. */
export function Sheet({ visible, onClose, children }: PropsWithChildren<{ visible: boolean; onClose: () => void }>) {
  const styles = useDesignStyles(makeStyles);
  const theme = useTheme();
  const t = useT();
  const insets = useSafeAreaInsets();
  const { wide } = useLayout();
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose} statusBarTranslucent>
      <View style={[styles.overlay, WEB_FULL_VIEWPORT]}>
        <Pressable
          style={styles.backdrop}
          onPress={onClose}
          accessibilityRole="button"
          accessibilityLabel={t('common.close')}
        />
        {/* Top inset on mobile: a tall sheet stops below the notch / Dynamic Island instead of running under it. */}
        <KeyboardAvoidingView
          style={[styles.dock, wide ? styles.dockWide : { paddingTop: insets.top }]}
          behavior="padding"
          enabled={Platform.OS !== 'web'}
          pointerEvents="box-none">
          <View
            style={[
              styles.sheet,
              wide ? styles.sheetWide : [styles.sheetPhone, { paddingBottom: insets.bottom }],
              { backgroundColor: theme.background, borderColor: theme.border },
            ]}>
            <ScrollView
              style={{ flexShrink: 1 }}
              contentContainerStyle={styles.sheetContent}
              keyboardShouldPersistTaps="handled"
              showsVerticalScrollIndicator={false}>
              {children}
            </ScrollView>
          </View>
        </KeyboardAvoidingView>
      </View>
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
    overlay: { flex: 1 },
    // Full-viewport scrim behind the sheet so there is never a seam on desktop or mobile.
    backdrop: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: 'rgba(7, 8, 15, 0.55)' },
    dock: { flex: 1, alignItems: 'center', justifyContent: 'flex-end' },
    dockWide: { justifyContent: 'center', padding: Spacing.four },
    sheet: {
      width: '100%',
      borderWidth: 1,
      overflow: 'hidden',
      flexShrink: 1,
    },
    sheetPhone: {
      maxWidth: 560,
      maxHeight: '92%',
      borderTopLeftRadius: Radius.lg,
      borderTopRightRadius: Radius.lg,
      borderBottomWidth: 0,
    },
    sheetWide: {
      maxWidth: 520,
      maxHeight: '88%',
      borderRadius: Radius.xl,
    },
    sheetContent: {
      padding: Spacing.four,
      gap: Spacing.three,
    },
    action: { minHeight: 48, justifyContent: 'center', borderBottomWidth: StyleSheet.hairlineWidth },
  });
