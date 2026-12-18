import { parseDslArgs } from '@feral-auth/ts-simple-dsl';

import type { ClientDriver } from '../drivers/client-driver';
import { SIGN_ON_OUTCOMES, alias, count, requiredOption, signOn } from './params';
import type { World } from './world';

/**
 * The client under test, in words. A spec configures it for one of feral's
 * applications, starts a sign-on, and completes it with one of feral's answers.
 */
export interface ClientDsl {
  /** `application`. A client for the application, in a tab with empty storage. */
  isConfiguredFor(...args: string[]): Promise<void>;
  /** `application`, `without`. Asserts that a client without this option is refused. */
  checkConfigurationIsRejected(...args: string[]): Promise<void>;
  /** Starts a sign-on: the request is kept, and the tab is sent to feral. */
  startsSignOn(...args: string[]): Promise<void>;
  /**
   * `application`. Asserts the tab was sent to feral's `/authorize` for the application, with a
   * request that feral accepts, and that the request is kept in session storage.
   */
  checkSentToFeral(...args: string[]): Promise<void>;
  /**
   * `answer`, `expect: signed on | is rejected as <reason>`, the reasons being refused, unknown
   * request, no code, invalid grant and unavailable. Signed on asserts the token is the one
   * feral issued for the answer's code.
   */
  completesSignOn(...args: string[]): Promise<void>;
  /**
   * `answer`. Asserts the access token is the one feral last issued in the sign-in that the
   * answer's code started: the first, or one a refresh got.
   */
  checkAccessToken(...args: string[]): Promise<void>;
  /** Asserts there is no access token: the user must sign on. */
  checkSignedOut(...args: string[]): Promise<void>;
  /** Asserts getting the access token is rejected as unavailable. */
  checkAccessTokenIsUnavailable(...args: string[]): Promise<void>;
  /**
   * `answer`, `tabs`. Gets the access token in that many tabs at once, and asserts each has the
   * one feral last issued in the answer's sign-in.
   */
  checkAccessTokenInTabs(...args: string[]): Promise<void>;
  /**
   * `answer`, `calls`. Gets the access token that many times at once in one tab, and asserts
   * each has the one feral last issued in the answer's sign-in.
   */
  checkAccessTokenInCalls(...args: string[]): Promise<void>;
  /** Signs out, and asserts it resolved. */
  signsOut(...args: string[]): Promise<void>;
}

export function createClientDsl(world: World, client: ClientDriver): ClientDsl {
  return {
    async isConfiguredFor(...args: string[]): Promise<void> {
      const params = parseDslArgs(args, { application: alias() });

      client.isConfiguredFor(world.applicationNamed(params.application));
    },

    async checkConfigurationIsRejected(...args: string[]): Promise<void> {
      const params = parseDslArgs(args, { application: alias(), without: requiredOption() });

      client.configurationWithoutIsRejected(
        world.applicationNamed(params.application),
        params.without,
      );
    },

    async startsSignOn(...args: string[]): Promise<void> {
      parseDslArgs(args, {});

      await client.startSignOnSucceeds();
    },

    async checkSentToFeral(...args: string[]): Promise<void> {
      const params = parseDslArgs(args, { application: alias() });

      client.sentTabToAuthorizeFor(world.applicationNamed(params.application));
    },

    async checkAccessToken(...args: string[]): Promise<void> {
      const params = parseDslArgs(args, { answer: alias() });

      await client.accessTokenIsLatestOf(world.answerNamed(params.answer), params.answer);
    },

    async checkSignedOut(...args: string[]): Promise<void> {
      parseDslArgs(args, {});

      await client.accessTokenIsNone();
    },

    async checkAccessTokenIsUnavailable(...args: string[]): Promise<void> {
      parseDslArgs(args, {});

      await client.accessTokenIsRejectedAsUnavailable();
    },

    async checkAccessTokenInTabs(...args: string[]): Promise<void> {
      const params = parseDslArgs(args, { answer: alias(), tabs: count() });

      await client.accessTokenInTabsIsLatestOf(
        world.answerNamed(params.answer),
        params.answer,
        params.tabs,
      );
    },

    async checkAccessTokenInCalls(...args: string[]): Promise<void> {
      const params = parseDslArgs(args, { answer: alias(), calls: count() });

      await client.accessTokenInCallsIsLatestOf(
        world.answerNamed(params.answer),
        params.answer,
        params.calls,
      );
    },

    async signsOut(...args: string[]): Promise<void> {
      parseDslArgs(args, {});

      await client.signOutSucceeds();
    },

    async completesSignOn(...args: string[]): Promise<void> {
      const params = parseDslArgs(args, { answer: alias(), expect: signOn() });
      const answer = world.answerNamed(params.answer);
      const rejection = SIGN_ON_OUTCOMES[params.expect];

      if (rejection === undefined) {
        await client.completeSignOnSignsOn(answer, params.answer);
        return;
      }

      await client.completeSignOnIsRejected(
        answer,
        params.answer,
        rejection.reason,
        rejection.oauthError,
      );
    },
  };
}
