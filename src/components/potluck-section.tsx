import { useState } from 'react';
import { KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StyleSheet, Switch, View, type ViewStyle } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { ConfirmSheet } from '@/components/sheet';
import { ThemedText } from '@/components/themed-text';
import { Avatar, Badge, Chip, ErrorText, Icon, IconButton, Row, Section, Segmented, TextField } from '@/components/ui';
import { Radius, Spacing } from '@/constants/theme';
import { DEFAULT_CURRENCY, formatMoney } from '@/features/bill';
import { useSetEventFlag } from '@/features/events';
import {
  BRING_PRESETS,
  CATEGORY_ICON,
  effectiveShopper,
  isOptimistic,
  useAddCategory,
  useAddContribution,
  useDeleteCategory,
  useDeleteContribution,
  usePotluck,
  useSetCategoryMode,
  useSetPersonal,
  useSetPurchased,
  useSetShopper,
  type BringCategory,
} from '@/features/potluck';
import { useDesignStyles } from '@/hooks/use-design-styles';
import { useInFlight } from '@/hooks/use-in-flight';
import { useLayout } from '@/hooks/use-layout';
import { useTheme } from '@/hooks/use-theme';
import { errorMessage } from '@/lib/errors';
import { useT } from '@/lib/i18n';
import type { BringMode, EventGuest } from '@/lib/types';

/**
 * On the web a Modal is portalled outside #root, so it pins itself to the same visible area
 * #root uses (index.html keeps --app-top / --app-height on the part above the keyboard).
 */
const WEB_FOCUS_VIEWPORT: ViewStyle | null =
  Platform.OS === 'web'
    ? ({ position: 'fixed', left: 0, right: 0, top: 'var(--app-top, 0px)', height: 'var(--app-height, 100dvh)', zIndex: 1000 } as unknown as ViewStyle)
    : null;

type Props = {
  eventId: string;
  meId: string;
  isHost: boolean;
  hostId: string;
  guests: EventGuest[];
  splitEnabled: boolean;
};

/**
 * "Who brings what": the host only sets categories (Drinks, Food…);
 * each guest writes in their own words what they bring under each one.
 * With split bill on, a category can instead be a shared shopping list,
 * which its shopper (the host unless they pick someone going) ticks off.
 */
export function PotluckSection({ eventId, meId, isHost, hostId, guests, splitEnabled }: Props) {
  const styles = useDesignStyles(makeStyles);
  const t = useT();
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const { wide } = useLayout();
  const potluck = usePotluck(eventId);
  // The list open on its own screen. The event page stays mounted underneath, so its scroll survives.
  const [focusId, setFocusId] = useState<string | null>(null);
  const setSplit = useSetEventFlag(eventId, 'split_bill_enabled');

  const myStatus = guests.find((g) => g.user_id === meId)?.status;
  const canBring = myStatus === 'going' || myStatus === 'maybe';
  // Anyone on the list who hasn't said no can ask for something on a shopping list.
  const canWish = !!myStatus && myStatus !== 'declined';
  const profiles = new Map(guests.map((g) => [g.user_id, g.profile]));
  const going = guests.filter((g) => g.status === 'going');
  const categories = potluck.data ?? [];
  const bringers = new Set(
    categories.filter((c) => !(splitEnabled && c.mode === 'split_bill')).flatMap((c) => c.contributions.map((x) => x.user_id)),
  ).size;
  // Gone (deleted here or by someone else) → the focus view closes by itself.
  const focused = focusId ? categories.find((c) => c.id === focusId) : undefined;
  const closeFocus = () => setFocusId(null);
  const blockProps = { eventId, meId, isHost, hostId, going, canBring, canWish, splitEnabled, profiles };

  return (
    <View style={{ paddingBottom: Spacing.five + Spacing.three + insets.bottom }}>
      <Section
        title={t('bring.title')}
        action={
          bringers ? (
            <ThemedText type="mono" themeColor="textSecondary">
              {t('bring.people', { n: bringers })}
            </ThemedText>
          ) : null
        }>
        <ThemedText type="small" themeColor={canBring || isHost ? 'textSecondary' : 'warning'}>
          {categories.length === 0
            ? t(isHost ? 'bring.emptyHost' : 'bring.emptyGuest')
            : t(isHost ? 'bring.hintHost' : canBring ? 'bring.hintGuest' : 'bring.rsvpFirst')}
        </ThemedText>

        {isHost ? (
          <Row style={{ justifyContent: 'space-between' }}>
            <View style={{ flex: 1 }}>
              <ThemedText type="bold">{t('eventForm.splitBill')}</ThemedText>
              <ThemedText type="small" themeColor="textSecondary">
                {t('eventForm.splitBillHelp')}
              </ThemedText>
            </View>
            <Switch
              value={!!splitEnabled}
              disabled={setSplit.isPending}
              onValueChange={(v) => setSplit.mutate(v)}
              trackColor={{ true: theme.primaryFill, false: theme.backgroundSelected }}
              thumbColor={theme.text}
            />
          </Row>
        ) : null}
        {setSplit.error ? <ErrorText message={errorMessage(setSplit.error)} /> : null}

        {categories.map((c) => (
          <CategoryBlock key={c.id} {...blockProps} category={c} onOpen={() => setFocusId(c.id)} />
        ))}

        {isHost ? <AddCategoryForm eventId={eventId} existing={categories.map((c) => c.name.toLowerCase())} /> : null}
      </Section>

      <Modal visible={!!focused} animationType={wide ? 'fade' : 'slide'} onRequestClose={closeFocus} statusBarTranslucent>
        <View style={[styles.focusScreen, { backgroundColor: theme.background }, WEB_FOCUS_VIEWPORT]}>
          <KeyboardAvoidingView style={styles.focusScreen} behavior="padding" enabled={Platform.OS !== 'web'}>
            <View
              style={[
                styles.focusColumn,
                { paddingTop: wide ? Spacing.three : insets.top, paddingBottom: insets.bottom },
                wide && { borderLeftWidth: 1, borderRightWidth: 1, borderColor: theme.border },
              ]}>
              {focused ? <CategoryBlock {...blockProps} category={focused} focus onClose={closeFocus} /> : null}
            </View>
          </KeyboardAvoidingView>
        </View>
      </Modal>
    </View>
  );
}

