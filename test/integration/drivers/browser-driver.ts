import { expectCount } from './assertions';
import type { Browser } from '../support/browser';

/** The browser tab: what is in its session storage. */
export interface BrowserDriver {
  opensNewTab(): void;
  garblesStorage(): void;
  keepsNoRequest(): void;
}

export function createBrowserDriver(browser: Browser): BrowserDriver {
  return {
    opensNewTab: () => browser.openNewTab(),
    garblesStorage: () => browser.garbleStorage(),

    keepsNoRequest(): void {
      expectCount(browser.storedKeyCount(), 0, 'counting the keys left in session storage');
    },
  };
}
