import { vi } from 'vitest';

/**
 * The time the client reads, through `Date.now`. Only `Date` is faked: the
 * promises, timers and locks underneath run as they do.
 */
export interface Clock {
  /** Moves the time on, by whole seconds. */
  advance(seconds: number): void;
  /** Back to the real time. */
  reset(): void;
}

export function createClock(): Clock {
  return {
    advance(seconds: number): void {
      if (!vi.isFakeTimers()) {
        vi.useFakeTimers({ toFake: ['Date'], now: Date.now() });
      }
      vi.setSystemTime(Date.now() + seconds * 1000);
    },

    reset(): void {
      vi.useRealTimers();
    },
  };
}
