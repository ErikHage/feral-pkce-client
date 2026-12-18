import { createDrivers } from '../drivers/drivers';
import type { Drivers } from '../drivers/drivers';
import { createClientUnderTest, pkceFunctions } from './app';
import { createBrowser } from './browser';
import { createClock } from './clock';
import { createFeralMock } from './feral-mock';

/**
 * Per-spec plumbing: the feral mock, the browser tab, the client under test,
 * the drivers built over them, and the reset that puts all of it back.
 *
 * Knows nothing about the names a spec uses -- that is dsl/world.ts, which
 * wraps one of these. Specs never see it.
 */
export interface TestContext {
  /** Built once; stateless, so one set serves the whole spec file. */
  drivers: Drivers;
  /** Empties the mock and the tab, drops the client, and puts the clock back. */
  cleanup(): void;
}

export function createTestContext(): TestContext {
  const feral = createFeralMock();
  const browser = createBrowser();
  const client = createClientUnderTest(feral.fetch, browser);
  const clock = createClock();

  return {
    drivers: createDrivers({ feral, browser, client, clock, pkce: pkceFunctions }),

    cleanup(): void {
      feral.reset();
      browser.reset();
      client.reset();
      clock.reset();
    },
  };
}
