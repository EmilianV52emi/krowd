import { saveCoords, type PermState } from '@/lib/permission-store';

// Browser / PWA: read the real state first (Notification.permission, the Permissions API),
// and only call the prompting APIs after the user tapped "Allow" or asked for their location.

export async function notificationPermission(): Promise<PermState> {
  // iPhone Safari only has notifications in an installed PWA (Add to Home Screen).
  if (typeof window === 'undefined' || !('Notification' in window)) return 'unsupported';
  const p = Notification.permission;
  return p === 'granted' ? 'granted' : p === 'denied' ? 'denied' : 'prompt';
}

export async function requestNotificationPermission(): Promise<PermState> {
  if (typeof window === 'undefined' || !('Notification' in window)) return 'unsupported';
  try {
    // Older Safari only has the callback form.
    const p = await new Promise<NotificationPermission>((resolve) => {
      const r = Notification.requestPermission(resolve);
      if (r && typeof r.then === 'function') r.then(resolve);
    });
    return p === 'granted' ? 'granted' : p === 'denied' ? 'denied' : 'prompt';
  } catch {
    return 'prompt';
  }
}

export async function locationPermission(): Promise<PermState> {
  if (typeof navigator === 'undefined' || !navigator.geolocation) return 'unsupported';
  try {
    const { state } = await navigator.permissions.query({ name: 'geolocation' as PermissionName });
    return state === 'granted' ? 'granted' : state === 'denied' ? 'denied' : 'prompt';
  } catch {
    // No Permissions API (older Safari): we can't know without asking.
    return 'prompt';
  }
}

export function requestLocationPermission(): Promise<PermState> {
  if (typeof navigator === 'undefined' || !navigator.geolocation) return Promise.resolve('unsupported');
  return new Promise((resolve) => {
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        saveCoords({ lat: pos.coords.latitude, lng: pos.coords.longitude });
        resolve('granted');
      },
      // Timeout / no fix says nothing about the permission itself: read it back.
      (err) => (err.code === err.PERMISSION_DENIED ? resolve('denied') : locationPermission().then(resolve)),
      { maximumAge: 5 * 60_000, timeout: 15_000 },
    );
  });
}
