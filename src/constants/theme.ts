import { StyleSheet } from 'react-native';

import { ChristmasDesigns } from '@/theme/christmas';
import { getDefaultTheme } from '@/theme/default-theme';
import { christmasActive, isChristmasDesign } from '@/theme/seasonal';

// Designs the user can pick in Settings. The default, "Late Set": calm nightlife,
// retro-contemporary. Flat colours, thin lines, one accent (the streetlight amber)
// for the main action. No glow, no gradients.

export type Palette = {
  text: string;
  background: string;
  backgroundElement: string;
  backgroundSelected: string;
  textSecondary: string;
  border: string;
  perforation: string;
  primary: string;
  primaryFill: string;
  onPrimary: string;
  accent: string;
  accentSoft: string;
  success: string;
  successSoft: string;
  warning: string;
  warningSoft: string;
  danger: string;
  mutedSoft: string;
};

/**
 * The font families a design uses. Each weight is its own family because Android
 * ignores fontWeight for custom fonts. Every family must also be loaded in the root layout.
 */
export type FontSet = {
  display: string;
  displayItalic: string;
  /** Section headings, when they want a different weight than the big display face. */
  heading?: string;
  sans: string;
  sansMedium: string;
  sansSemiBold: string;
  sansBold: string;
  mono: string;
  monoMedium: string;
};

/** How things are built, beyond colour and type: corners, outlines, margins. */
export type Shape = {
  radius: { sm: number; md: number; lg: number; xl: number; pill: number };
  /** Outline width for cards, inputs, images. */
  stroke: number;
  /** Primary (filled) buttons get an ink outline too. */
  buttonOutline: boolean;
  /** Left/right page margin on a phone. */
  gutter: number;
  /** Letter-spacing for display/title/heading text. */
  displayTracking: number;
  /** Text links are always underlined (not only on hover). */
  underlineLinks: boolean;
  /** The small line above screen titles sits in a solid pill (Minimalist). */
  kickerCapsule?: boolean;
  /** Bottom tab labels are small uppercase (Minimalist). */
  tabCapsules?: boolean;
  /** "Add" tiles are solid (black with a white +) instead of dashed outlines (Minimalist). */
  solidAddTiles?: boolean;
  /** How a list of music genres reads: POP | METAL (pipes), #pop #metal (hashtags), POP • METAL (dots). */
  genres: 'pipes' | 'hashtags' | 'dots';
};

export type Design = {
  name: string;
  /** One line under the name in Settings, per language. */
  tagline: { ro: string; en: string };
  colors: { light: Palette; dark: Palette };
  fonts: FontSet;
  shape: Shape;
};

const lateSet: Design = {
  name: 'Late Set',
  tagline: { ro: 'Noapte calmă, retro contemporan', en: 'Calm nightlife, retro-contemporary' },
  colors: {
    light: {
      text: '#16182A',
      background: '#F4EEE3',
      backgroundElement: '#FBF7F0',
      backgroundSelected: '#E9E2D4',
      textSecondary: '#5F5B66',
      border: '#D9CFBD',
      perforation: '#CFC3AD',
      primary: '#A65F12', // amber as text/lines on paper
      primaryFill: '#E3982C', // amber as a filled button
      onPrimary: '#16182A',
      accent: '#B5584B', // rose
      accentSoft: '#F1DDD7',
      success: '#2F6544', // sage
      successSoft: '#DDEBDF',
      warning: '#8A5A12',
      warningSoft: '#F3E3C4',
      danger: '#B23A26',
      mutedSoft: '#E9E2D4',
    },
    dark: {
      text: '#F1E9DA',
      background: '#0E1120',
      backgroundElement: '#171B2E',
      backgroundSelected: '#20253B',
      textSecondary: '#9EA3B8',
      border: '#2C3149',
      perforation: '#3A405C',
      primary: '#E9A23B',
      primaryFill: '#E9A23B',
      onPrimary: '#0E1120',
      accent: '#D98F84',
      accentSoft: '#3A2627',
      success: '#8FBF9F',
      successSoft: '#1F3328',
      warning: '#E9A23B',
      warningSoft: '#3A2E1A',
      danger: '#E0705A',
      mutedSoft: '#20253B',
    },
  },
  fonts: {
    display: 'InstrumentSerif_400Regular',
    displayItalic: 'InstrumentSerif_400Regular_Italic',
    sans: 'HankenGrotesk_400Regular',
    sansMedium: 'HankenGrotesk_500Medium',
    sansSemiBold: 'HankenGrotesk_600SemiBold',
    sansBold: 'HankenGrotesk_700Bold',
    mono: 'DMMono_400Regular',
    monoMedium: 'DMMono_500Medium',
  },
  shape: {
    radius: { sm: 6, md: 14, lg: 16, xl: 20, pill: 999 },
    stroke: StyleSheet.hairlineWidth,
    buttonOutline: false,
    gutter: 20,
    displayTracking: 0,
    underlineLinks: false,
    genres: 'pipes',
  },
};

