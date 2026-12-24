import { useState } from 'react';
import { Switch, View } from 'react-native';

import { BannerField } from '@/components/banner-field';
import { EventDateField } from '@/components/event-date-field';
import { PlaceField } from '@/components/place-field';
import { ThemedText } from '@/components/themed-text';
import { parsePrice, TicketPriceField } from '@/components/ticket-price-field';
import { Button, Chip, ErrorText, FieldLabel, Row, Section, Segmented, TextField } from '@/components/ui';
import { countyAt } from '@/constants/counties';
import { Spacing } from '@/constants/theme';
import type { EventInput } from '@/features/events';
import { BRING_PRESETS } from '@/features/potluck';
import { useTheme } from '@/hooks/use-theme';
import { preferredCurrency, type Currency } from '@/lib/currency';
import { useT, type TKey } from '@/lib/i18n';
import type { BringMode, EventVisibility, PartyEvent, Place, PotluckCategory } from '@/lib/types';

export type EventFormResult = {
  input: EventInput;
  /** "Who brings what" categories to start with. */
  categories: { name: string; category: PotluckCategory; mode: BringMode }[];
};

const CAPACITIES = [null, 10, 20, 40, 80] as const;
const DEFAULT_CATEGORIES: TKey[] = ['bring.preset.drinks', 'bring.preset.snacks', 'bring.preset.other'];
/** The usual case: food is potluck, drinks and odds and ends (ice, cups…) are bought together and split. */
const DEFAULT_SPLIT: TKey[] = ['bring.preset.drinks', 'bring.preset.other'];

function nextSaturdayEvening() {
  const d = new Date();
  d.setDate(d.getDate() + ((6 - d.getDay() + 7) % 7 || 7));
  d.setHours(21, 0, 0, 0);
  return d;
}

type Props = {
  initial?: PartyEvent;
  submitLabel: string;
  busy: boolean;
  error?: string | null;
  onSubmit: (r: EventFormResult) => void;
};

