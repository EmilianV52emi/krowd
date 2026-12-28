import { useState } from 'react';
import { Pressable, StyleSheet, Switch, View } from 'react-native';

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
import { useTheme } from '@/hooks/use-theme';
import { errorMessage } from '@/lib/errors';
import { useT } from '@/lib/i18n';
import type { BringMode, EventGuest } from '@/lib/types';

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
  const t = useT();
  const theme = useTheme();
  const potluck = usePotluck(eventId);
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

  return (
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
        <CategoryBlock
          key={c.id}
          eventId={eventId}
          category={c}
          meId={meId}
          isHost={isHost}
          hostId={hostId}
          going={going}
          canBring={canBring}
          canWish={canWish}
          splitEnabled={splitEnabled}
          profiles={profiles}
        />
      ))}

      {isHost ? <AddCategoryForm eventId={eventId} existing={categories.map((c) => c.name.toLowerCase())} /> : null}
    </Section>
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
  const [pickingShopper, setPickingShopper] = useState(false);
  // Our own confirm sheet: Alert.alert with buttons does nothing on the web.
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  // One request per line / tick / delete at a time; the same text can't go in twice within 800 ms.
  const once = useInFlight();
  const onceText = useInFlight(800);

  // Turning split bill off for the party keeps each category's choice for later.
  const split = splitEnabled && category.mode === 'split_bill';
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

  return (
    <View style={[styles.block, { borderColor: theme.border, backgroundColor: theme.backgroundElement }]}>
      {isHost ? (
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
      ) : null}
      <Row>
        <Icon name={split ? 'cart-outline' : CATEGORY_ICON[category.category]} color="primary" />
        <ThemedText type="bold" numberOfLines={1} style={{ flex: 1 }}>
          {category.name}
        </ThemedText>
        <ThemedText type="mono" themeColor="textSecondary">
          {split && category.contributions.length
            ? t('bring.boughtCount', { done: bought, n: category.contributions.length })
            : category.contributions.length || '—'}
        </ThemedText>
        {isHost ? (
          <IconButton
            name="trash-outline"
            size={18}
            color="textSecondary"
            label={t('bring.removeCategory', { name: category.name })}
            busy={delCategory.isPending}
            onPress={confirmDeleteCategory}
          />
        ) : null}
      </Row>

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
      ) : split ? (
        <View style={{ alignSelf: 'flex-start' }}>
          <Badge label={t('bring.splitBadge')} color="accent" />
        </View>
      ) : null}
      {split ? (
        <>
          <Pressable
            disabled={!isHost || setShopper.isPending}
            onPress={() => setPickingShopper(!pickingShopper)}
            accessibilityRole={isHost ? 'button' : undefined}
            accessibilityLabel={isHost ? t('bring.changeShopper') : undefined}
            accessibilityState={{ expanded: isHost ? pickingShopper : undefined }}
            hitSlop={6}>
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

      {category.contributions.map((c) => {
        const who = profiles.get(c.user_id);
        const mine = c.user_id === meId;
        const done = split && c.is_purchased;
        const ticking = setPurchased.isPending && setPurchased.variables?.id === c.id;
        const removing = remove.isPending && remove.variables === c.id;
        // Not on the server yet: no id to tick, flag or delete.
        const pending = isOptimistic(c.id);
        return (
          <Row key={c.id} style={{ alignItems: 'flex-start', opacity: pending ? 0.6 : 1 }}>
            {split ? (
              <Pressable
                disabled={!canTick || ticking || pending}
                onPress={() => togglePurchased(c.id, !c.is_purchased)}
                accessibilityRole="checkbox"
                accessibilityState={{ checked: c.is_purchased, disabled: !canTick, busy: ticking }}
                accessibilityLabel={canTick ? t(c.is_purchased ? 'bring.markNotBought' : 'bring.markBought') : c.body}
                hitSlop={10}>
                <Icon name={c.is_purchased ? 'checkbox' : 'square-outline'} size={24} color={c.is_purchased ? 'success' : 'textSecondary'} />
              </Pressable>
            ) : null}
            <Avatar uri={who?.avatar_url} name={who?.display_name ?? '?'} size={24} />
            <ThemedText style={{ flex: 1 }}>
              <ThemedText type="bold">{mine ? t('card.you') : (who?.display_name.split(' ')[0] ?? t('notif.someone'))}</ThemedText>
              <ThemedText themeColor="textSecondary">{' · '}</ThemedText>
              <ThemedText themeColor={done ? 'textSecondary' : 'text'} style={done ? { textDecorationLine: 'line-through' } : undefined}>
                {c.body}
              </ThemedText>
              {split && c.is_personal && c.personal_amount != null ? (
                <ThemedText type="mono" themeColor="textSecondary">{` · ${formatMoney(Number(c.personal_amount), DEFAULT_CURRENCY)}`}</ThemedText>
              ) : null}
            </ThemedText>
            {split && mine ? (
              <Pressable
                onPress={() => togglePersonal(c.id, !c.is_personal)}
                disabled={pending || (setPersonal.isPending && setPersonal.variables?.id === c.id)}
                accessibilityRole="switch"
                accessibilityState={{ checked: c.is_personal }}
                accessibilityLabel={t('bring.personalOn')}
                hitSlop={8}
                style={{ alignSelf: 'center' }}>
                <Badge label={t('bring.personal')} color={c.is_personal ? 'accent' : 'textSecondary'} />
              </Pressable>
            ) : split && c.is_personal ? (
              <View style={{ alignSelf: 'center' }}>
                <Badge label={t('bring.personal')} color="accent" />
              </View>
            ) : null}
            {(mine || isHost) && !pending ? (
              <IconButton
                name="close"
                size={18}
                color="textSecondary"
                label={t('common.remove')}
                busy={removing}
                onPress={() => removeLine(c.id)}
              />
            ) : null}
          </Row>
        );
      })}

      {canAdd && split ? (
        <View style={{ alignSelf: 'flex-start' }}>
          <Chip
            icon={personal ? 'checkmark' : 'person-outline'}
            label={t('bring.personalOnly')}
            selected={personal}
            onPress={() => setPersonalDraft(!personal)}
          />
        </View>
      ) : null}
      {canAdd ? (
        <Row gap={Spacing.one}>
          <View style={{ flex: 1 }}>
            <TextField
              placeholder={t(split ? 'bring.wishPlaceholder' : 'bring.placeholder')}
              value={text}
              onChangeText={setText}
              maxLength={120}
              onSubmitEditing={submit}
              returnKeyType="send"
            />
          </View>
          <IconButton
            name="arrow-up-circle"
            size={34}
            color={text.trim() ? 'primary' : 'textSecondary'}
            label={t('bring.add')}
            disabled={!text.trim()}
            busy={add.isPending}
            onPress={submit}
          />
        </Row>
      ) : null}
      {error ? <ErrorText message={errorMessage(error)} /> : null}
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
  });
