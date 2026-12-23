import * as Device from 'expo-device';
import * as Location from 'expo-location';
import * as Notifications from 'expo-notifications';

import type { PermState } from '@/lib/permission-store';

// Phone: the OS remembers answers. An answered "no" (denied) is final here; Settings is the way back.

const toState = (status: string): PermState =>
  status === 'granted' ? 'granted' : status === 'denied' ? 'denied' : 'prompt';

export async function notificationPermission(): Promise<PermState> {
  if (!Device.isDevice) return 'unsupported';
  return toState((await Notifications.getPermissionsAsync()).status);
}

export async function requestNotificationPermission(): Promise<PermState> {
  if (!Device.isDevice) return 'unsupported';
  return toState((await Notifications.requestPermissionsAsync()).status);
}

export async function locationPermission(): Promise<PermState> {
  return toState((await Location.getForegroundPermissionsAsync()).status);
}

export async function requestLocationPermission(): Promise<PermState> {
  return toState((await Location.requestForegroundPermissionsAsync()).status);
}
