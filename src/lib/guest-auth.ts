import type { User } from '@supabase/supabase-js';

import { supabase, unwrap } from '@/lib/supabase';

// Guest join (no account) on top of Supabase Anonymous Sign-Ins. The guest keeps one
// auth.uid() from the first tap to the upgrade, so everything they added stays theirs.

/** Signed in anonymously: on a party's list, but without an account. */
export function isGuestUser(user: Pick<User, 'is_anonymous'> | null | undefined) {
  return user?.is_anonymous === true;
}

/**
 * "Join as guest" on /join/[code]: signs in anonymously (unless already a guest), then
 * join_as_guest makes the profile from the name and puts them on the list. Returns the party id.
 */
export async function joinAsGuest(code: string, displayName: string): Promise<string> {
  const name = displayName.trim().replace(/\s+/g, ' ');
  const { data } = await supabase.auth.getSession();
  if (!data.session) {
    const { error } = await supabase.auth.signInAnonymously({ options: { data: { display_name: name } } });
    if (error) throw error;
  } else if (!isGuestUser(data.session.user)) {
    throw new Error('You already have an account');
  }
  return unwrap(await supabase.rpc('join_as_guest', { p_code: code, p_name: name })) as string;
}

/** Email upgrade, step 1: sends a code to the address (the "Change email address" template). */
export async function startEmailUpgrade(email: string): Promise<{ needsCode: boolean }> {
  const { data, error } = await supabase.auth.updateUser({ email: email.trim().toLowerCase() });
  if (error) throw error;
  // With email confirmations off, the address is linked straight away.
  return { needsCode: !!data.user?.new_email };
}

/** Email upgrade, step 2: the code from the email. After this they're no longer a guest. */
export async function verifyEmailUpgrade(email: string, token: string) {
  const { error } = await supabase.auth.verifyOtp({ email: email.trim().toLowerCase(), token: token.trim(), type: 'email_change' });
  if (error) throw error;
  // The old token still says is_anonymous: true until it's refreshed.
  await supabase.auth.refreshSession();
}

/** Email upgrade, step 3 (optional): a password, so they can sign in without a code. */
export async function setUpgradePassword(password: string) {
  const { error } = await supabase.auth.updateUser({ password, data: { has_password: true } });
  if (error) throw error;
}