function CategoryBlock({
  eventId,
  category,
  meId,
  isHost,
  hostId,
  going,
  canBring,
  canWish,
  splitEnabled,
  profiles,
  focus = false,
  onOpen,
  onClose,
}: {
  eventId: string;
  category: BringCategory;
  meId: string;
  isHost: boolean;
  hostId: string;
  going: EventGuest[];
  canBring: boolean;
  canWish: boolean;
  splitEnabled: boolean;
  profiles: Map<string, EventGuest['profile']>;
  /** Rendered as the full-screen focus view instead of a card. */
  focus?: boolean;
  /** Card only: the header band opens the focus view. */
  onOpen?: () => void;
  /** Focus only: back to the event page. */
  onClose?: () => void;
}) {
  const styles = useDesignStyles(makeStyles);
  const t = useT();
  const theme = useTheme();
  const add = useAddContribution(eventId);
  const remove = useDeleteContribution(eventId);
  const delCategory = useDeleteCategory(eventId);
  const setMode = useSetCategoryMode(eventId);
  const setPurchased = useSetPurchased(eventId);
  const setPersonal = useSetPersonal(eventId);
  const setShopper = useSetShopper(eventId);
  const [text, setText] = useState('');
  const [personal, setPersonalDraft] = useState(false);
  const [detailsOpen, setDetailsOpen] = useState(false);
  const [pickingShopper, setPickingShopper] = useState(false);
  // Our own confirm sheet: Alert.alert with buttons does nothing on the web.
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  // One request per line / tick / delete at a time; the same text can't go in twice within 800 ms.
  const once = useInFlight();
  const onceText = useInFlight(800);

  // Turning split bill off for the party keeps each category's choice for later.
  const split = splitEnabled && category.mode === 'split_bill';
  const hasDetails = (isHost && splitEnabled) || split;
  const canAdd = split ? canWish : canBring;
  const shopperId = effectiveShopper(category, hostId, new Set(going.map((g) => g.user_id)));
  const isShopper = shopperId === meId;
  const canTick = isHost || isShopper;
  const firstName = (id: string) => (id === meId ? t('card.you') : (profiles.get(id)?.display_name.split(' ')[0] ?? t('notif.someone')));
  const bought = category.contributions.filter((c) => c.is_purchased).length;
  const error = add.error ?? remove.error ?? setPurchased.error ?? setMode.error ?? setPersonal.error ?? setShopper.error;

  const submit = () => {
    const body = text.trim();
    if (!body || add.isPending) return;
    const isPersonal = split && personal;
    onceText(`add:${body.toLowerCase()}`, (done) =>
      once('add', (doneAdd) => {
        // The line shows in the list at once, so the box empties at once; it comes back if the save fails.
        setText('');
        setPersonalDraft(false);
        add.mutate(
          { itemId: category.id, body, isPersonal },
          {
            onError: () => {
              setText((now) => now || body);
              setPersonalDraft(isPersonal);
            },
            onSettled: () => {
              doneAdd();
              done();
            },
          },
        );
      }),
    );
  };

  const togglePurchased = (id: string, value: boolean) =>
    once(`tick:${id}`, (done) => setPurchased.mutate({ id, value }, { onSettled: done }));

  const togglePersonal = (id: string, value: boolean) =>
    once(`personal:${id}`, (done) => setPersonal.mutate({ id, value }, { onSettled: done }));

  const pickShopper = (id: string) => {
    setPickingShopper(false);
    if (id !== shopperId) {
      once('shopper', (done) => setShopper.mutate({ id: category.id, shopperId: id === hostId ? null : id }, { onSettled: done }));
    }
  };

  const removeLine = (id: string) => once(`remove:${id}`, (done) => remove.mutate(id, { onSettled: done }));

  const confirmDeleteCategory = () => {
    setDeleteError(null);
    setDeleteOpen(true);
  };

  const deleteCategory = () =>
    once('delete-category', (done) => {
      setDeleteError(null);
      delCategory.mutate(category.id, {
        onSuccess: () => setDeleteOpen(false),
        onError: (e) => setDeleteError(errorMessage(e)),
        onSettled: done,
      });
    });

  const count =
    split && category.contributions.length
      ? t('bring.boughtCount', { done: bought, n: category.contributions.length })
      : category.contributions.length || '—';

  const confirmSheet = isHost ? (
    <ConfirmSheet
      visible={deleteOpen}
      onClose={() => setDeleteOpen(false)}
      title={t('bring.removeCategory', { name: category.name })}
      body={t('bring.removeCategoryBody')}
      cancelLabel={t('common.cancel')}
      confirmLabel={t('common.remove')}
      busy={delCategory.isPending}
      error={deleteError}
      onConfirm={deleteCategory}
    />
  ) : null;

  const titleParts = (
    <>
      <Icon name={split ? 'cart-outline' : CATEGORY_ICON[category.category]} color="primary" />
      <ThemedText type="bold" numberOfLines={1} style={{ flex: 1 }}>
        {category.name}
      </ThemedText>
      <ThemedText type="mono" themeColor="textSecondary">
        {count}
      </ThemedText>
    </>
  );

  // Its own target, a sibling of the open / back area: a tap here only ever asks to delete.
  const trashButton = isHost ? (
    <IconButton
      name="trash-outline"
      size={18}
      color="textSecondary"
      label={t('bring.removeCategory', { name: category.name })}
      busy={delCategory.isPending}
      onPress={confirmDeleteCategory}
    />
  ) : null;

  const detailsPanel = (
    <View style={[styles.metaPanel, { borderColor: theme.border }]}>
      {isHost && splitEnabled ? (
        <Segmented<BringMode>
          compact
          value={category.mode ?? 'bring'}
          onChange={(mode) =>
            mode !== (category.mode ?? 'bring') && once('mode', (done) => setMode.mutate({ id: category.id, mode }, { onSettled: done }))
          }
          options={[
            { value: 'bring', label: t('bring.modeBring') },
            { value: 'split_bill', label: t('bring.modeSplit') },
          ]}
        />
      ) : null}
      {split ? (
        <>
          <Pressable
            disabled={!isHost || setShopper.isPending}
            onPress={() => setPickingShopper(!pickingShopper)}
            accessibilityRole={isHost ? 'button' : undefined}
            accessibilityLabel={isHost ? t('bring.changeShopper') : undefined}
            accessibilityState={{ expanded: isHost ? pickingShopper : undefined }}
            hitSlop={6}
            style={styles.selfStart}>
            <Row gap={Spacing.one}>
              <Icon name="bag-handle-outline" size={14} color="textSecondary" />
              <ThemedText type="small" themeColor="textSecondary" numberOfLines={1} style={{ flexShrink: 1 }}>
                {t('bring.shopper', { name: firstName(shopperId) })}
              </ThemedText>
              {isHost ? <Icon name={pickingShopper ? 'chevron-up' : 'chevron-down'} size={14} color="textSecondary" /> : null}
            </Row>
          </Pressable>
          {isHost && pickingShopper ? (
            <Row style={{ flexWrap: 'wrap' }}>
              {going.map((g) => (
                <Chip key={g.user_id} label={firstName(g.user_id)} selected={g.user_id === shopperId} onPress={() => pickShopper(g.user_id)} />
              ))}
            </Row>
          ) : null}
          <ThemedText type="small" themeColor="textSecondary">
            {t(isShopper ? 'bring.splitHintShopper' : isHost ? 'bring.splitHintHost' : 'bring.splitHintGuest')}
          </ThemedText>
        </>
      ) : null}
    </View>
  );

  // The focus view always shows the settings; the card keeps them behind a toggle.
  const showDetails = hasDetails && (focus || detailsOpen);

  const itemList = category.contributions.length ? (
    <View style={[styles.list, { borderColor: theme.border }, showDetails && { borderTopWidth: 0 }]}>
      {category.contributions.map((c) => {
        const who = profiles.get(c.user_id);
        const mine = c.user_id === meId;
        const done = split && c.is_purchased;
        const ticking = setPurchased.isPending && setPurchased.variables?.id === c.id;
        const removing = remove.isPending && remove.variables === c.id;
        // Not on the server yet: no id to tick, flag or delete.
        const pending = isOptimistic(c.id);
        const togglingPersonal = setPersonal.isPending && setPersonal.variables?.id === c.id;
        return (
          <Row key={c.id} gap={Spacing.two} style={[styles.itemRow, { opacity: pending ? 0.6 : 1 }]}>
            {split ? (
              <Pressable
                disabled={!canTick || ticking || pending}
                onPress={() => togglePurchased(c.id, !c.is_purchased)}
                accessibilityRole="checkbox"
                accessibilityState={{ checked: c.is_purchased, disabled: !canTick, busy: ticking }}
                accessibilityLabel={canTick ? t(c.is_purchased ? 'bring.markNotBought' : 'bring.markBought') : c.body}
                hitSlop={10}>
                <Icon name={c.is_purchased ? 'checkbox' : 'square-outline'} size={22} color={c.is_purchased ? 'success' : 'textSecondary'} />
              </Pressable>
            ) : null}
            <Avatar uri={who?.avatar_url} name={who?.display_name ?? '?'} size={22} />
            <ThemedText style={{ flex: 1, minWidth: 0 }}>
              <ThemedText type="bold">{mine ? t('card.you') : (who?.display_name.split(' ')[0] ?? t('notif.someone'))}</ThemedText>
              <ThemedText themeColor="textSecondary">{' · '}</ThemedText>
              <ThemedText themeColor={done ? 'textSecondary' : 'text'} style={done ? { textDecorationLine: 'line-through' } : undefined}>
                {c.body}
              </ThemedText>
              {split && c.is_personal && c.personal_amount != null ? (
                <ThemedText type="mono" themeColor="textSecondary">{` · ${formatMoney(Number(c.personal_amount), DEFAULT_CURRENCY)}`}</ThemedText>
              ) : null}
            </ThemedText>
            {/* Only surface PERSONAL when it differs from the shared split-bill mode. */}
            {split && c.is_personal ? (
              mine ? (
                <Pressable
                  onPress={() => togglePersonal(c.id, false)}
                  disabled={pending || togglingPersonal}
                  accessibilityRole="switch"
                  accessibilityState={{ checked: true }}
                  accessibilityLabel={t('bring.personalOn')}
                  hitSlop={8}>
                  <Badge label={t('bring.personal')} color="accent" />
                </Pressable>
              ) : (
                <Badge label={t('bring.personal')} color="accent" />
              )
            ) : split && mine && !pending ? (
              <IconButton
                name="person-outline"
                size={16}
                color="textSecondary"
                label={t('bring.personalOn')}
                busy={togglingPersonal}
                onPress={() => togglePersonal(c.id, true)}
              />
            ) : null}
            {(mine || isHost) && !pending ? (
              <IconButton
                name="close"
                size={16}
                color="textSecondary"
                label={t('common.remove')}
                busy={removing}
                onPress={() => removeLine(c.id)}
              />
            ) : null}
          </Row>
        );
      })}
    </View>
  ) : null;

  const addRow = canAdd ? (
    <Row gap={Spacing.one} style={styles.addRow}>
      <View style={{ flex: 1, minWidth: 0 }}>
        <TextField
          placeholder={t(split ? 'bring.wishPlaceholder' : 'bring.placeholder')}
          value={text}
          onChangeText={setText}
          maxLength={120}
          onSubmitEditing={submit}
          returnKeyType="send"
          // Focus view: Return adds the line and keeps the keyboard up for the next one.
          submitBehavior={focus ? 'submit' : undefined}
          style={styles.inlineInput}
        />
      </View>
      {split ? (
        <Pressable
          onPress={() => setPersonalDraft(!personal)}
          accessibilityRole="switch"
          accessibilityState={{ checked: personal }}
          accessibilityLabel={t('bring.personalOnly')}
          hitSlop={6}
          style={({ pressed }) => [
            styles.personalToggle,
            {
              borderColor: personal ? theme.accent : theme.border,
              backgroundColor: personal ? theme.accentSoft : 'transparent',
              opacity: pressed ? 0.7 : 1,
            },
          ]}>
          <Icon name={personal ? 'person' : 'person-outline'} size={14} color={personal ? 'accent' : 'textSecondary'} />
          <ThemedText type="small" themeColor={personal ? 'accent' : 'textSecondary'} numberOfLines={1} style={styles.personalToggleText}>
            {t('bring.personal')}
          </ThemedText>
        </Pressable>
      ) : null}
      <IconButton
        name="arrow-up-circle"
        size={32}
        color={text.trim() ? 'primary' : 'textSecondary'}
        label={t('bring.add')}
        disabled={!text.trim()}
        busy={add.isPending}
        onPress={submit}
      />
    </Row>
  ) : null;
  const errorLine = error ? <ErrorText message={errorMessage(error)} /> : null;

  if (focus) {
    return (
      <View style={styles.focusScreen}>
        {confirmSheet}
        <Row style={[styles.focusHeader, { borderColor: theme.border }]}>
          <IconButton name="chevron-back" outlined label={t('bring.closeFocus')} onPress={() => onClose?.()} />
          {titleParts}
          {trashButton}
        </Row>
        <ScrollView style={styles.focusScreen} contentContainerStyle={styles.focusBody} keyboardShouldPersistTaps="handled">
          {hasDetails ? detailsPanel : null}
          {itemList ?? (
            <ThemedText type="small" themeColor="textSecondary">
              {t('bring.focusEmpty')}
            </ThemedText>
          )}
        </ScrollView>
        {addRow || errorLine ? (
          <View style={[styles.focusFooter, { borderColor: theme.border }]}>
            {errorLine}
            {addRow}
          </View>
        ) : null}
      </View>
    );
  }

  return (
    <View style={[styles.block, { borderColor: theme.border, backgroundColor: theme.backgroundElement }]}>
      {confirmSheet}
      <View style={styles.header}>
        <Row>
          {/* The only way into the focus view: the header band. Rows, ticks and the input below never open it. */}
          <Pressable
            onPress={onOpen}
            accessibilityRole="button"
            accessibilityLabel={t('bring.openFocus', { name: category.name })}
            style={({ pressed }) => [styles.openArea, { opacity: pressed ? 0.65 : 1 }]}>
            <Row style={{ flex: 1 }}>
              {titleParts}
              <Icon name="expand-outline" size={14} color="textSecondary" />
            </Row>
          </Pressable>
          {trashButton}
        </Row>

        {hasDetails ? (
          <Pressable
            onPress={() => setDetailsOpen((open) => !open)}
            accessibilityRole="button"
            accessibilityState={{ expanded: detailsOpen }}
            hitSlop={6}
            style={({ pressed }) => [styles.metaToggle, { opacity: pressed ? 0.65 : 1 }]}>
            <Row gap={Spacing.one} style={{ maxWidth: '100%' }}>
              {split ? (
                <>
                  <Icon name="bag-handle-outline" size={13} color="accent" />
                  <ThemedText type="small" themeColor="textSecondary" numberOfLines={1} style={{ flexShrink: 1 }}>
                    {`${t('bring.splitBadge')} · ${t('bring.shopper', { name: firstName(shopperId) })}`}
                  </ThemedText>
                </>
              ) : (
                <ThemedText type="small" themeColor="textSecondary" numberOfLines={1} style={{ flexShrink: 1 }}>
                  {t('bring.modeBring')}
                </ThemedText>
              )}
              <Icon name={detailsOpen ? 'chevron-up' : 'chevron-down'} size={14} color="textSecondary" />
            </Row>
          </Pressable>
        ) : null}
      </View>

      {showDetails ? detailsPanel : null}
      {itemList}
      {addRow}
      {errorLine}
    </View>
  );
}

