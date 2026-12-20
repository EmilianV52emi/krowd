import { Linking } from 'react-native';

type Destination = {
  lat?: number | null;
  lng?: number | null;
  placeId?: string | null;
  address?: string | null;
};

/**
 * Google Maps universal "directions" URL. Opens the Google Maps app when
 * installed, otherwise the browser. No API key required.
 * https://developers.google.com/maps/documentation/urls/get-started
 */
export function directionsUrl({ lat, lng, placeId, address }: Destination) {
  const params = new URLSearchParams({ api: '1' });
  if (lat != null && lng != null) params.set('destination', `${lat},${lng}`);
  else if (address) params.set('destination', address);
  if (placeId) params.set('destination_place_id', placeId);
  return `https://www.google.com/maps/dir/?${params.toString()}`;
}

export function openDirections(dest: Destination) {
  return Linking.openURL(directionsUrl(dest));
}