// "Retro": earth & pop, brutalist. Flat matte colours, ink outlines on everything,
// square corners, a bold geometric sans for titles and a typewriter mono for the rest.
const INK = '#1E1E1E';
const retro: Design = {
  name: 'Retro',
  tagline: { ro: 'Pop vintage, contururi negre, colțuri drepte', en: 'Vintage pop, ink outlines, square corners' },
  colors: {
    light: {
      text: INK,
      background: '#FDF0D5',
      backgroundElement: '#FFF8EA',
      backgroundSelected: '#F4DFBC',
      textSecondary: '#5C554C', // ink at ~70%
      border: INK,
      perforation: INK,
      primary: '#C9461B', // pop orange, deep enough to read as text on cream
      primaryFill: '#F15A24',
      onPrimary: INK,
      accent: '#B23C14',
      accentSoft: '#FBE135', // banner yellow
      success: '#3D6B2E',
      successSoft: '#E4ECC4',
      warning: '#7A5A00',
      warningSoft: '#FBE135',
      danger: '#C42D16',
      mutedSoft: '#EADBC8',
    },
    dark: {
      text: '#FDF0D5',
      background: INK,
      backgroundElement: '#28251F',
      backgroundSelected: '#36322A',
      textSecondary: '#C8B9A0',
      border: '#FDF0D5',
      perforation: '#FDF0D5',
      primary: '#F47A4E',
      primaryFill: '#F15A24',
      onPrimary: INK,
      accent: '#FBE135',
      accentSoft: '#3B3512',
      success: '#A6CF8E',
      successSoft: '#26311F',
      warning: '#FBE135',
      warningSoft: '#3B3512',
      danger: '#FF7A5C',
      mutedSoft: '#36322A',
    },
  },
  fonts: {
    display: 'SpaceGrotesk_700Bold',
    displayItalic: 'SpaceGrotesk_500Medium',
    sans: 'SpaceMono_400Regular',
    sansMedium: 'SpaceMono_400Regular',
    sansSemiBold: 'SpaceMono_700Bold',
    sansBold: 'SpaceMono_700Bold',
    mono: 'SpaceMono_400Regular',
    monoMedium: 'SpaceMono_700Bold',
  },
  shape: {
    radius: { sm: 0, md: 0, lg: 0, xl: 0, pill: 0 },
    stroke: 1.5,
    buttonOutline: true,
    gutter: 24,
    displayTracking: -0.6,
    underlineLinks: true,
    genres: 'hashtags',
  },
};

/**
 * Every look the user can pick in Settings → Design. To add one: give it an id here
 * with both palettes and its fonts, and load those fonts in the root layout.
 */
