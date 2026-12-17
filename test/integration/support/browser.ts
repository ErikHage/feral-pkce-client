/**
 * A stand-in for the browser tab: its session storage, and where it was sent.
 * The client is given both, in place of `sessionStorage` and `location.assign`.
 */
export interface Browser {
  storage: {
    getItem(key: string): string | null;
    setItem(key: string, value: string): void;
    removeItem(key: string): void;
  };
  navigate(url: string): void;
  /** The URL the tab was last sent to, if any. */
  lastNavigation(): string | undefined;
  /** Empties session storage, as a tab that did not start the sign-on has it. */
  openNewTab(): void;
  /** Writes something that is not JSON over everything stored. */
  garbleStorage(): void;
  /** How many keys are in session storage. */
  storedKeyCount(): number;
  reset(): void;
}

export function createBrowser(): Browser {
  const stored = new Map<string, string>();
  let last: string | undefined;

  return {
    storage: {
      getItem: (key) => stored.get(key) ?? null,
      setItem: (key, value) => {
        stored.set(key, value);
      },
      removeItem: (key) => {
        stored.delete(key);
      },
    },

    navigate(url: string): void {
      last = url;
    },

    lastNavigation: () => last,

    openNewTab(): void {
      stored.clear();
    },

    garbleStorage(): void {
      for (const key of stored.keys()) {
        stored.set(key, '{not json');
      }
    },

    storedKeyCount: () => stored.size,

    reset(): void {
      stored.clear();
      last = undefined;
    },
  };
}
