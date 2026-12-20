import { createClient, type Session } from '@supabase/supabase-js';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import * as Device from 'expo-device';
import { Platform } from 'react-native';

import { supabase, unwrap } from '@/lib/supabase';

// Settings → Account: password and the devices you're signed in on.

export const MIN_PASSWORD = 8;

export type DeviceSession = {
  id: string;
  /** Our own name for the device, e.g. "Pixel 8 · Android 15"; null for sessions the app never named. */
  label: string | null;
  platform: 'ios' | 'android' | 'web' | null;
  user_agent: string | null;
  created_at: string;
  last_active: string;
  is_current: boolean;
};

/** The auth session id carried in the access token, which matches auth.sessions.id on the server. */
export function sessionIdOf(session: Session | null): string | null {
  const payload = session?.access_token.split('.')[1];
  if (!payload) return null;
  try {
    const b64 = payload.replace(/-/g, '+').replace(/_/g, '/');
    return JSON.parse(atob(b64.padEnd(b64.length + ((4 - (b64.length % 4)) % 4), '='))).session_id ?? null;
  } catch {
    return null;
  }
}

function browserName(ua: string) {
  if (/Edg\//.test(ua)) return 'Edge';
  if (/OPR\//.test(ua)) return 'Opera';
  if (/Firefox\//.test(ua)) return 'Firefox';
  if (/Chrome\//.test(ua)) return 'Chrome';
  if (/Safari\//.test(ua)) return 'Safari';
  return 'Browser';
}

/** "Pixel 8 · Android 15", "iPhone 15 · iOS 18.1", "Chrome · Windows". */
export function deviceLabel() {
  if (Platform.OS === 'web') {
    const ua = typeof navigator === 'undefined' ? '' : navigator.userAgent;
    return [browserName(ua), Device.osName].filter(Boolean).join(' · ');
  }
  const model = Device.modelName ?? Device.deviceName ?? Device.brand;
  const os = [Device.osName, Device.osVersion].filter(Boolean).join(' ');
  return [model, os].filter(Boolean).join(' · ') || Platform.OS;
}

const DEVICE_ID_KEY = 'krowd.device-id';

/**
 * A random id for this browser / PWA / phone, kept in local storage for good — sign-out
 * doesn't clear it — so signing in again is recognised as the same device, not a new one.
 */
export function deviceId(): string | null {
  try {
    let id = localStorage.getItem(DEVICE_ID_KEY);
    if (!id) {
      id = globalThis.crypto?.randomUUID?.() ?? `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;
      localStorage.setItem(DEVICE_ID_KEY, id);
    }
    return id;
  } catch {
    return null; // storage blocked: the server falls back to one row per session
  }
}

/** Names the current session so it's recognisable in other devices' lists. Best-effort. */
export async function touchDevice() {
  const platform = Platform.OS === 'ios' || Platform.OS === 'android' ? Platform.OS : 'web';
  await supabase.rpc('touch_device', { p_label: deviceLabel(), p_platform: platform, p_device_id: deviceId() });
}

export function useSessions() {
  return useQuery({
    queryKey: ['sessions'],
    queryFn: async () => unwrap(await supabase.rpc('my_sessions')) as DeviceSession[],
  });
}

export function useRevokeSession() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => unwrap(await supabase.rpc('revoke_session', { p_session: id })),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['sessions'] }),
  });
}

export function useSignOutOthers() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async () => {
      const { error } = await supabase.auth.signOut({ scope: 'others' });
      if (error) throw error;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['sessions'] }),
  });
}

/**
 * A second, throwaway auth client for proving it's really you before deleting the account.
 * Signing in on it leaves the app's own session untouched, and the server only accepts a
 * delete from a session that signed in minutes ago.
 */
export function createVerifier() {
  return createClient(process.env.EXPO_PUBLIC_SUPABASE_URL!, process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY!, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false, storageKey: 'pypa-verify' },
  });
}
export type Verifier = ReturnType<typeof createVerifier>;

/** Deletes the account with all its parties, posts and photos, then signs out on this device. */
export async function deleteAccount(verifiedAccessToken: string) {
  const { error } = await supabase.functions.invoke('delete-account', {
    method: 'POST',
    headers: { Authorization: `Bearer ${verifiedAccessToken}` },
  });
  if (error) throw error;
  await supabase.auth.signOut({ scope: 'local' });
}

/**
 * Sets or changes the password. Passwords are optional — the email code always works.
 * If the project asks for a recent sign-in, the first call sends a code by email and
 * returns 'needs-code'; call again with that code as the nonce.
 */
export async function savePassword(password: string, nonce?: string): Promise<'saved' | 'needs-code'> {
  const { error } = await supabase.auth.updateUser({ password, nonce, data: { has_password: true } });
  if (!error) return 'saved';
  if (error.code === 'reauthentication_needed' || error.code === 'reauth_nonce_missing') {
    const { error: sendError } = await supabase.auth.reauthenticate();
    if (sendError) throw sendError;
    return 'needs-code';
  }
  throw error;
}
