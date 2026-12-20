import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';

import { DateTimeField } from '@/components/date-time-field';
import { PlaceField } from '@/components/place-field';
import { ThemedText } from '@/components/themed-text';
import { Button, EmptyState, ErrorText, Icon, Loading, Row, Screen } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { canChangeOuting, useChangeOuting, useOuting } from '@/features/outings';
import { useT } from '@/lib/i18n';
import type { OutingCard, Place } from '@/lib/types';
import { errorMessage } from '@/lib/errors';
import { useMe } from '@/providers/auth-provider';

/** The one-time move of a night out: a new place and/or time. */
export default function EditOutingScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const t = useT();
  const me = useMe();
  const outing = useOuting(id);

  if (outing.isPending) return <Loading />;
  const o = outing.data;
  if (!o || o.author_id !== me.id) return <EmptyState icon="lock-closed-outline" title={t('outing.ended')} />;
  if (!canChangeOuting(o)) {
    return (
      <Screen>
        <EmptyState
          icon="time-outline"
          title={o.changed_at ? t('outingEdit.usedTitle') : t('outingEdit.tooLateTitle')}
          body={t('outingEdit.onlyCancel')}
        />
      </Screen>
    );
  }
  return <ChangeForm outing={o} />;
}

function ChangeForm({ outing }: { outing: OutingCard }) {
  const t = useT();
  const change = useChangeOuting(outing.id);
  const original: Place | null = outing.venue_name
    ? {
        placeId: outing.google_place_id,
        name: outing.venue_name,
        address: outing.address ?? '',
        lat: outing.lat,
        lng: outing.lng,
        city: outing.city,
      }
    : null;
  const [place, setPlace] = useState<Place | null>(original);
  const [startsAt, setStartsAt] = useState(() => new Date(outing.starts_at));
  const [earliest] = useState(() => new Date());
  const [error, setError] = useState<string | null>(null);

  const placeMoved = !!place && (!original || place.lat !== original.lat || place.lng !== original.lng);
  const timeMoved = startsAt.getTime() !== new Date(outing.starts_at).getTime();
  const changed = placeMoved || timeMoved;

  const save = () => {
    setError(null);
    change.mutate(
      { startsAt, place: placeMoved ? place : null },
      {
        onSuccess: () => router.back(),
        onError: (e) =>
          setError(
            e.message.includes('already_changed')
              ? t('outingEdit.usedTitle')
              : e.message.includes('too_late')
                ? t('outingEdit.tooLateTitle')
                : errorMessage(e),
          ),
      },
    );
  };

  return (
    <Screen footer={<Button title={t('outingEdit.save')} disabled={!changed} loading={change.isPending} onPress={save} />}>
      <Row gap={Spacing.two} style={{ alignItems: 'flex-start' }}>
        <Icon name="information-circle-outline" color="warning" />
        <View style={{ flex: 1, gap: 2 }}>
          <ThemedText type="bold">{t('outingEdit.onceTitle')}</ThemedText>
          <ThemedText type="small" themeColor="textSecondary">
            {outing.join_count ? t('outingEdit.onceBody', { n: outing.join_count }) : t('outingEdit.onceBodyNobody')}
          </ThemedText>
        </View>
      </Row>
      <PlaceField label={t('outingForm.where')} value={place} onChange={setPlace} placeholder={t('outingForm.wherePlaceholder')} />
      <DateTimeField label={t('outingForm.when')} value={startsAt} onChange={setStartsAt} minimumDate={earliest} />
      {error ? <ErrorText message={error} /> : null}
    </Screen>
  );
}
