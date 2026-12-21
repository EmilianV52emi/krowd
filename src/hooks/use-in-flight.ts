import { useRef } from 'react';

/**
 * Guards a tap-triggered action against double taps. `run(key, start)` ignores the call
 * while `key` is still running — a ref, so even two taps before the next render are caught.
 * `start` gets `done`, to call when the request settles. With `cooldownMs`, the same key
 * also stays blocked that long after it finished (no identical insert twice in a row).
 */
export function useInFlight(cooldownMs = 0) {
  const running = useRef(new Set<string>());
  const finishedAt = useRef(new Map<string, number>());
  return (key: string, start: (done: () => void) => void) => {
    if (running.current.has(key)) return;
    if (cooldownMs && Date.now() - (finishedAt.current.get(key) ?? 0) < cooldownMs) return;
    running.current.add(key);
    start(() => {
      running.current.delete(key);
      finishedAt.current.set(key, Date.now());
    });
  };
}
