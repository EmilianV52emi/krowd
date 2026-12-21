import { Image } from 'expo-image';
import { useRef, useState } from 'react';
import { Alert, Modal, Platform, Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { ThemedText } from '@/components/themed-text';
import { Button, Chip, ErrorText, FieldLabel, IconButton, Loading, Row, Section, TextField } from '@/components/ui';
import { Radius, Spacing } from '@/constants/theme';
import {
  formatMoney,
  parseAmount,
  perPerson,
  useBill,
  useReceiptUrl,
  useRemoveReceipt,
  useSaveBill,
  useUploadReceipt,
} from '@/features/bill';
import { usePotluck } from '@/features/potluck';
import { useDesignStyles } from '@/hooks/use-design-styles';
import { useInFlight } from '@/hooks/use-in-flight';
import { useTheme } from '@/hooks/use-theme';
import { errorMessage } from '@/lib/errors';
import { useT } from '@/lib/i18n';
import { CameraDeniedError, takeOrChoose } from '@/lib/photos';
import type { EventBill, EventGuest } from '@/lib/types';

const DEFAULT_CURRENCY = 'RON';
const MAX_PEOPLE = 500;

type Props = {
  eventId: string;
  meId: string;
  hostId: string;
  /** Who buys and paid: the host unless they picked someone going. */
  shopperId: string;
  /** Everyone going: the default split, and who can be the shopper. */
  going: EventGuest[];
};

/**
 * The receipt for the split-bill categories: the shopper (the host by default)
 * uploads it, enters the total and how many people share it; everyone sees what
 * they owe and to whom.
 */
export function BillCard({ eventId, meId, hostId, shopperId, going }: Props) {
  const t = useT();
  const bill = useBill(eventId, true);
  const isHost = meId === hostId;
  const goingCount = going.length;
  const shopperName = going.find((g) => g.user_id === shopperId)?.profile?.display_name.split(' ')[0] ?? t('notif.someone');
  const payer = shopperId === meId ? null : shopperName;

  return (
    <Section title={t('bill.title')}>
      {bill.isPending ? (
        <Loading />
      ) : (
        <>
          {isHost ? <ShopperPicker eventId={eventId} meId={meId} hostId={hostId} shopperId={shopperId} going={going} /> : null}
          {isHost || shopperId === meId ? (
            // Remount when the stored numbers change so the form starts from them.
            <HostBill
              key={`${bill.data?.total_amount ?? ''}|${bill.data?.split_count ?? ''}`}
              eventId={eventId}
              bill={bill.data ?? null}
              goingCount={goingCount}
              payer={payer}
            />
          ) : (
            <GuestBill bill={bill.data ?? null} goingCount={goingCount} payer={payer} />
          )}
        </>
      )}
    </Section>
  );
}

/** Host only: hand the shopping (and the receipt) to someone going, or keep it. */
function ShopperPicker({ eventId, meId, hostId, shopperId, going }: Props) {
  const t = useT();
  const save = useSaveBill(eventId);
  const once = useInFlight();
  const pickShopper = (id: string) =>
    id !== shopperId && once('shopper', (done) => save.mutate({ shopper_id: id === hostId ? null : id }, { onSettled: done }));

  return (
    <View style={{ gap: Spacing.two }}>
      <View>
        <FieldLabel>{t('bill.shopper')}</FieldLabel>
        <ThemedText type="small" themeColor="textSecondary">
          {t('bill.shopperHelp')}
        </ThemedText>
      </View>
      <Row style={{ flexWrap: 'wrap' }}>
        {going.map((g) => (
          <Chip
            key={g.user_id}
            icon={g.user_id === shopperId ? 'bag-handle' : undefined}
            label={g.user_id === meId ? t('card.you') : (g.profile.display_name.split(' ')[0] ?? t('notif.someone'))}
            selected={g.user_id === shopperId}
            onPress={save.isPending ? undefined : () => pickShopper(g.user_id)}
          />
        ))}
      </Row>
      {save.error ? <ErrorText message={errorMessage(save.error)} /> : null}
    </View>
  );
}

function GuestBill({ bill, goingCount, payer }: { bill: EventBill | null; goingCount: number; payer: string | null }) {
  const t = useT();
  const total = bill?.total_amount != null ? Number(bill.total_amount) : null;
  return (
    <>
      <Summary total={total} people={bill?.split_count ?? goingCount} currency={bill?.currency ?? DEFAULT_CURRENCY} payer={payer} />
      {bill?.receipt_path ? <Receipt path={bill.receipt_path} /> : null}
      {total == null && !bill?.receipt_path ? (
        <ThemedText type="small" themeColor="textSecondary">
          {t('bill.emptyGuest')}
        </ThemedText>
      ) : null}
    </>
  );
}

/** The host's or the shopper's editor. */
function HostBill({
  eventId,
  bill,
  goingCount,
  payer,
}: {
  eventId: string;
  bill: EventBill | null;
  goingCount: number;
  payer: string | null;
}) {
  const t = useT();
  const potluck = usePotluck(eventId);
  const hasPersonal = potluck.data?.some((c) => c.mode === 'split_bill' && c.contributions.some((x) => x.is_personal)) ?? false;
  const save = useSaveBill(eventId);
  const upload = useUploadReceipt(eventId);
  const removeReceipt = useRemoveReceipt(eventId);
  const [pickError, setPickError] = useState<string | null>(null);
  // Picking + uploading, removing and saving: one at a time, whatever the tap speed.
  const once = useInFlight();

  const currency = bill?.currency ?? DEFAULT_CURRENCY;
  const [totalText, setTotalText] = useState(bill?.total_amount != null ? String(Number(bill.total_amount)) : '');
  const [custom, setCustom] = useState<number | null>(bill?.split_count ?? null);

  const total = parseAmount(totalText);
  const invalid = Number.isNaN(total);
  const people = custom ?? goingCount;
  const dirty = !invalid && (total !== (bill?.total_amount != null ? Number(bill.total_amount) : null) || custom !== (bill?.split_count ?? null));

  const lastPick = useRef(0);
  const pick = async (source: 'camera' | 'library') => {
    // A double tap would open the chooser twice. Only a short debounce here, not a lock:
    // Safari doesn't always tell us when the chooser is cancelled, and a stuck lock would
    // leave the button dead. The upload itself is locked below.
    if (Date.now() - lastPick.current < 1000 || upload.isPending) return;
    lastPick.current = Date.now();
    setPickError(null);
    try {
      const photo = await takeOrChoose(source);
      if (photo) once('receipt', (done) => upload.mutate({ photo, previous: bill?.receipt_path ?? null }, { onSettled: done }));
    } catch (e) {
      setPickError(e instanceof CameraDeniedError ? t('photo.cameraDenied') : errorMessage(e));
    }
  };

  // On the web (iPhone PWA included) the file chooser already offers the camera, and it
  // must open straight from the tap, so no menu in between.
  const chooseReceipt = () =>
    Platform.OS === 'web'
      ? pick('library')
      : Alert.alert(t('bill.receipt'), undefined, [
          { text: t('photo.take'), onPress: () => pick('camera') },
          { text: t('photo.library'), onPress: () => pick('library') },
          { text: t('common.cancel'), style: 'cancel' },
        ]);

  const error = pickError ?? (upload.error || removeReceipt.error || save.error ? errorMessage(upload.error ?? removeReceipt.error ?? save.error) : null);

  return (
    <>
      <Summary total={invalid ? null : total} people={people} currency={currency} payer={payer} />

      {bill?.receipt_path ? <Receipt path={bill.receipt_path} /> : null}
      <Row>
        <Button
          small
          variant="secondary"
          icon="receipt-outline"
          title={t(bill?.receipt_path ? 'bill.replaceReceipt' : 'bill.addReceipt')}
          loading={upload.isPending}
          onPress={chooseReceipt}
        />
        {bill?.receipt_path ? (
          <Button
            small
            variant="ghost"
            title={t('common.remove')}
            loading={removeReceipt.isPending}
            disabled={upload.isPending}
            onPress={() => once('receipt', (done) => removeReceipt.mutate(bill.receipt_path!, { onSettled: done }))}
          />
        ) : null}
      </Row>

      <TextField
        label={t('bill.total', { currency })}
        placeholder={t('bill.totalPlaceholder')}
        keyboardType="decimal-pad"
        inputMode="decimal"
        value={totalText}
        onChangeText={setTotalText}
        maxLength={10}
        error={invalid ? t('bill.invalidAmount') : null}
      />
      {hasPersonal ? (
        <ThemedText type="small" themeColor="textSecondary">
          {t('bill.personalLines')}
        </ThemedText>
      ) : null}

      <View style={{ gap: Spacing.two }}>
        <FieldLabel>{t('bill.splitBetween')}</FieldLabel>
        <Row style={{ flexWrap: 'wrap' }}>
          <Chip label={t('bill.everyoneGoing', { n: goingCount })} selected={custom == null} onPress={() => setCustom(null)} />
          <Chip label={t('bill.custom')} selected={custom != null} onPress={() => setCustom(custom ?? Math.max(1, goingCount))} />
        </Row>
        {custom != null ? (
          <Row>
            <IconButton
              name="remove-circle-outline"
              size={32}
              color={custom > 1 ? 'primary' : 'textSecondary'}
              label={t('bill.lessPeople')}
              onPress={() => setCustom(Math.max(1, custom - 1))}
            />
            <ThemedText type="bold" style={{ minWidth: 96, textAlign: 'center' }}>
              {t('bill.people', { n: custom })}
            </ThemedText>
            <IconButton
              name="add-circle-outline"
              size={32}
              color="primary"
              label={t('bill.morePeople')}
              onPress={() => setCustom(Math.min(MAX_PEOPLE, custom + 1))}
            />
          </Row>
        ) : null}
      </View>

      {!bill?.receipt_path && total == null ? (
        <ThemedText type="small" themeColor="textSecondary">
          {t('bill.emptyHost')}
        </ThemedText>
      ) : null}
      {error ? <ErrorText message={error} /> : null}
      <Button
        title={t('common.save')}
        disabled={!dirty}
        loading={save.isPending}
        onPress={() => once('save', (done) => save.mutate({ total_amount: total, split_count: custom, currency }, { onSettled: done }))}
      />
    </>
  );
}

/**
 * "45,50 RON / persoană" big, "182,00 RON ÷ 4 persoane" under it, then who to pay
 * (`payer`: the shopper's name, or null when you're the one who paid).
 */
function Summary({ total, people, currency, payer }: { total: number | null; people: number; currency: string; payer: string | null }) {
  const styles = useDesignStyles(makeStyles);
  const t = useT();
  const theme = useTheme();
  const share = perPerson(total, people);
  return (
    <View style={[styles.summary, { borderColor: theme.border, backgroundColor: theme.backgroundElement }]}>
      {share != null ? (
        <>
          <ThemedText type="heading" themeColor="primary">
            {t('bill.perPerson', { amount: formatMoney(share, currency) })}
          </ThemedText>
          <ThemedText type="mono" themeColor="textSecondary">
            {t('bill.formula', { total: formatMoney(total!, currency), people: t('bill.people', { n: people }) })}
          </ThemedText>
          <ThemedText type="small" themeColor="textSecondary">
            {payer ? t('bill.payTo', { name: payer }) : t('bill.youPaid')}
          </ThemedText>
        </>
      ) : (
        <ThemedText type="bold" themeColor="textSecondary">
          {t('bill.noTotal')}
        </ThemedText>
      )}
    </View>
  );
}

/** Thumbnail of the receipt; tap for the whole thing. */
function Receipt({ path }: { path: string }) {
  const styles = useDesignStyles(makeStyles);
  const t = useT();
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const url = useReceiptUrl(path);
  const [open, setOpen] = useState(false);

  return (
    <>
      <Pressable
        accessibilityRole="imagebutton"
        accessibilityLabel={t('bill.openReceipt')}
        onPress={() => url.data && setOpen(true)}
        style={[styles.thumb, { borderColor: theme.border, backgroundColor: theme.backgroundElement }]}>
        {url.data ? (
          <Image source={{ uri: url.data }} style={StyleSheet.absoluteFill} contentFit="cover" contentPosition="top" transition={150} />
        ) : url.isPending ? (
          <Loading />
        ) : null}
      </Pressable>
      {url.data ? (
        <Modal visible={open} animationType="fade" onRequestClose={() => setOpen(false)} statusBarTranslucent>
          <View style={[styles.viewer, { backgroundColor: theme.background, paddingTop: insets.top, paddingBottom: insets.bottom }]}>
            <Row style={{ justifyContent: 'flex-end', paddingHorizontal: Spacing.three }}>
              <IconButton name="close" outlined label={t('common.close')} onPress={() => setOpen(false)} />
            </Row>
            <Image source={{ uri: url.data }} style={{ flex: 1 }} contentFit="contain" />
          </View>
        </Modal>
      ) : null}
    </>
  );
}

const makeStyles = () =>
  StyleSheet.create({
    summary: { borderWidth: 1, borderRadius: Radius.lg, padding: Spacing.three, gap: 2 },
    thumb: { height: 180, borderWidth: 1, borderRadius: Radius.lg, overflow: 'hidden', justifyContent: 'center' },
    viewer: { flex: 1, gap: Spacing.two },
  });
