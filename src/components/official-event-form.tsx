import { useState } from 'react';
import { View } from 'react-native';

import { BannerField } from '@/components/banner-field';
import { CountyField } from '@/components/county-field';
import { CurrencyPicker } from '@/components/currency-picker';
import { DateTimeField } from '@/components/date-time-field';
import { PlaceField } from '@/components/place-field';
import { ThemedText } from '@/components/themed-text';
import { Button, ErrorText, FieldLabel, Row, TextField } from '@/components/ui';
import { VerifiedBadge } from '@/components/verified-badge';
import { countyAt } from '@/constants/counties';
import { Spacing } from '@/constants/theme';
import type { EventInput } from '@/features/events';
import { preferredCurrency, type Currency } from '@/lib/currency';
import { useT } from '@/lib/i18n';
import { isTicketUrl } from '@/lib/tickets';
import type { PartyEvent, Place } from '@/lib/types';

function nextSaturdayEvening() {
  const d = new Date();
  d.setDate(d.getDate() + ((6 - d.getDay() + 7) % 7 || 7));
  d.setHours(22, 0, 0, 0);
  return d;
}

/** "" → free, "60" / "59,90" → number, anything else → NaN. */
function parsePrice(s: string) {
  const v = s.trim().replace(',', '.');
  if (!v) return null;
  return /^\d{1,6}(\.\d{1,2})?$/.test(v) ? Number(v) : NaN;
}

type Props = {
  initial?: PartyEvent;
  submitLabel: string;
  busy: boolean;
  error?: string | null;
  onSubmit: (input: EventInput) => void;
};

/**
 * "Post event" for verified organizers: an official, public event with a ticket link.
 * No guest invites, "who brings what", split bill or song requests.
 */
export function OfficialEventForm({ initial, submitLabel, busy, error, onSubmit }: Props) {
  const t = useT();
  const [title, setTitle] = useState(initial?.title ?? '');
  const [description, setDescription] = useState(initial?.description ?? '');
  const [startsAt, setStartsAt] = useState(() => (initial ? new Date(initial.starts_at) : nextSaturdayEvening()));
  const [now] = useState(() => new Date());
  const [place, setPlace] = useState<Place | null>(
    initial?.lat != null && initial.lng != null
      ? {
          placeId: initial.google_place_id,
          name: initial.place_name ?? '',
          address: initial.address ?? '',
          lat: initial.lat,
          lng: initial.lng,
          city: initial.area,
          isVenue: initial.venue_public,
          photoUrl: initial.place_photo_url,
        }
      : null,
  );
  const [cover, setCover] = useState<string | null>(initial?.cover_url ?? null);
  const [price, setPrice] = useState(initial?.ticket_price != null ? String(initial.ticket_price) : '');
  const [ticketUrl, setTicketUrl] = useState(initial?.ticket_url ?? '');
  const [currency, setCurrency] = useState<Currency>(() => initial?.currency ?? preferredCurrency());
  const [county, setCounty] = useState<string | null>(
    () => initial?.county ?? (initial?.lat != null && initial.lng != null ? (countyAt(initial.lat, initial.lng)?.name ?? null) : null),
  );

  const pickPlace = (p: Place) => {
    setPlace(p);
    // Mamaia, Costinești, 23 August… → Constanța: worked out offline from the map point.
    const c = countyAt(p.lat, p.lng);
    if (c) setCounty(c.name);
  };

  const ticketPrice = parsePrice(price);
  const priceInvalid = Number.isNaN(ticketPrice);
  const link = ticketUrl.trim();
  const linkInvalid = !!link && !isTicketUrl(link);

  const submit = () =>
    onSubmit({
      title: title.trim(),
      theme: null,
      description: description.trim() || null,
      starts_at: startsAt.toISOString(),
      ends_at: initial?.ends_at && new Date(initial.ends_at) > startsAt ? initial.ends_at : null,
      place_name: place?.name ?? null,
      address: place?.address ?? null,
      google_place_id: place?.placeId ?? null,
      lat: place?.lat ?? null,
      lng: place?.lng ?? null,
      area: place?.city ?? initial?.area ?? null,
      guest_can_invite: false,
      split_bill_enabled: false,
      music_requests_enabled: false,
      visibility: 'public',
      capacity: null,
      ticket_price: ticketPrice,
      currency,
      county,
      ticket_url: link || null,
      event_kind: 'official_event',
      cover_url: cover,
      place_photo_url: place?.photoUrl ?? null,
      venue_public: !!place?.isVenue,
    });

  return (
    <View style={{ gap: Spacing.four }}>
      <Row>
        <VerifiedBadge label />
        <ThemedText type="small" themeColor="textSecondary" style={{ flex: 1 }}>
          {t('official.publicNote')}
        </ThemedText>
      </Row>

      <BannerField cover={cover} placePhoto={place?.isVenue ? (place.photoUrl ?? null) : null} title={title} onChange={setCover} />

      <TextField label={t('eventForm.name')} placeholder={t('eventForm.namePlaceholder')} value={title} onChangeText={setTitle} maxLength={80} />
      <DateTimeField label={t('eventForm.starts')} value={startsAt} onChange={setStartsAt} minimumDate={initial ? undefined : now} />
      <PlaceField label={t('eventForm.where')} value={place} onChange={pickPlace} placeholder={t('eventForm.wherePlaceholder')} />
      <CountyField value={county} onChange={setCounty} />

      <TextField
        label={t('eventForm.details')}
        placeholder={t('eventForm.detailsPlaceholder')}
        value={description}
        onChangeText={setDescription}
        multiline
        maxLength={1000}
      />

      <Row style={{ alignItems: 'flex-start' }}>
        <View style={{ flex: 1 }}>
          <TextField
            label={t('eventForm.price')}
            placeholder={t('official.pricePlaceholder')}
            keyboardType="decimal-pad"
            value={price}
            onChangeText={setPrice}
            maxLength={9}
            error={priceInvalid ? t('eventForm.priceInvalid') : null}
          />
        </View>
        <View style={{ gap: Spacing.two }}>
          <FieldLabel>{t('currency.label')}</FieldLabel>
          <CurrencyPicker value={currency} onChange={setCurrency} />
        </View>
      </Row>

      <View style={{ gap: Spacing.one }}>
        <TextField
          label={t('official.ticketLink')}
          placeholder={t('official.ticketLinkPlaceholder')}
          value={ticketUrl}
          onChangeText={setTicketUrl}
          keyboardType="url"
          autoCapitalize="none"
          autoCorrect={false}
          maxLength={500}
          error={linkInvalid ? t('official.ticketLinkInvalid') : null}
        />
        <ThemedText type="small" themeColor="textSecondary">
          {t('official.ticketLinkHelp')}
        </ThemedText>
      </View>

      {!place ? <ErrorText message={t('official.needPlace')} /> : null}
      {error ? <ErrorText message={error} /> : null}
      <Button title={submitLabel} loading={busy} disabled={!title.trim() || !place || priceInvalid || linkInvalid} onPress={submit} />
    </View>
  );
}
