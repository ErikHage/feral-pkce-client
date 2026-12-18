interface WebStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

import { vi } from 'vitest';

/**
 * A stand-in for the browser tab: its session storage, its origin's local
 * storage, and where it was sent. The client is given them in place of
 * `sessionStorage`, `localStorage` and `location.assign`.
 */
export interface Browser {
  storage: WebStorage;
  /** Shared by every tab of the origin, and kept between visits. */
  tokenStorage: WebStorage;
  navigate(url: string): void;
  /** The URL the tab was last sent to, if any. */
  lastNavigation(): string | undefined;
  /** Empties session storage, as a tab that did not start the sign-on has it. */
  openNewTab(): void;
  /** Writes something that is not JSON over everything in session storage. */
  garbleStorage(): void;
  /** Writes something that is not JSON over everything in local storage. */
  garbleTokenStorage(): void;
  /** Takes the Web Locks API away, as an old browser has it. */
  removeWebLocks(): void;
  /** How many keys are in session storage. */
  storedKeyCount(): number;
  /** How many keys are in local storage. */
  tokenKeyCount(): number;
  reset(): void;
}

const webStorageOver = (stored: Map<string, string>): WebStorage => ({
  getItem: (key) => stored.get(key) ?? null,
  setItem: (key, value) => {
    stored.set(key, value);
  },
  removeItem: (key) => {
    stored.delete(key);
  },
});

const garble = (stored: Map<string, string>): void => {
  for (const key of stored.keys()) {
    stored.set(key, '{not json');
  }
};

export function createBrowser(): Browser {
  const stored = new Map<string, string>();
  const local = new Map<string, string>();
  let last: string | undefined;

  return {
    storage: webStorageOver(stored),
    tokenStorage: webStorageOver(local),

    navigate(url: string): void {
      last = url;
    },

    lastNavigation: () => last,

    openNewTab(): void {
      stored.clear();
    },

    garbleStorage: () => garble(stored),
    garbleTokenStorage: () => garble(local),

    removeWebLocks(): void {
      vi.stubGlobal('navigator', { ...globalThis.navigator, locks: undefined });
    },

    storedKeyCount: () => stored.size,
    tokenKeyCount: () => local.size,

    reset(): void {
      stored.clear();
      local.clear();
      last = undefined;
      vi.unstubAllGlobals();
    },
  };
}
