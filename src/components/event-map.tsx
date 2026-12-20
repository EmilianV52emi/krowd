import Constants from 'expo-constants';
import { Platform, StyleSheet, View } from 'react-native';
import MapView, { Circle, Marker } from 'react-native-maps';

import { DAY_MAP_STYLE, NIGHT_MAP_STYLE } from '@/components/map-style';
import { useColorScheme } from '@/hooks/use-color-scheme';
import { useTheme } from '@/hooks/use-theme';

/**
 * Static, non-interactive map preview. `approximate` draws a ~1 km circle instead
 * of a pin (public parties before joining, venue-less outings).
 */
export function LocationPreview({ lat, lng, title, approximate }: { lat: number; lng: number; title?: string; approximate?: boolean }) {
  const theme = useTheme();
  const dark = useColorScheme() !== 'light';
  const delta = approximate ? 0.03 : 0.01;
  // Built without GOOGLE_MAPS_ANDROID_KEY: skip the preview (the Navigate button still works).
  if (Platform.OS === 'android' && !Constants.expoConfig?.extra?.hasAndroidMapsKey) return null;
  return (
    <View style={styles.wrap} pointerEvents="none">
      <MapView
        style={StyleSheet.absoluteFill}
        liteMode
        scrollEnabled={false}
        zoomEnabled={false}
        rotateEnabled={false}
        pitchEnabled={false}
        toolbarEnabled={false}
        userInterfaceStyle={dark ? 'dark' : 'light'}
        customMapStyle={dark ? NIGHT_MAP_STYLE : DAY_MAP_STYLE}
        initialRegion={{ latitude: lat, longitude: lng, latitudeDelta: delta, longitudeDelta: delta }}>
        {approximate ? (
          <Circle
            center={{ latitude: lat, longitude: lng }}
            radius={700}
            strokeColor={theme.primary}
            fillColor={theme.primary + '22'}
          />
        ) : (
          <Marker coordinate={{ latitude: lat, longitude: lng }} title={title} pinColor={theme.primaryFill} />
        )}
      </MapView>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { height: 140 },
});
