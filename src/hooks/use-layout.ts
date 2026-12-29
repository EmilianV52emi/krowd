import { useWindowDimensions } from 'react-native';

/** From this width tablet layouts kick in (e.g. 2-column event grids). */
export const TABLET_BREAKPOINT = 700;

/** From this width the app switches to its computer layout: side navigation, wide pages, grids. */
export const WIDE_BREAKPOINT = 1024;

export function useLayout() {
  const { width } = useWindowDimensions();
  return {
    wide: width >= WIDE_BREAKPOINT,
    tablet: width >= TABLET_BREAKPOINT && width < WIDE_BREAKPOINT,
    width,
  };
}
