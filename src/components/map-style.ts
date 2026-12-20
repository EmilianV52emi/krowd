import type { MapStyleElement } from 'react-native-maps';

/**
 * Google Maps (Android) style matching "Late Set" at night: midnight land,
 * quiet roads, no business clutter. iOS uses Apple Maps' own dark mode.
 */
export const NIGHT_MAP_STYLE: MapStyleElement[] = [
  { elementType: 'geometry', stylers: [{ color: '#131729' }] },
  { elementType: 'labels.text.fill', stylers: [{ color: '#9EA3B8' }] },
  { elementType: 'labels.text.stroke', stylers: [{ color: '#0E1120' }] },
  { featureType: 'poi', stylers: [{ visibility: 'off' }] },
  { featureType: 'poi.park', elementType: 'geometry', stylers: [{ visibility: 'on' }, { color: '#15202A' }] },
  { featureType: 'road', elementType: 'geometry', stylers: [{ color: '#1C2135' }] },
  { featureType: 'road', elementType: 'labels.icon', stylers: [{ visibility: 'off' }] },
  { featureType: 'road.highway', elementType: 'geometry', stylers: [{ color: '#232944' }] },
  { featureType: 'transit', stylers: [{ visibility: 'off' }] },
  { featureType: 'water', elementType: 'geometry', stylers: [{ color: '#0A0D19' }] },
];

export const DAY_MAP_STYLE: MapStyleElement[] = [
  { elementType: 'geometry', stylers: [{ color: '#ECE4D6' }] },
  { elementType: 'labels.text.fill', stylers: [{ color: '#5F5B66' }] },
  { featureType: 'poi', stylers: [{ visibility: 'off' }] },
  { featureType: 'poi.park', elementType: 'geometry', stylers: [{ visibility: 'on' }, { color: '#DCE3D2' }] },
  { featureType: 'road', elementType: 'geometry', stylers: [{ color: '#FBF7F0' }] },
  { featureType: 'road', elementType: 'labels.icon', stylers: [{ visibility: 'off' }] },
  { featureType: 'transit', stylers: [{ visibility: 'off' }] },
  { featureType: 'water', elementType: 'geometry', stylers: [{ color: '#C9D3DA' }] },
];
