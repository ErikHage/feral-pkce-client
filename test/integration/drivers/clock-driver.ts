import type { Clock } from '../support/clock';

/** The time the client reads. */
export interface ClockDriver {
  passes(seconds: number): void;
}

export function createClockDriver(clock: Clock): ClockDriver {
  return {
    passes: (seconds) => clock.advance(seconds),
  };
}
