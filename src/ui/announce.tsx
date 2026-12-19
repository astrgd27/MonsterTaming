import { useSyncExternalStore } from "react";

/**
 * One polite aria-live region for the whole app: battle results, the offline check-in summary and
 * other outcomes are read out by screen readers without moving focus.
 */
let message = "";
let seq = 0;
const listeners = new Set<() => void>();

export function announce(text: string) {
  // Re-announce the same words by toggling a trailing no-break space.
  seq++;
  message = seq % 2 ? text : `${text}\u00a0`;
  for (const l of listeners) l();
}

const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};
const get = () => message;

export function LiveRegion() {
  const text = useSyncExternalStore(subscribe, get, get);
  return (
    <div className="sr-only" role="status" aria-live="polite" aria-atomic="true">
      {text}
    </div>
  );
}
