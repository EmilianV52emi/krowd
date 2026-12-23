import { Image } from 'expo-image';
import { useRef, useState } from 'react';
import { Alert, Modal, Platform, Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { ThemedText } from '@/components/themed-text';
import { Button, Chip, ErrorText, FieldLabel, IconButton, Loading, Row, Section, TextField } from '@/components/ui';
import { Radius, Spacing } from '@/constants/theme';
import {
  DEFAULT_CURRENCY,
  formatMoney,
  parseAmount,
  useBills,
  useDeleteBill,
  useReceiptUrl,
  useSaveBill,
  type SaveBill,
} from '@/features/bill';
import { effectiveShopper, usePotluck } from '@/features/potluck';
import { settle, sharedPart, sharesOf, type SettleBill, type SettleLine } from '@/features/settle';
import { useDesignStyles } from '@/hooks/use-design-styles';
import { useInFlight } from '@/hooks/use-in-flight';
import { useTheme } from '@/hooks/use-theme';
import { errorMessage } from '@/lib/errors';
import { useT } from '@/lib/i18n';
import { CameraDeniedError, takeOrChoose, type Photo } from '@/lib/photos';
import type { EventBill, EventGuest, PotluckContribution } from '@/lib/types';

type Props = {
  eventId: string;
  meId: string;
  hostId: string;
  /** Host or co-host (defaults to: I'm the host). */
  canManage?: boolean;
  /** Everyone on the list; those going share the receipts. */
  guests: EventGuest[];
};

/** A personal line, with whether the viewer may price it. */
type PersonalLine = PotluckContribution & { canPrice: boolean };

/**
 * The party's receipts (one per shop / payer). Personal lines are paid only by
 * whoever asked for them; the rest of each receipt is shared by everyone going,
 * and owed to whoever paid it. Everyone sees their own breakdown and who to pay;
 * the host also sees every payment.
 */
export function BillCard({ eventId, meId, hostId, guests, canManage }: Props) {
  const styles = useDesignStyles(makeStyles);
  const t = useT();
  const theme = useTheme();
  const data = useBills(eventId, true);
  const potluck = usePotluck(eventId);
  const [editing, setEditing] = useState<string | null>(null);

  const isHost = canManage ?? meId === hostId;
  const going = guests.filter((g) => g.status === 'going');
  const goingIds = going.map((g) => g.user_id);
  const goingSet = new Set(goingIds);
  const name = (id: string) =>
    id === meId ? t('card.you') : (guests.find((g) => g.user_id === id)?.profile.display_name.split(' ')[0] ?? t('notif.someone'));

  const shopping = (potluck.data ?? []).filter((c) => c.mode === 'split_bill');
  const shopsFor = new Set(shopping.filter((c) => c.shopper_id === meId && effectiveShopper(c, hostId, goingSet) === meId).map((c) => c.id));
  const bills = data.data?.bills ?? [];
  // Personal lines the viewer can see: their own, or all of them for the host / shopper / payer.
  const personal: PersonalLine[] = shopping.flatMap((c) =>
    c.contributions
      .filter((x) => x.is_personal)
      .map((x) => ({
        ...x,
        personal_amount: x.personal_amount == null ? null : Number(x.personal_amount),
        canPrice: isHost || shopsFor.has(c.id) || bills.some((b) => b.id === x.bill_id && b.paid_by === meId),
      })),
  );

  const settleBills: SettleBill[] = bills.map((b) => ({
    id: b.id,
    paid_by: b.paid_by,
    total_amount: b.total_amount,
    personal_total: data.data?.personalTotals[b.id] ?? 0,
  }));
  const lines: SettleLine[] = personal;
  const debts = settle(settleBills, lines, goingIds);
  const mine = sharesOf(meId, settleBills, lines, goingIds);
  const myDebts = debts.filter((d) => d.from === meId || d.to === meId);
  const currency = bills[0]?.currency ?? DEFAULT_CURRENCY;
  const money = (n: number) => formatMoney(n, currency);
  const billTitle = (id: string) => bills.find((b) => b.id === id)?.title ?? t('bill.receipt');

  const formFor = (bill: EventBill | null) => (
    <BillForm
      key={bill?.id ?? 'new'}
      eventId={eventId}
      meId={meId}
      isHost={isHost}
      going={going}
      name={name}
      bill={bill}
      lines={personal.filter((l) => l.canPrice && (l.bill_id == null || l.bill_id === bill?.id))}
      onDone={() => setEditing(null)}
    />
  );

  return (
    <Section title={t('bill.title')}>
      {data.isPending ? (
        <Loading />
      ) : (
        <>
          {bills.length ? (
            <View style={[styles.box, { borderColor: theme.border, backgroundColor: theme.backgroundElement }]}>
              <ThemedText type="bold">{t('bill.yourShare')}</ThemedText>
              {mine.map((s) => (
                <View key={s.billId} style={{ gap: 2 }}>
                  <ThemedText type="small" themeColor="textSecondary">
                    {t('bill.toName', { name: name(s.to), receipt: billTitle(s.billId) })}
                  </ThemedText>
                  {s.shared ? <MoneyRow label={t('bill.sharedLine')} amount={money(s.shared)} /> : null}
                  {s.personal.map((p) => (
                    <MoneyRow key={p.id} label={t('bill.personalLine', { what: p.body })} amount={money(p.amount)} />
                  ))}
                  <MoneyRow label="=" amount={money(s.total)} bold />
                </View>
              ))}
              {myDebts.length ? (
                myDebts.map((d) => (
                  <ThemedText key={`${d.from}-${d.to}`} type="bold" themeColor="primary">
                    {d.from === meId
                      ? t('bill.youPay', { name: name(d.to), amount: money(d.amount) })
                      : t('bill.paysYou', { name: name(d.from), amount: money(d.amount) })}
                  </ThemedText>
                ))
              ) : (
                <ThemedText type="small" themeColor="textSecondary">
                  {t('bill.settled')}
                </ThemedText>
              )}
            </View>
          ) : (
            <ThemedText type="small" themeColor="textSecondary">
              {t(isHost || shopsFor.size ? 'bill.emptyHost' : 'bill.emptyGuest')}
            </ThemedText>
          )}

          {isHost && debts.length ? (
            <View style={{ gap: Spacing.one }}>
              <FieldLabel>{t('bill.allPayments')}</FieldLabel>
              {debts.map((d) => (
                <MoneyRow key={`${d.from}-${d.to}`} label={`${name(d.from)} → ${name(d.to)}`} amount={money(d.amount)} />
              ))}
            </View>
          ) : null}

          {bills.map((b) =>
            editing === b.id ? (
              formFor(b)
            ) : (
              <ReceiptCard
                key={b.id}
                eventId={eventId}
                bill={b}
                personalTotal={data.data?.personalTotals[b.id] ?? 0}
                goingCount={going.length}
                payer={name(b.paid_by)}
                canEdit={isHost || b.paid_by === meId}
                onEdit={() => setEditing(b.id)}
              />
            ),
          )}

          {editing === 'new' ? (
            formFor(null)
          ) : isHost || shopsFor.size ? (
            <Button variant="secondary" icon="add" title={t('bill.addReceipt')} onPress={() => setEditing('new')} />
          ) : null}
          {data.error ? <ErrorText message={errorMessage(data.error)} /> : null}
        </>
      )}
    </Section>
  );
}

function MoneyRow({ label, amount, bold }: { label: string; amount: string; bold?: boolean }) {
  return (
    <Row style={{ justifyContent: 'space-between' }}>
      <ThemedText type={bold ? 'bold' : 'default'} numberOfLines={1} style={{ flex: 1 }}>
        {label}
      </ThemedText>
      <ThemedText type="mono" themeColor={bold ? 'text' : 'textSecondary'}>
        {amount}
      </ThemedText>
    </Row>
  );
}

function ReceiptCard({
  eventId,
  bill,
  personalTotal,
  goingCount,
  payer,
  canEdit,
  onEdit,
}: {
  eventId: string;
  bill: EventBill;
  personalTotal: number;
  goingCount: number;
  payer: string;
  canEdit: boolean;
  onEdit: () => void;
}) {
  const styles = useDesignStyles(makeStyles);
  const t = useT();
  const theme = useTheme();
  const remove = useDeleteBill(eventId);
  const once = useInFlight();
  // Two taps instead of Alert.alert, which does nothing on the web.
  const [confirming, setConfirming] = useState(false);
  const { perPerson } = sharedPart({ ...bill, personal_total: personalTotal }, goingCount);
  const money = (n: number) => formatMoney(n, bill.currency);

  return (
    <View style={[styles.box, { borderColor: theme.border, backgroundColor: theme.backgroundElement }]}>
      <Row>
        <ThemedText type="bold" numberOfLines={1} style={{ flex: 1 }}>
          {bill.title ?? t('bill.receipt')}
        </ThemedText>
        <ThemedText type="mono">{money(bill.total_amount)}</ThemedText>
      </Row>
      <ThemedText type="small" themeColor="textSecondary">
        {t('bill.paidByName', { name: payer })}
        {' · '}
        {t('bill.sharedEach', { amount: money(perPerson) })}
        {personalTotal > 0 ? ` · ${t('bill.personalPart', { amount: money(personalTotal) })}` : ''}
      </ThemedText>
      {bill.receipt_path ? <Receipt path={bill.receipt_path} /> : null}
      {canEdit ? (
        <Row>
          <Button small variant="secondary" icon="create-outline" title={t('bill.edit')} onPress={onEdit} />
          <Button
            small
            variant="ghost"
            title={confirming ? t('bill.deleteConfirm') : t('common.remove')}
            loading={remove.isPending}
            onPress={() => (confirming ? once('delete', (done) => remove.mutate(bill, { onSettled: done })) : setConfirming(true))}
          />
        </Row>
      ) : null}
      {remove.error ? <ErrorText message={errorMessage(remove.error)} /> : null}
    </View>
  );
}

/** Add or edit one receipt: shop, who paid, total, photo, prices of the personal lines on it. */
function BillForm({
  eventId,
  meId,
  isHost,
  going,
  name,
  bill,
  lines,
  onDone,
}: {
  eventId: string;
  meId: string;
  isHost: boolean;
  going: EventGuest[];
  name: (id: string) => string;
  bill: EventBill | null;
  lines: PersonalLine[];
  onDone: () => void;
}) {
  const styles = useDesignStyles(makeStyles);
  const t = useT();
  const theme = useTheme();
  const save = useSaveBill(eventId);
  const once = useInFlight();

  const [title, setTitle] = useState(bill?.title ?? '');
  const [paidBy, setPaidBy] = useState(bill?.paid_by ?? meId);
  const [totalText, setTotalText] = useState(bill ? String(bill.total_amount) : '');
  // undefined = keep the stored photo, null = remove it, Photo = replace it.
  const [photo, setPhoto] = useState<Photo | null | undefined>(undefined);
  const [pickError, setPickError] = useState<string | null>(null);
  const initialPrice = (l: PersonalLine) => (bill && l.bill_id === bill.id && l.personal_amount != null ? String(l.personal_amount) : '');
  const [prices, setPrices] = useState<Record<string, string>>(() => Object.fromEntries(lines.map((l) => [l.id, initialPrice(l)])));

  const currency = bill?.currency ?? DEFAULT_CURRENCY;
  const total = parseAmount(totalText);
  const parsed = lines.map((l) => ({ line: l, text: prices[l.id] ?? '', amount: parseAmount(prices[l.id] ?? '') }));
  const invalid = total == null || Number.isNaN(total) || parsed.some((p) => Number.isNaN(p.amount));

  const lastPick = useRef(0);
  const pick = async (source: 'camera' | 'library') => {
    // A double tap would open the chooser twice; Safari doesn't always say when it's cancelled, so no lock.
    if (Date.now() - lastPick.current < 1000) return;
    lastPick.current = Date.now();
    setPickError(null);
    try {
      const p = await takeOrChoose(source);
      if (p) setPhoto(p);
    } catch (e) {
      setPickError(e instanceof CameraDeniedError ? t('photo.cameraDenied') : errorMessage(e));
    }
  };
  // On the web (iPhone PWA included) the file chooser already offers the camera and must open straight from the tap.
  const choosePhoto = () =>
    Platform.OS === 'web'
      ? pick('library')
      : Alert.alert(t('bill.receipt'), undefined, [
          { text: t('photo.take'), onPress: () => pick('camera') },
          { text: t('photo.library'), onPress: () => pick('library') },
          { text: t('common.cancel'), style: 'cancel' },
        ]);

  const submit = () => {
    if (invalid || save.isPending) return;
    const v: SaveBill = {
      id: bill?.id,
      title: title.trim() || null,
      paid_by: paidBy,
      total_amount: total,
      photo,
      previousReceipt: bill?.receipt_path ?? null,
      // Only what changed: one call per line.
      prices: parsed
        .filter((p) => p.text.trim() !== initialPrice(p.line))
        .map((p) => ({ id: p.line.id, amount: p.amount as number | null })),
    };
    once('save', (done) => save.mutate(v, { onSuccess: onDone, onSettled: done }));
  };

  const stored = photo === undefined ? (bill?.receipt_path ?? null) : null;

  return (
    <View style={[styles.box, { borderColor: theme.primary, backgroundColor: theme.backgroundElement }]}>
      <TextField label={t('bill.store')} placeholder={t('bill.storePlaceholder')} value={title} onChangeText={setTitle} maxLength={60} />

      <View style={{ gap: Spacing.two }}>
        <FieldLabel>{t('bill.paidBy')}</FieldLabel>
        {isHost ? (
          <Row style={{ flexWrap: 'wrap' }}>
            {going.map((g) => (
              <Chip key={g.user_id} label={name(g.user_id)} selected={g.user_id === paidBy} onPress={() => setPaidBy(g.user_id)} />
            ))}
          </Row>
        ) : (
          <ThemedText>{name(paidBy)}</ThemedText>
        )}
      </View>

      <TextField
        label={t('bill.total', { currency })}
        placeholder={t('bill.totalPlaceholder')}
        keyboardType="decimal-pad"
        inputMode="decimal"
        value={totalText}
        onChangeText={setTotalText}
        maxLength={10}
        error={totalText.trim() && Number.isNaN(total) ? t('bill.invalidAmount') : null}
      />

      {stored ? <Receipt path={stored} /> : null}
      {photo ? (
        <View style={[styles.thumb, { borderColor: theme.border }]}>
          <Image source={{ uri: photo.uri }} style={StyleSheet.absoluteFill} contentFit="cover" contentPosition="top" />
        </View>
      ) : null}
      <Row>
        <Button small variant="secondary" icon="receipt-outline" title={t(stored || photo ? 'bill.replaceReceipt' : 'bill.addPhoto')} onPress={choosePhoto} />
        {stored || photo ? (
          <Button small variant="ghost" title={t('common.remove')} onPress={() => setPhoto(bill?.receipt_path ? null : undefined)} />
        ) : null}
      </Row>

      {lines.length ? (
        <View style={{ gap: Spacing.two }}>
          <View>
            <FieldLabel>{t('bill.personalPrices')}</FieldLabel>
            <ThemedText type="small" themeColor="textSecondary">
              {t('bill.personalPricesHelp')}
            </ThemedText>
          </View>
          {parsed.map((p) => (
            <Row key={p.line.id} gap={Spacing.two}>
              <ThemedText numberOfLines={2} style={{ flex: 1 }}>
                <ThemedText type="bold">{name(p.line.user_id)}</ThemedText>
                <ThemedText themeColor="textSecondary">{' · '}</ThemedText>
                {p.line.body}
              </ThemedText>
              <View style={{ width: 110 }}>
                <TextField
                  placeholder="0,00"
                  keyboardType="decimal-pad"
                  inputMode="decimal"
                  value={p.text}
                  onChangeText={(v) => setPrices({ ...prices, [p.line.id]: v })}
                  maxLength={10}
                  error={Number.isNaN(p.amount) ? t('bill.invalidAmount') : null}
                />
              </View>
            </Row>
          ))}
        </View>
      ) : null}

      {pickError || save.error ? <ErrorText message={pickError ?? errorMessage(save.error)} /> : null}
      <Row>
        <View style={{ flex: 1 }}>
          <Button title={t('common.save')} disabled={invalid} loading={save.isPending} onPress={submit} />
        </View>
        <Button variant="ghost" title={t('common.cancel')} disabled={save.isPending} onPress={onDone} />
      </Row>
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
    box: { borderWidth: 1, borderRadius: Radius.lg, padding: Spacing.three, gap: Spacing.two },
    thumb: { height: 180, borderWidth: 1, borderRadius: Radius.lg, overflow: 'hidden', justifyContent: 'center' },
    viewer: { flex: 1, gap: Spacing.two },
  });
