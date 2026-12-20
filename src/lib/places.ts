import { FunctionsHttpError } from '@supabase/supabase-js';

import { supabase } from '@/lib/supabase';
import type { Place } from '@/lib/types';

export type PlaceSuggestion = { placeId: string; main: string; secondary: string };

/** The search can't run because the Google key isn't set on the server. */
export class PlacesNotConfiguredError extends Error {}

/** Turns the function's error body into something the picker can explain. */
async function explain(error: unknown): Promise<Error> {
  if (error instanceof FunctionsHttpError) {
    const body = await error.context.json().catch(() => null);
    if (body?.error === 'places_not_configured') return new PlacesNotConfiguredError();
    if (body?.detail) return new Error(body.detail);
  }
  return error instanceof Error ? error : new Error(String(error));
}

// Groups autocomplete keystrokes + the final details call into one billed session.
export function newSessionToken() {
  return Math.random().toString(36).slice(2) + Date.now().toString(36);
}

export async function autocompletePlaces(
  input: string,
  sessionToken: string,
  near?: { lat: number; lng: number } | null,
): Promise<PlaceSuggestion[]> {
  const { data, error } = await supabase.functions.invoke('places', {
    body: { action: 'autocomplete', input, sessionToken, lat: near?.lat, lng: near?.lng },
  });
  if (error) throw await explain(error);
  return data.suggestions ?? [];
}

export async function placeDetails(placeId: string, sessionToken: string): Promise<Place> {
  const { data, error } = await supabase.functions.invoke('places', {
    body: { action: 'details', placeId, sessionToken },
  });
  if (error) throw await explain(error);
  return data as Place;
}
