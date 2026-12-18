import { createBrowserDriver } from './browser-driver';
import type { BrowserDriver } from './browser-driver';
import { createClientDriver } from './client-driver';
import { createClockDriver } from './clock-driver';
import type { ClockDriver } from './clock-driver';
import type { ClientDriver } from './client-driver';
import { createFeralDriver } from './feral-driver';
import type { FeralDriver } from './feral-driver';
import { createPkceDriver } from './pkce-driver';
import type { PkceDriver } from './pkce-driver';
import type { ClientUnderTest, PkceFunctions } from '../support/app';
import type { Browser } from '../support/browser';
import type { Clock } from '../support/clock';
import type { FeralMock } from '../support/feral-mock';

export interface Drivers {
  feral: FeralDriver;
  client: ClientDriver;
  browser: BrowserDriver;
  clock: ClockDriver;
  pkce: PkceDriver;
}

export function createDrivers(deps: {
  feral: FeralMock;
  browser: Browser;
  client: ClientUnderTest;
  clock: Clock;
  pkce: PkceFunctions;
}): Drivers {
  return {
    feral: createFeralDriver(deps.feral, deps.browser),
    client: createClientDriver(deps.client, deps.browser, deps.feral),
    browser: createBrowserDriver(deps.browser),
    clock: createClockDriver(deps.clock),
    pkce: createPkceDriver(deps.pkce),
  };
}
