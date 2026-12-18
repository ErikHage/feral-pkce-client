import { expectCount } from './assertions';
import type { Browser } from '../support/browser';

/** The browser tab: what is in its session storage, and its origin's local storage. */
export interface BrowserDriver {
  opensNewTab(): void;
  garblesStorage(): void;
  garblesTokenStorage(): void;
  removesWebLocks(): void;
  keepsNoRequest(): void;
  keepsNoTokens(): void;
}

export function createBrowserDriver(browser: Browser): BrowserDriver {
  return {
    opensNewTab: () => browser.openNewTab(),
    garblesStorage: () => browser.garbleStorage(),
    garblesTokenStorage: () => browser.garbleTokenStorage(),
    removesWebLocks: () => browser.removeWebLocks(),

    keepsNoRequest(): void {
      expectCount(browser.storedKeyCount(), 0, 'counting the keys left in session storage');
    },

    keepsNoTokens(): void {
      expectCount(browser.tokenKeyCount(), 0, 'counting the keys left in local storage');
    },
  };
}
