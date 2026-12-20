import type { ConfigContext, ExpoConfig } from 'expo/config';

// Extends app.json with values that must not be committed.
// The Android Google Maps SDK key is required for map tiles on Android;
// iOS uses Apple Maps and needs no key.
export default ({ config }: ConfigContext): ExpoConfig => ({
  ...(config as ExpoConfig),
  plugins: [
    ...(config.plugins ?? []),
    ['react-native-maps', { androidGoogleMapsApiKey: process.env.GOOGLE_MAPS_ANDROID_KEY }],
  ],
  extra: {
    ...config.extra,
    // Without a key the Android Maps SDK crashes on the first MapView; the app hides the preview instead.
    hasAndroidMapsKey: !!process.env.GOOGLE_MAPS_ANDROID_KEY,
    eas: { projectId: process.env.EAS_PROJECT_ID ?? config.extra?.eas?.projectId },
  },
});
