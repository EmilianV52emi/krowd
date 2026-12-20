import { Redirect } from 'expo-router';

// Placeholder for the "+" tab; its button opens /create, so this only renders on a direct link.
export default function NewTab() {
  return <Redirect href="/create" />;
}
