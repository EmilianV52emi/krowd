import { useState } from 'react';
import { Alert, StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Avatar, Chip, ErrorText, Icon, IconButton, Row, Section, TextField } from '@/components/ui';
import { Radius, Spacing } from '@/constants/theme';
import {
  BRING_PRESETS,
  CATEGORY_ICON,
  useAddCategory,
  useAddContribution,
  useDeleteCategory,
  useDeleteContribution,
  usePotluck,
  type BringCategory,
} from '@/features/potluck';
import { useDesignStyles } from '@/hooks/use-design-styles';
import { useTheme } from '@/hooks/use-theme';
import { useT } from '@/lib/i18n';
import type { EventGuest } from '@/lib/types';

type Props = { eventId: string; meId: string; isHost: boolean; guests: EventGuest[] };

/**
 * "Who brings what": the host only sets categories (Drinks, Food…);
 * each guest writes in their own words what they bring under each one.
 */
export function PotluckSection({ eventId, meId, isHost, guests }: Props) {
  const t = useT();
  const potluck = usePotluck(eventId);

  const myStatus = guests.find((g) => g.user_id === meId)?.status;
  const canBring = myStatus === 'going' || myStatus === 'maybe';
  const profiles = new Map(guests.map((g) => [g.user_id, g.profile]));
  const categories = potluck.data ?? [];
  const bringers = new Set(categories.flatMap((c) => c.contributions.map((x) => x.user_id))).size;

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

      {categories.map((c) => (
        <CategoryBlock key={c.id} eventId={eventId} category={c} meId={meId} isHost={isHost} canBring={canBring} profiles={profiles} />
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
  canBring,
  profiles,
}: {
  eventId: string;
  category: BringCategory;
  meId: string;
  isHost: boolean;
  canBring: boolean;
  profiles: Map<string, EventGuest['profile']>;
}) {
  const styles = useDesignStyles(makeStyles);
  const t = useT();
  const theme = useTheme();
  const add = useAddContribution(eventId);
  const remove = useDeleteContribution(eventId);
  const delCategory = useDeleteCategory(eventId);
  const [text, setText] = useState('');

  const submit = () => {
    const body = text.trim();
    if (!body) return;
    add.mutate({ itemId: category.id, body }, { onSuccess: () => setText('') });
  };

  const confirmDeleteCategory = () =>
    Alert.alert(t('bring.removeCategory', { name: category.name }), t('bring.removeCategoryBody'), [
      { text: t('common.cancel'), style: 'cancel' },
      { text: t('common.remove'), style: 'destructive', onPress: () => delCategory.mutate(category.id) },
    ]);

  return (
    <View style={[styles.block, { borderColor: theme.border, backgroundColor: theme.backgroundElement }]}>
      <Row>
        <Icon name={CATEGORY_ICON[category.category]} color="primary" />
        <ThemedText type="bold" numberOfLines={1} style={{ flex: 1 }}>
          {category.name}
        </ThemedText>
        <ThemedText type="mono" themeColor="textSecondary">
          {category.contributions.length || '—'}
        </ThemedText>
        {isHost ? (
          <IconButton
            name="trash-outline"
            size={18}
            color="textSecondary"
            label={t('bring.removeCategory', { name: category.name })}
            onPress={confirmDeleteCategory}
          />
        ) : null}
      </Row>

      {category.contributions.map((c) => {
        const who = profiles.get(c.user_id);
        const mine = c.user_id === meId;
        return (
          <Row key={c.id} style={{ alignItems: 'flex-start' }}>
            <Avatar uri={who?.avatar_url} name={who?.display_name ?? '?'} size={24} />
            <ThemedText style={{ flex: 1 }}>
              <ThemedText type="bold">{mine ? t('card.you') : (who?.display_name.split(' ')[0] ?? t('notif.someone'))}</ThemedText>
              <ThemedText themeColor="textSecondary">{' · '}</ThemedText>
              {c.body}
            </ThemedText>
            {mine || isHost ? (
              <IconButton name="close" size={18} color="textSecondary" label={t('common.remove')} onPress={() => remove.mutate(c.id)} />
            ) : null}
          </Row>
        );
      })}

      {canBring ? (
        <Row gap={Spacing.one}>
          <View style={{ flex: 1 }}>
            <TextField
              placeholder={t('bring.placeholder')}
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
            onPress={submit}
          />
        </Row>
      ) : null}
      {add.error ? <ErrorText message={add.error.message} /> : null}
    </View>
  );
}

function AddCategoryForm({ eventId, existing }: { eventId: string; existing: string[] }) {
  const t = useT();
  const add = useAddCategory(eventId);
  const [name, setName] = useState('');
  const presets = BRING_PRESETS.filter((p) => !existing.includes(t(p.key).toLowerCase()));

  const submit = () => {
    const n = name.trim();
    if (!n) return;
    add.mutate({ name: n, category: 'other', sort: existing.length }, { onSuccess: () => setName('') });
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
              onPress={() => add.mutate({ name: t(p.key), category: p.category, sort: existing.length })}
            />
          ))}
        </Row>
      ) : null}
      <Row gap={Spacing.one}>
        <View style={{ flex: 1 }}>
          <TextField placeholder={t('bring.newCategory')} value={name} onChangeText={setName} maxLength={60} onSubmitEditing={submit} />
        </View>
        <IconButton name="add-circle" size={34} color={name.trim() ? 'primary' : 'textSecondary'} label={t('bring.addCategory')} onPress={submit} />
      </Row>
      {add.error ? <ErrorText message={add.error.message} /> : null}
    </View>
  );
}

const makeStyles = () =>
  StyleSheet.create({
    block: { borderWidth: 1, borderRadius: Radius.lg, padding: Spacing.three, gap: Spacing.two },
  });
