import { createBrowserDriver } from './browser-driver';
import type { BrowserDriver } from './browser-driver';
import { createClientDriver } from './client-driver';
import type { ClientDriver } from './client-driver';
import { createFeralDriver } from './feral-driver';
import type { FeralDriver } from './feral-driver';
import { createPkceDriver } from './pkce-driver';
import type { PkceDriver } from './pkce-driver';
import type { ClientUnderTest, PkceFunctions } from '../support/app';
import type { Browser } from '../support/browser';
import type { FeralMock } from '../support/feral-mock';

export interface Drivers {
  feral: FeralDriver;
  client: ClientDriver;
  browser: BrowserDriver;
  pkce: PkceDriver;
}

export function createDrivers(deps: {
  feral: FeralMock;
  browser: Browser;
  client: ClientUnderTest;
  pkce: PkceFunctions;
}): Drivers {
  return {
    feral: createFeralDriver(deps.feral, deps.browser),
    client: createClientDriver(deps.client, deps.browser, deps.feral),
    browser: createBrowserDriver(deps.browser),
    pkce: createPkceDriver(deps.pkce),
  };
}
