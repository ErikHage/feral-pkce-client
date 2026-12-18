import { parseDslArgs } from '@feral-auth/ts-simple-dsl';

import type { BrowserDriver } from '../drivers/browser-driver';

/** The browser tab, in words: what happens to its session storage. */
export interface BrowserDsl {
  /** The answer arrives in a tab that did not start the sign-on: its storage is empty. */
  opensNewTab(...args: string[]): Promise<void>;
  /** Something that is not JSON is written over the kept request. */
  garblesStorage(...args: string[]): Promise<void>;
  /** Something that is not JSON is written over the kept tokens. */
  garblesTokenStorage(...args: string[]): Promise<void>;
  /** The browser has no Web Locks API, as an old one has it. */
  hasNoWebLocks(...args: string[]): Promise<void>;
  /** Asserts that session storage holds no request. */
  checkNoRequestKept(...args: string[]): Promise<void>;
  /** Asserts that local storage holds no tokens. */
  checkNoTokensKept(...args: string[]): Promise<void>;
}

export function createBrowserDsl(browser: BrowserDriver): BrowserDsl {
  return {
    async opensNewTab(...args: string[]): Promise<void> {
      parseDslArgs(args, {});

      browser.opensNewTab();
    },

    async garblesStorage(...args: string[]): Promise<void> {
      parseDslArgs(args, {});

      browser.garblesStorage();
    },

    async garblesTokenStorage(...args: string[]): Promise<void> {
      parseDslArgs(args, {});

      browser.garblesTokenStorage();
    },

    async hasNoWebLocks(...args: string[]): Promise<void> {
      parseDslArgs(args, {});

      browser.removesWebLocks();
    },

    async checkNoTokensKept(...args: string[]): Promise<void> {
      parseDslArgs(args, {});

      browser.keepsNoTokens();
    },

    async checkNoRequestKept(...args: string[]): Promise<void> {
      parseDslArgs(args, {});

      browser.keepsNoRequest();
    },
  };
}
