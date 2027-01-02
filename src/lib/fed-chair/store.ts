"use client";

import { create } from "zustand";
import { persist, createJSONStorage } from "zustand/middleware";
import type { RateAction } from "./scenarios";

interface FedChairState {
  /** scenarioId → choice the user locked in. */
  choices: Record<string, RateAction>;
  recordChoice: (scenarioId: string, action: RateAction) => void;
  reset: () => void;
}

// Declared before the store: createJSONStorage calls its getter while the
// store is being created, and a `const` declared further down is still in its
// temporal dead zone at that point. It used to be, so on the server the getter
// threw a ReferenceError that zustand swallowed, and the store ran with no
// storage by accident rather than with this one.
const noopStorage: Storage = {
  length: 0,
  clear: () => undefined,
  getItem: () => null,
  key: () => null,
  removeItem: () => undefined,
  setItem: () => undefined,
};

export const useFedChairStore = create<FedChairState>()(
  persist(
    (set) => ({
      choices: {},
      recordChoice: (scenarioId, action) =>
        set((state) => ({ choices: { ...state.choices, [scenarioId]: action } })),
      reset: () => set({ choices: {} }),
    }),
    {
      name: "bellwether.fed-chair.v1",
      storage: createJSONStorage(() => (typeof window === "undefined" ? noopStorage : localStorage)),
    },
  ),
);
