// Holds an invite code opened via deep link while signed out, so we can
// resume it once sign-in/onboarding finishes. In-memory is enough: the
// link is re-opened from the source if the app is killed.
let pending: string | null = null;

export const pendingInvite = {
  set(code: string) {
    pending = code;
  },
  take() {
    const c = pending;
    pending = null;
    return c;
  },
};