function AddCategoryForm({ eventId, existing }: { eventId: string; existing: string[] }) {
  const t = useT();
  const add = useAddCategory(eventId);
  const once = useInFlight(800);
  const [name, setName] = useState('');
  const presets = BRING_PRESETS.filter((p) => !existing.includes(t(p.key).toLowerCase()));

  // A double tap on "Drinks" mustn't create two Drinks categories.
  const create = (v: { name: string; category: BringCategory['category'] }, onSuccess?: () => void) =>
    once(`category:${v.name.toLowerCase()}`, (done) =>
      add.mutate({ ...v, sort: existing.length }, { onSuccess, onSettled: done }),
    );

  const submit = () => {
    const n = name.trim();
    if (!n || add.isPending) return;
    create({ name: n, category: 'other' }, () => setName(''));
  };

  return (
    <View style={{ gap: Spacing.two }}>
      {presets.length ? (
        <Row style={{ flexWrap: 'wrap' }}>
          {presets.map((p) => (
            <Chip
              key={p.key}
              icon="add"
              label={t(p.key)}
              onPress={add.isPending ? undefined : () => create({ name: t(p.key), category: p.category })}
            />
          ))}
        </Row>
      ) : null}
      <Row gap={Spacing.one}>
        <View style={{ flex: 1 }}>
          <TextField placeholder={t('bring.newCategory')} value={name} onChangeText={setName} maxLength={60} onSubmitEditing={submit} />
        </View>
        <IconButton
          name="add-circle"
          size={34}
          color={name.trim() ? 'primary' : 'textSecondary'}
          label={t('bring.addCategory')}
          disabled={!name.trim()}
          busy={add.isPending}
          onPress={submit}
        />
      </Row>
      {add.error ? <ErrorText message={add.error.message} /> : null}
    </View>
  );
}

