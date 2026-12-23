import { Redirect } from 'expo-router';

// pypa://auth-callback — where Google / Apple send the phone app back. The auth browser hands the
// URL to startOAuth (src/lib/oauth.ts), which stores the session; if the system opens the app
// on this link instead, just go home and let the guards pick Home / onboarding / sign-in.
export default function AuthCallback() {
  return <Redirect href="/" />;
}
