import { Linking } from 'react-native';

import { Button, Row } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { directionsUrl } from '@/lib/maps';

// react-native-maps has no web implementation. Instead of a map preview, the web shows
// one-tap links to both map apps (on an iPhone, Apple Maps opens the Maps app).
// Approximate places (public parties before joining) show nothing: no exact point to share.
export function LocationPreview({ lat, lng, title, approximate }: { lat: number; lng: number; title?: string; approximate?: boolean }) {
  if (approximate) return null;
  const apple = `https://maps.apple.com/?ll=${lat},${lng}&q=${encodeURIComponent(title || `${lat},${lng}`)}`;
  return (
    <Row style={{ padding: Spacing.two, gap: Spacing.two }}>
      <Button small variant="ghost" title="Google Maps" onPress={() => Linking.openURL(directionsUrl({ lat, lng }))} />
      <Button small variant="ghost" title="Apple Maps" onPress={() => Linking.openURL(apple)} />
    </Row>
  );
}
