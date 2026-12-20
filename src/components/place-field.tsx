import * as Location from 'expo-location';
import { useEffect, useState } from 'react';
import { ActivityIndicator, FlatList, Modal, Pressable, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ThemedText } from '@/components/themed-text';
import { ErrorText, FieldLabel, Icon, IconButton, Row, TextField } from '@/components/ui';
import { Radius, Spacing } from '@/constants/theme';
import { useDesignStyles } from '@/hooks/use-design-styles';
import { useTheme } from '@/hooks/use-theme';
import { useT } from '@/lib/i18n';
import { useCurrentLocation } from '@/lib/location';
import { autocompletePlaces, newSessionToken, placeDetails, PlacesNotConfiguredError, type PlaceSuggestion } from '@/lib/places';
import type { Place } from '@/lib/types';
import { errorMessage } from '@/lib/errors';

type Props = {
  label: string;
  value: Place | null;
  onChange: (p: Place) => void;
  placeholder?: string;
};

export function PlaceField({ label, value, onChange, placeholder = 'Search for a place' }: Props) {
  const styles = useDesignStyles(makeStyles);
  const theme = useTheme();
  const [open, setOpen] = useState(false);

  return (
    <View style={{ gap: Spacing.two }}>
      <FieldLabel>{label}</FieldLabel>
      <Pressable
        onPress={() => setOpen(true)}
        style={[styles.field, { backgroundColor: theme.backgroundElement, borderColor: theme.border }]}>
        <Icon name="location-outline" color="primary" />
        <View style={{ flex: 1 }}>
          <ThemedText numberOfLines={1} themeColor={value ? 'text' : 'textSecondary'}>
            {value?.name || placeholder}
          </ThemedText>
          {value?.address ? (
            <ThemedText type="small" themeColor="textSecondary" numberOfLines={1}>
              {value.address}
            </ThemedText>
          ) : null}
        </View>
      </Pressable>
      <PlacePickerModal
        visible={open}
        onClose={() => setOpen(false)}
        onPick={(p) => {
          onChange(p);
          setOpen(false);
        }}
      />
    </View>
  );
}

type PickerProps = { onClose: () => void; onPick: (p: Place) => void };

function PlacePickerModal({ visible, ...props }: PickerProps & { visible: boolean }) {
  return (
    <Modal visible={visible} animationType="slide" presentationStyle="pageSheet" onRequestClose={props.onClose}>
      {/* Mounting the body only while open gives every search fresh state and a new billing session. */}
      {visible ? <PlacePickerBody {...props} /> : null}
    </Modal>
  );
}

function PlacePickerBody({ onClose, onPick }: PickerProps) {
  const styles = useDesignStyles(makeStyles);
  const t = useT();
  const theme = useTheme();
  const location = useCurrentLocation(true);
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<PlaceSuggestion[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sessionToken] = useState(newSessionToken);
  // The query the current results belong to, so "nothing found" only shows for a finished search.
  const [searched, setSearched] = useState('');
  const searchable = query.trim().length >= 2;

  useEffect(() => {
    if (!searchable) return;
    const timer = setTimeout(async () => {
      setBusy(true);
      setError(null);
      try {
        setResults(await autocompletePlaces(query, sessionToken, location.coords));
        setSearched(query);
      } catch (e) {
        setResults([]);
        setError(e instanceof PlacesNotConfiguredError ? t('place.notConfigured') : errorMessage(e, 'place.searchFailed'));
      } finally {
        setBusy(false);
      }
    }, 300);
    return () => clearTimeout(timer);
  }, [query, searchable, sessionToken, location.coords, t]);

  const pick = async (s: PlaceSuggestion) => {
    setBusy(true);
    try {
      onPick(await placeDetails(s.placeId, sessionToken));
    } catch (e) {
      setError(e instanceof PlacesNotConfiguredError ? t('place.notConfigured') : errorMessage(e, 'place.loadFailed'));
    } finally {
      setBusy(false);
    }
  };

  const pickMyLocation = async () => {
    // First tap may still need the permission prompt; carry on with the answer instead of needing a second tap.
    const coords = location.coords ?? (await location.request());
    if (!coords) return;
    const { lat, lng } = coords;
    let address = '';
    let city: string | null = null;
    try {
      const [g] = await Location.reverseGeocodeAsync({ latitude: lat, longitude: lng });
      address = [g?.street && `${g.street} ${g.streetNumber ?? ''}`.trim(), g?.city].filter(Boolean).join(', ');
      city = g?.city ?? null;
    } catch {
      // reverse geocoding is best-effort
    }
    onPick({ placeId: null, name: address || t('place.myLocationName'), address, lat, lng, city });
  };

  return (
      <SafeAreaView style={{ flex: 1, backgroundColor: theme.background }} edges={['top', 'bottom']}>
        <View style={{ padding: Spacing.three, gap: Spacing.three, flex: 1 }}>
          <Row style={{ justifyContent: 'space-between' }}>
            <ThemedText type="heading">{t('place.choose')}</ThemedText>
            <IconButton name="close" label={t('common.close')} onPress={onClose} />
          </Row>
          <TextField autoFocus placeholder={t('place.search')} value={query} onChangeText={setQuery} />
          <Pressable onPress={pickMyLocation} style={styles.row}>
            <Icon name="navigate-outline" color="primary" />
            <ThemedText themeColor="primary">
              {location.status === 'denied'
                ? t('place.denied')
                : location.status === 'loading'
                  ? t('place.locating')
                  : t('place.myLocation')}
            </ThemedText>
          </Pressable>
          {error ? <ErrorText message={error} /> : null}
          {busy ? <ActivityIndicator color={theme.primary} /> : null}
          {!busy && !error && searchable && searched === query && !results.length ? (
            <ThemedText type="small" themeColor="textSecondary">
              {t('place.noResults', { q: query.trim() })}
            </ThemedText>
          ) : null}
          <FlatList
            data={searchable ? results : []}
            keyExtractor={(s) => s.placeId}
            keyboardShouldPersistTaps="handled"
            renderItem={({ item }) => (
              <Pressable onPress={() => pick(item)} style={[styles.row, { borderBottomColor: theme.border }]}>
                <Icon name="location-outline" color="textSecondary" />
                <View style={{ flex: 1 }}>
                  <ThemedText numberOfLines={1}>{item.main}</ThemedText>
                  <ThemedText type="small" themeColor="textSecondary" numberOfLines={1}>
                    {item.secondary}
                  </ThemedText>
                </View>
              </Pressable>
            )}
          />
        </View>
      </SafeAreaView>
  );
}

const makeStyles = () =>
  StyleSheet.create({
    field: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: Spacing.two,
      borderWidth: 1,
      borderRadius: Radius.md,
      paddingHorizontal: 18,
      minHeight: 54,
      paddingVertical: 8,
    },
    row: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: Spacing.two,
      paddingVertical: 12,
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: 'transparent',
    },
  });