const makeStyles = () =>
  StyleSheet.create({
    block: { borderWidth: 1, borderRadius: Radius.lg, padding: Spacing.three, gap: Spacing.two },
    header: { gap: Spacing.half },
    metaToggle: { alignSelf: 'flex-start', maxWidth: '100%', paddingVertical: 2, paddingLeft: 28 },
    metaPanel: {
      borderTopWidth: StyleSheet.hairlineWidth,
      borderBottomWidth: StyleSheet.hairlineWidth,
      paddingVertical: Spacing.two,
      gap: Spacing.two,
    },
    list: { borderTopWidth: StyleSheet.hairlineWidth, paddingTop: Spacing.two, gap: Spacing.two },
    itemRow: { alignItems: 'center', minHeight: 32 },
    addRow: { paddingTop: Spacing.one },
    inlineInput: { minHeight: 42, paddingHorizontal: 12, fontSize: 15 },
    personalToggle: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 4,
      height: 42,
      paddingHorizontal: 10,
      borderRadius: Radius.md,
      borderWidth: 1,
    },
    personalToggleText: { fontSize: 12 },
    openArea: { flex: 1, minWidth: 0, minHeight: 32, justifyContent: 'center' },
    selfStart: { alignSelf: 'flex-start', maxWidth: '100%' },
    focusScreen: { flex: 1 },
    focusColumn: { flex: 1, width: '100%', maxWidth: 720, alignSelf: 'center' },
    focusHeader: {
      paddingHorizontal: Spacing.three,
      paddingVertical: Spacing.two,
      borderBottomWidth: StyleSheet.hairlineWidth,
    },
    focusBody: { padding: Spacing.three, gap: Spacing.two, flexGrow: 1 },
    focusFooter: {
      paddingHorizontal: Spacing.three,
      paddingVertical: Spacing.two,
      gap: Spacing.two,
      borderTopWidth: StyleSheet.hairlineWidth,
    },
  });
