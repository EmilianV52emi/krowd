import { useState } from 'react';
import { Switch, View } from 'react-native';

import { DateTimeField } from '@/components/date-time-field';
import { FriendPicker } from '@/components/friend-picker';
import { PlaceField } from '@/components/place-field';
import { ThemedText } from '@/components/themed-text';
import { Button, ErrorText, FieldLabel, Row, Segmented, TextField } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { useCreateOuting } from '@/features/outings';
import { useTheme } from '@/hooks/use-theme';
import { useT } from '@/lib/i18n';
import { useCurrentLocation } from '@/lib/location';
import type { OutingVisibility, Place } from '@/lib/types';
import { errorMessage } from '@/lib/errors';

function tonightAt22() {
  const d = new Date();
  if (d.getHours() >= 22) d.setHours(d.getHours() + 1, 0, 0, 0);
  else d.setHours(22, 0, 0, 0);
  return d;
}

/** "I'm going out" — to a venue, or just "who's in?" around my area. */
export function OutingForm({ onCreated }: { onCreated: (id: string) => void }) {
  const t = useT();
  const theme = useTheme();
  const create = useCreateOuting();
  const [noVenue, setNoVenue] = useState(false);
  const location = useCurrentLocation();
  const [place, setPlace] = useState<Place | null>(null);
  const [startsAt, setStartsAt] = useState(tonightAt22);
  const [earliest] = useState(() => new Date(Date.now() - 3600_000));
  const [message, setMessage] = useState('');
  const [visibility, setVisibility] = useState<OutingVisibility>('nearby');
  const [audience, setAudience] = useState<string[]>([]);

  const hasWhere = noVenue ? !!location.coords : !!place;
  const valid = hasWhere && (visibility !== 'specific' || audience.length > 0);

  const submit = () =>
    create.mutate(
      {
        place: noVenue ? null : place,
        area: noVenue && location.coords ? { ...location.coords, city: null } : null,
        startsAt,
        message,
        visibility,
        audience,
      },
      { onSuccess: onCreated },
    );

  return (
    <View style={{ gap: Spacing.four }}>
      {noVenue ? null : (
        <PlaceField label={t('outingForm.where')} value={place} onChange={setPlace} placeholder={t('outingForm.wherePlaceholder')} />
      )}
      <View style={{ gap: Spacing.one }}>
        <Row style={{ justifyContent: 'space-between' }}>
          <ThemedText type="bold" style={{ flex: 1 }}>
            {t('outingForm.noVenue')}
          </ThemedText>
          <Switch
            value={noVenue}
            onValueChange={(on) => {
              setNoVenue(on);
              // Flipping the switch is the tap that may show the location prompt (once).
              if (on && !location.coords) location.request();
            }}
            trackColor={{ true: theme.primaryFill, false: theme.backgroundSelected }}
            thumbColor={theme.text}
          />
        </Row>
        {noVenue ? (
          <ThemedText type="small" themeColor={location.status === 'denied' ? 'warning' : 'textSecondary'}>
            {t(location.status === 'denied' ? 'outingForm.needLocation' : 'outingForm.noVenueHelp')}
          </ThemedText>
        ) : null}
      </View>

      <DateTimeField label={t('outingForm.when')} value={startsAt} onChange={setStartsAt} minimumDate={earliest} />
      <TextField
        label={t('outingForm.message')}
        placeholder={t('outingForm.messagePlaceholder')}
        value={message}
        onChangeText={setMessage}
        maxLength={200}
        multiline
      />

      <View style={{ gap: Spacing.two }}>
        <FieldLabel>{t('outingForm.who')}</FieldLabel>
        <Segmented
          value={visibility}
          onChange={setVisibility}
          options={[
            { value: 'nearby', label: t('outingForm.public') },
            { value: 'friends', label: t('outingForm.allFriends') },
            { value: 'specific', label: t('outingForm.pick') },
          ]}
        />
        <ThemedText type="small" themeColor="textSecondary">
          {t(`outingForm.help.${visibility}`)} {t('outingForm.expires')}
        </ThemedText>
      </View>

      {visibility === 'specific' ? <FriendPicker selected={audience} onChange={setAudience} /> : null}

      {create.error ? <ErrorText message={errorMessage(create.error)} /> : null}
      <Button title={t('outingForm.post')} icon="moon-outline" disabled={!valid} loading={create.isPending} onPress={submit} />
    </View>
  );
}
