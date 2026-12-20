import '@/lib/local-storage';

import { createContext, useCallback, useContext, useEffect, useMemo, useState, type PropsWithChildren } from 'react';
import { Appearance, Platform } from 'react-native';

import { DEFAULT_DESIGN, Designs, setActiveDesign, type DesignId } from '@/constants/theme';

// Per-device settings: light/dark, design and push. Kept in local storage like the language.

export type AppearanceSetting = 'system' | 'light' | 'dark';

type Prefs = {
  appearance: AppearanceSetting;
  design: DesignId;
  /** Push notifications on this phone. The in-app activity panel always works. */
  push: boolean;
};

const KEYS = { appearance: 'pypa.appearance', design: 'pypa.design', push: 'pypa.push' } as const;

function read(key: string) {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function write(key: string, value: string | null) {
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, value);
  } catch {
    // storage is best-effort; the choice still applies for this session
  }
}

function readPrefs(): Prefs {
  const appearance = read(KEYS.appearance);
  const design = read(KEYS.design);
  return {
    appearance: appearance === 'light' || appearance === 'dark' ? appearance : 'system',
    design: design && design in Designs ? (design as DesignId) : DEFAULT_DESIGN,
    push: read(KEYS.push) !== 'off',
  };
}

/** Read outside React (push registration) so a phone with push off never re-registers. */
export const pushEnabled = () => read(KEYS.push) !== 'off';

type PrefsContext = Prefs & {
  setAppearance: (a: AppearanceSetting) => void;
  setDesign: (d: DesignId) => void;
  setPush: (on: boolean) => void;
};

const Context = createContext<PrefsContext | null>(null);

export function PreferencesProvider({ children }: PropsWithChildren) {
  const [prefs, setPrefs] = useState<Prefs>(() => {
    const p = readPrefs();
    setActiveDesign(p.design);
    return p;
  });

  // Native pickers, alerts and the status bar follow the app's choice, not just our own views.
  useEffect(() => {
    if (Platform.OS !== 'web') Appearance.setColorScheme(prefs.appearance === 'system' ? 'unspecified' : prefs.appearance);
  }, [prefs.appearance]);

  const setAppearance = useCallback((appearance: AppearanceSetting) => {
    write(KEYS.appearance, appearance === 'system' ? null : appearance);
    setPrefs((p) => ({ ...p, appearance }));
  }, []);

  const setDesign = useCallback((design: DesignId) => {
    write(KEYS.design, design === DEFAULT_DESIGN ? null : design);
    setActiveDesign(design);
    setPrefs((p) => ({ ...p, design }));
  }, []);

  const setPush = useCallback((push: boolean) => {
    write(KEYS.push, push ? null : 'off');
    setPrefs((p) => ({ ...p, push }));
  }, []);

  const value = useMemo(
    () => ({ ...prefs, setAppearance, setDesign, setPush }),
    [prefs, setAppearance, setDesign, setPush],
  );
  return <Context.Provider value={value}>{children}</Context.Provider>;
}

export function usePreferences() {
  const ctx = useContext(Context);
  if (!ctx) throw new Error('usePreferences must be used inside <PreferencesProvider>');
  return ctx;
}
