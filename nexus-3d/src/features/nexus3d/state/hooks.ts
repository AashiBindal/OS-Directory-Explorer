"use client";

import { useSyncExternalStore } from "react";
import { store } from "./store";
import type { NexusState, Simulation } from "./store";

const serverState = store.getState();

/** Subscribe to a slice of the store. Selectors must return stable values. */
export function useNexus<T>(selector: (state: NexusState) => T): T {
  return useSyncExternalStore(
    store.subscribe,
    () => selector(store.getState()),
    () => selector(serverState),
  );
}

export const useSimulation = (): Simulation => useNexus((state) => state.sims[state.mode]);

const REDUCED = "(prefers-reduced-motion: reduce)";
const subscribeMotion = (listener: () => void) => {
  const query = window.matchMedia(REDUCED);
  query.addEventListener("change", listener);
  return () => query.removeEventListener("change", listener);
};

export const useReducedMotion = (): boolean =>
  useSyncExternalStore(subscribeMotion, () => window.matchMedia(REDUCED).matches, () => false);
