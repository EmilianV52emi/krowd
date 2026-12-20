// Set after "forgot password" signs you in with an email code, so the app asks for a
// new password once you're in. In-memory: if the app is closed, Settings still has it.
let pending = false;

export const pendingNewPassword = {
  set() {
    pending = true;
  },
  take() {
    const p = pending;
    pending = false;
    return p;
  },
};
