// Holds an invite code opened via deep link while signed out, so we can resume it once
// sign-in/onboarding finishes. Kept in storage too: on the web, "Continue with Google"
// leaves the page and comes back to a fresh app.
const KEY = 'krowd.pendingInvite';
let pending: string | null = null;

function storage(): Storage | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage;
  } catch {
    return null;
  }
}

export const pendingInvite = {
  set(code: string) {
    pending = code;
    try {
      storage()?.setItem(KEY, code);
    } catch {}
  },
  take() {
    let c = pending;
    pending = null;
    try {
      c ??= storage()?.getItem(KEY) ?? null;
      storage()?.removeItem(KEY);
    } catch {}
    return c;
  },
};