// "Minimalist": monochrome. White, soft greys and near-black only — no accent colour.
// Inter throughout: light for big titles, semibold for sections; capsules and soft squircles.
const minimalist: Design = {
  name: 'Minimalist',
  tagline: { ro: 'Alb-negru, aerisit, fără culori', en: 'Black and white, airy, no colour' },
  colors: {
    light: {
      text: '#111111',
      background: '#FFFFFF',
      backgroundElement: '#F7F7F8',
      backgroundSelected: '#EDEEF0',
      textSecondary: '#6E6E73',
      border: '#E5E7EB',
      perforation: '#D1D5DB',
      primary: '#111111',
      primaryFill: '#111111',
      onPrimary: '#FFFFFF',
      accent: '#6E6E73',
      accentSoft: '#F4F5F7',
      success: '#111111',
      successSoft: '#E5E7EB',
      warning: '#3A3A3C',
      warningSoft: '#F4F5F7',
      danger: '#111111',
      mutedSoft: '#F4F5F7',
    },
    dark: {
      text: '#FFFFFF',
      background: '#111111',
      backgroundElement: '#1C1C1E',
      backgroundSelected: '#2C2C2E',
      textSecondary: '#8E8E93',
      border: '#2C2C2E',
      perforation: '#3A3A3C',
      primary: '#FFFFFF',
      primaryFill: '#FFFFFF',
      onPrimary: '#111111',
      accent: '#8E8E93',
      accentSoft: '#1C1C1E',
      success: '#FFFFFF',
      successSoft: '#2C2C2E',
      warning: '#D1D1D6',
      warningSoft: '#2C2C2E',
      danger: '#FFFFFF',
      mutedSoft: '#2C2C2E',
    },
  },
  fonts: {
    display: 'Inter_300Light',
    displayItalic: 'Inter_300Light_Italic',
    heading: 'Inter_600SemiBold',
    sans: 'Inter_400Regular',
    sansMedium: 'Inter_500Medium',
    sansSemiBold: 'Inter_600SemiBold',
    sansBold: 'Inter_700Bold',
    mono: 'Inter_500Medium',
    monoMedium: 'Inter_700Bold',
  },
  shape: {
    radius: { sm: 12, md: 16, lg: 22, xl: 24, pill: 9999 },
    stroke: 1,
    buttonOutline: false,
    gutter: 24,
    displayTracking: -0.8,
    underlineLinks: false,
    kickerCapsule: true,
    tabCapsules: true,
    solidAddTiles: true,
    genres: 'dots',
  },
};

export const Designs = {
  'late-set': lateSet,
  retro,
  minimalist,
  // Seasonal — only offered while christmasActive() (see src/theme/seasonal.ts).
  ...ChristmasDesigns,
} satisfies Record<string, Design>;

export type DesignId = keyof typeof Designs;

/** Whether a design can be picked / used today (the Christmas ones expire after New Year). */
export const designAvailable = (id: string): id is DesignId =>
  id in Designs && (!isChristmasDesign(id) || christmasActive());

/**
 * The design when none was picked by hand: getDefaultTheme() (Christmas 1 Dec – 7 Jan, else
 * Minimalist), or Minimalist if the Christmas designs are switched off (see theme/seasonal.ts).
 */
export function defaultDesign(now: Date = new Date()): DesignId {
  const id = getDefaultTheme(now);
  return designAvailable(id) ? id : 'minimalist';
}

/** The designs to offer in Settings, in order. */
export const availableDesigns = () => (Object.keys(Designs) as DesignId[]).filter(designAvailable);

// The design in use, for sizes that live in style sheets (corners, outlines). Set by the
// preferences provider before it re-renders; the app remounts its screens on a design change,
// and style sheets built with useDesignStyles are rebuilt per design.
let active: DesignId = defaultDesign();
export function setActiveDesign(id: DesignId) {
  active = id;
}
export const activeDesign = () => active;
const shape = () => Designs[active].shape;

export type ThemeColor = keyof Palette;

/** Soft background that pairs with each status colour (badges, tiles). */
export const SoftOf: Partial<Record<ThemeColor, ThemeColor>> = {
  primary: 'warningSoft',
  warning: 'warningSoft',
  accent: 'accentSoft',
  success: 'successSoft',
  textSecondary: 'mutedSoft',
  danger: 'accentSoft',
};

export const Spacing = {
  half: 2,
  one: 4,
  two: 8,
  three: 16,
  four: 24,
  five: 32,
  six: 64,
} as const;

/** Corner radii of the design in use (all 0 in Retro). Read at render / style-build time. */
export const Radius = {
  get sm() {
    return shape().radius.sm;
  },
  get md() {
    return shape().radius.md;
  },
  get lg() {
    return shape().radius.lg;
  },
  get xl() {
    return shape().radius.xl;
  },
  get pill() {
    return shape().radius.pill;
  },
};

/** Outline width of the design in use. */
export const Stroke = {
  get width() {
    return shape().stroke;
  },
};

/** Left/right page margin of the design in use (20 in Late Set, 24 in Retro). */
export const Gutter = {
  get width() {
    return shape().gutter;
  },
};

/** Phone-width column: forms and reading. */
export const MaxContentWidth = 640;
/** Pages that spread out on a computer (feeds, grids, two columns). */
export const WideContentWidth = 1360;
