import { activeDesign, type DesignId } from '@/constants/theme';
import { usePreferences } from '@/lib/preferences';

// Style sheets that use Radius / Stroke are written as factories (`makeStyles = () => StyleSheet.create(…)`)
// and built once per design, so Retro's square corners and Late Set's round ones each get their own sheet.

const cache = new Map<() => unknown, Map<DesignId, unknown>>();

export function useDesignStyles<T>(factory: () => T): T {
  // Subscribing to the preference re-renders on a design change; the active design is set before that.
  usePreferences();
  const id = activeDesign();
  let perDesign = cache.get(factory);
  if (!perDesign) cache.set(factory, (perDesign = new Map()));
  if (!perDesign.has(id)) perDesign.set(id, factory());
  return perDesign.get(id) as T;
}
