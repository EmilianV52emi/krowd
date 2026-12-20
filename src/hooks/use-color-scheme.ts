import { useColorScheme as useSystemScheme } from 'react-native';

import { usePreferences } from '@/lib/preferences';

/** Light or dark, as picked in Settings; "phone" follows the system and is night unless the phone is explicitly light. */
export function useColorScheme(): 'light' | 'dark' {
  const { appearance } = usePreferences();
  const system = useSystemScheme();
  if (appearance !== 'system') return appearance;
  return system === 'light' ? 'light' : 'dark';
}
