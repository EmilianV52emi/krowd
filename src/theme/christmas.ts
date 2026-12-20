import { StyleSheet } from 'react-native';

import type { Design, FontSet, Shape } from '@/constants/theme';

// The two Christmas designs: cozy & hand-drawn, warm, no neon. Each has a light and a dark
// palette like every design. Everything holiday-coloured lives here (see seasonal.ts).

// Instrument Serif + Hanken Grotesk: already loaded for Late Set, so no extra fonts.
const fonts: FontSet = {
  display: 'InstrumentSerif_400Regular',
  displayItalic: 'InstrumentSerif_400Regular_Italic',
  sans: 'HankenGrotesk_400Regular',
  sansMedium: 'HankenGrotesk_500Medium',
  sansSemiBold: 'HankenGrotesk_600SemiBold',
  sansBold: 'HankenGrotesk_700Bold',
  mono: 'DMMono_400Regular',
  monoMedium: 'DMMono_500Medium',
};

// Softer, rounder corners than Late Set — like cut paper and wrapped gifts.
const shape: Shape = {
  radius: { sm: 8, md: 16, lg: 20, xl: 24, pill: 999 },
  stroke: StyleSheet.hairlineWidth,
  buttonOutline: false,
  gutter: 20,
  displayTracking: 0,
  underlineLinks: false,
  genres: 'dots',
};

// Contrast: text, secondary text and the accent as text are ≥ 4.5:1 on the background and
// on the surfaces; button text (onPrimary) is ≥ 4.5:1 on primaryFill.
const cozy: Design = {
  name: 'Christmas Cozy',
  tagline: { ro: 'Crem cald și scorțișoară, ca o seară acasă', en: 'Warm cream and cinnamon, like a night in' },
  colors: {
    light: {
      text: '#2B1E16',
      background: '#F4ECE1',
      backgroundElement: '#FAF5EE',
      backgroundSelected: '#EADFD0',
      textSecondary: '#6E5544',
      border: '#D4C3AE',
      perforation: '#C9B59C',
      primary: '#8C4A27', // caramel / cinnamon
      primaryFill: '#8C4A27',
      onPrimary: '#FAF5EE',
      accent: '#9A3B2E', // mulled-wine red
      accentSoft: '#F1DCD4',
      success: '#3E6B48',
      successSoft: '#DDE8DA',
      warning: '#7E5410',
      warningSoft: '#F1E2C6',
      danger: '#A8321F',
      mutedSoft: '#EADFD0',
    },
    dark: {
      text: '#F6EFE6',
      background: '#1A120E', // espresso
      backgroundElement: '#241914',
      backgroundSelected: '#2F211B',
      textSecondary: '#C7B4A3',
      border: '#463229',
      perforation: '#574034',
      primary: '#D49A6A',
      primaryFill: '#D49A6A',
      onPrimary: '#1A120E',
      accent: '#E0907E',
      accentSoft: '#3A2420',
      success: '#9DC3A0',
      successSoft: '#1F2E22',
      warning: '#E2B26B',
      warningSoft: '#3A2A18',
      danger: '#E57A63',
      mutedSoft: '#2F211B',
    },
  },
  fonts,
  shape,
};

const pine: Design = {
  name: 'Christmas Pine & Berry',
  tagline: { ro: 'Verde de brad și roșu de merișor', en: 'Pine green and cranberry red' },
  colors: {
    light: {
      text: '#15261C',
      background: '#EBF1EC',
      backgroundElement: '#F7FAF7',
      backgroundSelected: '#DCE7DE',
      textSecondary: '#466152',
      border: '#B8CBBF',
      perforation: '#A9BFB1',
      primary: '#B8332A', // cranberry
      primaryFill: '#B8332A',
      onPrimary: '#F7FAF7',
      accent: '#1F6B45', // pine
      accentSoft: '#D5E8DC',
      success: '#2A6B45',
      successSoft: '#D8EADF',
      warning: '#7D5A10',
      warningSoft: '#F0E6C8',
      danger: '#A82A22',
      mutedSoft: '#DCE7DE',
    },
    dark: {
      text: '#F2F6F3',
      background: '#0E1B15',
      backgroundElement: '#152920',
      backgroundSelected: '#1C3529',
      textSecondary: '#B7CCC0',
      border: '#2B4C3D',
      perforation: '#3A5E4D',
      // The festive red (#D6453D), nudged so white button text and red text on the dark
      // green both pass 4.5:1: a hair deeper as a fill, a little lighter as text.
      primary: '#F07B72',
      primaryFill: '#D0403A',
      onPrimary: '#FFFFFF',
      accent: '#E7C873', // candle gold
      accentSoft: '#3A3320',
      success: '#8FCFA3',
      successSoft: '#17301F',
      warning: '#E7C873',
      warningSoft: '#352E17',
      danger: '#F07A70',
      mutedSoft: '#1C3529',
    },
  },
  fonts,
  shape,
};

export const ChristmasDesigns = {
  'christmas-cozy': cozy,
  'christmas-pine': pine,
} satisfies Record<string, Design>;

/** Snow on the menu: cream-white on the dark palettes, ice-white (with a faint edge) on the light ones. */
export function snowColors(scheme: 'light' | 'dark') {
  return scheme === 'dark'
    ? { fill: '#F6F1EA', edge: 'rgba(0,0,0,0)' }
    : { fill: '#FFFFFF', edge: 'rgba(43,30,22,0.18)' };
}
