"use client";

import { useSyncExternalStore } from "react";

const subscribe = () => () => undefined;

/**
 * False on the server and while the browser hydrates the server's HTML, true
 * from then on. Use it for anything only the browser knows (local time, saved
 * settings): the first client render still matches the server's, and React
 * re-renders with the real value straight after.
 */
export function useHydrated(): boolean {
  return useSyncExternalStore(
    subscribe,
    () => true,
    () => false,
  );
}