export function EventForm({ initial, submitLabel, busy, error, onSubmit }: Props) {
  const t = useT();
  const theme = useTheme();
  const [title, setTitle] = useState(initial?.title ?? '');
  const [partyTheme, setPartyTheme] = useState(initial?.theme ?? '');
  const [description, setDescription] = useState(initial?.description ?? '');
  const [startsAt, setStartsAt] = useState(() => (initial ? new Date(initial.starts_at) : nextSaturdayEvening()));
  // Multi-day (festivals, weekends): the end comes from the calendar's range; one day = no end.
  const [endsAt, setEndsAt] = useState<Date | null>(() => (initial?.ends_at ? new Date(initial.ends_at) : null));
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
  // Free unless "Paid ticket" is turned on.
  const [paid, setPaid] = useState(initial?.ticket_price != null && Number(initial.ticket_price) > 0);
  const [price, setPrice] = useState(initial?.ticket_price != null ? String(initial.ticket_price) : '');
  const [currency, setCurrency] = useState<Currency>(() => initial?.currency ?? preferredCurrency());
  // Not asked: worked out from the place (Mamaia, Costinești… → Constanța) so Discover can show the whole county.
  const [county, setCounty] = useState<string | null>(
    () => initial?.county ?? (initial?.lat != null && initial.lng != null ? (countyAt(initial.lat, initial.lng)?.name ?? null) : null),
  );
  const [visibility, setVisibility] = useState<EventVisibility>(initial?.visibility ?? 'private');
  const [area, setArea] = useState(initial?.area ?? '');
  const [capacity, setCapacity] = useState<number | null>(initial?.capacity ?? null);
  const [guestCanInvite, setGuestCanInvite] = useState(initial?.guest_can_invite ?? false);
  const [categories, setCategories] = useState<TKey[]>(initial ? [] : DEFAULT_CATEGORIES);
  const [splitBill, setSplitBill] = useState(initial?.split_bill_enabled ?? false);
  const [musicRequests, setMusicRequests] = useState(initial?.music_requests_enabled ?? true);
  const [allowGuests, setAllowGuests] = useState(initial?.allow_guests ?? true);
  const [splitKeys, setSplitKeys] = useState<TKey[]>(DEFAULT_SPLIT);

  const isPublic = visibility === 'public';
  const themeIdeas = t('eventForm.themeIdeas').split('|');
  const ticketPrice = paid ? parsePrice(price) : null;
  // A paid ticket needs a valid price; off means free.
  const priceInvalid = paid && (ticketPrice == null || Number.isNaN(ticketPrice));

  const pickPlace = (p: Place) => {
    setPlace(p);
    if (!area.trim() && p.city) setArea(p.city);
    // Mamaia, Costinești, 23 August… → Constanța: worked out offline from the map point.
    const c = countyAt(p.lat, p.lng);
    if (c) setCounty(c.name);
  };

  const submit = () =>
    onSubmit({
      input: {
        title: title.trim(),
        theme: partyTheme.trim() || null,
        description: description.trim() || null,
        starts_at: startsAt.toISOString(),
        ends_at: endsAt ? endsAt.toISOString() : null,
        place_name: place?.name ?? null,
        address: place?.address ?? null,
        google_place_id: place?.placeId ?? null,
        lat: place?.lat ?? null,
        lng: place?.lng ?? null,
        guest_can_invite: guestCanInvite,
        split_bill_enabled: splitBill,
        music_requests_enabled: musicRequests,
        allow_guests: allowGuests,
        visibility,
        capacity: isPublic ? capacity : null,
        area: area.trim() || place?.city || null,
        ticket_price: ticketPrice,
        currency,
        county,
        cover_url: cover,
        place_photo_url: place?.photoUrl ?? null,
        venue_public: !!place?.isVenue,
      },
      categories: BRING_PRESETS.filter((c) => categories.includes(c.key)).map((c) => ({
        name: t(c.key),
        category: c.category,
        mode: splitBill && splitKeys.includes(c.key) ? 'split_bill' : 'bring',
      })),
    });

  return (
    <View style={{ gap: Spacing.four }}>
      {/* Banner first, like Post event; optional, the party can be created without one. */}
      <BannerField cover={cover} placePhoto={place?.isVenue ? (place.photoUrl ?? null) : null} title={title} onChange={setCover} />

      <TextField label={t('eventForm.name')} placeholder={t('eventForm.namePlaceholder')} value={title} onChangeText={setTitle} maxLength={80} />

      <View style={{ gap: Spacing.two }}>
        <TextField
          label={t('eventForm.theme')}
          placeholder={t('eventForm.themePlaceholder')}
          value={partyTheme}
          onChangeText={setPartyTheme}
          maxLength={80}
        />
        <Row style={{ flexWrap: 'wrap' }}>
          {themeIdeas.map((idea) => (
            <Chip key={idea} label={idea} selected={partyTheme === idea} onPress={() => setPartyTheme(partyTheme === idea ? '' : idea)} />
          ))}
        </Row>
      </View>

      <EventDateField
        startsAt={startsAt}
        endsAt={endsAt}
        allowPast={!!initial}
        onChange={(v) => {
          setStartsAt(v.startsAt);
          setEndsAt(v.endsAt);
        }}
      />
      <PlaceField label={t('eventForm.where')} value={place} onChange={pickPlace} placeholder={t('eventForm.wherePlaceholder')} />

      <View style={{ gap: Spacing.two }}>
        <FieldLabel>{t('eventForm.who')}</FieldLabel>
        <Segmented
          value={visibility}
          onChange={setVisibility}
          options={[
            { value: 'private', label: t('eventForm.private') },
            { value: 'public', label: t('eventForm.public') },
          ]}
        />
        <ThemedText type="small" themeColor="textSecondary">
          {t(isPublic ? 'eventForm.publicHelp' : 'eventForm.privateHelp')}
        </ThemedText>
      </View>

      {isPublic ? (
        <>
          <TextField
            label={t('eventForm.area')}
            placeholder={t('eventForm.areaPlaceholder')}
            value={area}
            onChangeText={setArea}
            maxLength={80}
          />
          <View style={{ gap: Spacing.two }}>
            <FieldLabel>{t('eventForm.capacity')}</FieldLabel>
            <Row style={{ flexWrap: 'wrap' }}>
              {CAPACITIES.map((c) => (
                <Chip key={c ?? 'none'} label={c ? String(c) : t('eventForm.noLimit')} selected={capacity === c} onPress={() => setCapacity(c)} />
              ))}
            </Row>
          </View>
        </>
      ) : null}

      <TextField
        label={t('eventForm.details')}
        placeholder={t('eventForm.detailsPlaceholder')}
        value={description}
        onChangeText={setDescription}
        multiline
        maxLength={1000}
      />

      {!isPublic ? (
        <Row style={{ justifyContent: 'space-between' }}>
          <View style={{ flex: 1 }}>
            <ThemedText type="bold">{t('eventForm.guestInvite')}</ThemedText>
            <ThemedText type="small" themeColor="textSecondary">
              {t('eventForm.guestInviteHelp')}
            </ThemedText>
          </View>
          <Switch
            value={guestCanInvite}
            onValueChange={setGuestCanInvite}
            trackColor={{ true: theme.primaryFill, false: theme.backgroundSelected }}
            thumbColor={theme.text}
          />
        </Row>
      ) : null}

      <Row style={{ justifyContent: 'space-between' }}>
        <View style={{ flex: 1 }}>
          <ThemedText type="bold">{t('eventForm.splitBill')}</ThemedText>
          <ThemedText type="small" themeColor="textSecondary">
            {t('eventForm.splitBillHelp')}
          </ThemedText>
        </View>
        <Switch
          value={splitBill}
          onValueChange={setSplitBill}
          trackColor={{ true: theme.primaryFill, false: theme.backgroundSelected }}
          thumbColor={theme.text}
        />
      </Row>

      <Row style={{ justifyContent: 'space-between' }}>
        <View style={{ flex: 1 }}>
          <ThemedText type="bold">{t('eventForm.musicRequests')}</ThemedText>
          <ThemedText type="small" themeColor="textSecondary">
            {t('eventForm.musicRequestsHelp')}
          </ThemedText>
        </View>
        <Switch
          value={musicRequests}
          onValueChange={setMusicRequests}
          trackColor={{ true: theme.primaryFill, false: theme.backgroundSelected }}
          thumbColor={theme.text}
        />
      </Row>

      <Row style={{ justifyContent: 'space-between' }}>
        <View style={{ flex: 1 }}>
          <ThemedText type="bold">{t('eventForm.allowGuests')}</ThemedText>
          <ThemedText type="small" themeColor="textSecondary">
            {t('eventForm.allowGuestsHelp')}
          </ThemedText>
        </View>
        <Switch
          value={allowGuests}
          onValueChange={setAllowGuests}
          trackColor={{ true: theme.primaryFill, false: theme.backgroundSelected }}
          thumbColor={theme.text}
        />
      </Row>

      <TicketPriceField
        paid={paid}
        onPaidChange={setPaid}
        price={price}
        onPriceChange={setPrice}
        currency={currency}
        onCurrencyChange={setCurrency}
      />

      {!initial ? (
        <Section title={t('eventForm.bringStart')}>
          <ThemedText type="small" themeColor="textSecondary">
            {t('eventForm.bringHelp')}
          </ThemedText>
          <Row style={{ flexWrap: 'wrap' }}>
            {BRING_PRESETS.map((c) => {
              const on = categories.includes(c.key);
              return (
                <Chip
                  key={c.key}
                  label={t(c.key)}
                  selected={on}
                  onPress={() => setCategories(on ? categories.filter((x) => x !== c.key) : [...categories, c.key])}
                />
              );
            })}
          </Row>
          {splitBill && categories.length ? (
            <View style={{ gap: Spacing.two }}>
              <FieldLabel>{t('eventForm.splitWhich')}</FieldLabel>
              <Row style={{ flexWrap: 'wrap' }}>
                {BRING_PRESETS.filter((c) => categories.includes(c.key)).map((c) => {
                  const on = splitKeys.includes(c.key);
                  return (
                    <Chip
                      key={c.key}
                      icon="cart-outline"
                      label={t(c.key)}
                      selected={on}
                      onPress={() => setSplitKeys(on ? splitKeys.filter((x) => x !== c.key) : [...splitKeys, c.key])}
                    />
                  );
                })}
              </Row>
            </View>
          ) : null}
        </Section>
      ) : null}

      {isPublic && !place ? <ErrorText message={t('eventForm.needPlace')} /> : null}
      {error ? <ErrorText message={error} /> : null}
      <Button title={submitLabel} loading={busy} disabled={!title.trim() || (isPublic && !place) || priceInvalid} onPress={submit} />
    </View>
  );
}
