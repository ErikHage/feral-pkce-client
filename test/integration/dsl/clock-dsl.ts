import { parseDslArgs } from '@feral-auth/ts-simple-dsl';

import type { ClockDriver } from '../drivers/clock-driver';
import { count } from './params';

/** The time, in words. It stands still unless a step moves it. */
export interface ClockDsl {
  /** `seconds`. Moves the time on. */
  passes(...args: string[]): Promise<void>;
}

export function createClockDsl(clock: ClockDriver): ClockDsl {
  return {
    async passes(...args: string[]): Promise<void> {
      const params = parseDslArgs(args, { seconds: count() });

      clock.passes(params.seconds);
    },
  };
}
