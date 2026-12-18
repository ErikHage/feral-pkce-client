import { inspect } from 'node:util';

import {
  expectAccessToken,
  expectAccessTokenRejected,
  expectRejected,
  expectSignedOn,
  expectTrue,
  expectTypeError,
} from './assertions';
import type { Rejection } from './assertions';
import type { ClientUnderTest } from '../support/app';
import type { Browser } from '../support/browser';
import { AUTHORIZE_URL, TOKEN_LIFETIME_SECONDS } from '../support/feral-mock';
import type { Answer, FeralMock, MockApplication } from '../support/feral-mock';
import { reason as reasons } from '../support/reasons';
import type { RequiredOption } from '../support/reasons';

/** The expected OAuth error that stands for the one feral's answer carried. */
export const AS_ANSWERED = 'as answered';

/**
 * The client under test. Configuring is an arranger. The rest act and assert,
 * naming in every failure the answer they completed.
 */
export interface ClientDriver {
  isConfiguredFor(application: MockApplication): void;
  configurationWithoutIsRejected(application: MockApplication, option: RequiredOption): void;
  startSignOnSucceeds(): Promise<void>;
  sentTabToAuthorizeFor(application: MockApplication): void;
  completeSignOnSignsOn(answer: Answer, label: string): Promise<void>;
  /**
   * `oauthError` is the error code expected, or undefined for none. `AS_ANSWERED` is the error
   * that the answer carried, with its description.
   */
  completeSignOnIsRejected(
    answer: Answer,
    label: string,
    reason: string,
    oauthError: string | undefined,
  ): Promise<void>;
  /** It resolves to the access token feral last issued in the answer's sign-in. */
  accessTokenIsLatestOf(answer: Answer, label: string): Promise<void>;
  accessTokenIsNone(): Promise<void>;
  accessTokenIsRejectedAsUnavailable(): Promise<void>;
  /** In each of `tabs` tabs at once, it resolves to the latest access token of the sign-in. */
  accessTokenInTabsIsLatestOf(answer: Answer, label: string, tabs: number): Promise<void>;
  /** For each of `calls` calls at once in one tab, it resolves to the latest access token. */
  accessTokenInCallsIsLatestOf(answer: Answer, label: string, calls: number): Promise<void>;
  signOutSucceeds(): Promise<void>;
}

export function createClientDriver(
  client: ClientUnderTest,
  browser: Browser,
  feral: FeralMock,
): ClientDriver {
  return {
    isConfiguredFor: (application) => client.configure(application),

    configurationWithoutIsRejected(application, option): void {
      const what = `creating a client without ${option}`;
      expectTypeError(client.tryConfigureWithout(application, option), option, what);
    },

    async startSignOnSucceeds(): Promise<void> {
      const error = await client.startSignOn();
      expectTrue(error === undefined, `starting the sign-on threw: ${inspect(error)}`);
    },

    sentTabToAuthorizeFor(application: MockApplication): void {
      const what = `checking where the tab was sent for "${application.applicationName}"`;
      const url = browser.lastNavigation();
      expectTrue(url !== undefined, `${what}: the tab was not sent anywhere`);

      const sent = new URL(url ?? '');
      expectTrue(
        `${sent.origin}${sent.pathname}` === AUTHORIZE_URL,
        `${what}: expected ${AUTHORIZE_URL}, was sent to ${url}`,
      );
      expectTrue(
        sent.searchParams.get('client_id') === application.applicationId,
        `${what}: expected client_id ${application.applicationId}, in ${url}`,
      );
      const problems = feral.problemsWithAuthorizeUrl(url ?? '');
      expectTrue(problems.length === 0, `${what}: ${url}\n  ${problems.join('\n  ')}`);
      expectTrue(
        browser.storedKeyCount() === 1,
        `${what}: expected the request kept in session storage, found ${browser.storedKeyCount()} keys`,
      );
    },

    async completeSignOnSignsOn(answer: Answer, label: string): Promise<void> {
      const what = `completing the sign-on with the answer "${label}"`;
      expectSignedOn(
        await client.completeSignOn(answer.search),
        answer.accessToken,
        TOKEN_LIFETIME_SECONDS,
        what,
      );
    },

    async accessTokenIsLatestOf(answer: Answer, label: string): Promise<void> {
      const what = `getting the access token of the sign-in from the answer "${label}"`;
      expectAccessToken(await client.getAccessToken(), feral.latestAccessToken(answer), what);
    },

    async accessTokenIsNone(): Promise<void> {
      expectAccessToken(await client.getAccessToken(), null, 'getting the access token');
    },

    async accessTokenIsRejectedAsUnavailable(): Promise<void> {
      expectAccessTokenRejected(
        await client.getAccessToken(),
        reasons.unavailable,
        'getting the access token',
      );
    },

    async accessTokenInTabsIsLatestOf(answer, label, tabs): Promise<void> {
      const attempts = await client.getAccessTokenInTabs(tabs);
      attempts.forEach((attempt, tab) => {
        const what = `getting the access token of the sign-in from the answer "${label}" in tab ${
          tab + 1
        } of ${tabs}, at once`;
        expectAccessToken(attempt, feral.latestAccessToken(answer), what);
      });
    },

    async accessTokenInCallsIsLatestOf(answer, label, calls): Promise<void> {
      const attempts = await client.getAccessTokenInCalls(calls);
      attempts.forEach((attempt, call) => {
        const what = `getting the access token of the sign-in from the answer "${label}" in call ${
          call + 1
        } of ${calls}, at once in one tab`;
        expectAccessToken(attempt, feral.latestAccessToken(answer), what);
      });
    },

    async signOutSucceeds(): Promise<void> {
      const error = await client.signOut();
      expectTrue(error === undefined, `signing out rejected: ${inspect(error)}`);
    },

    async completeSignOnIsRejected(answer, label, reason, oauthError): Promise<void> {
      const what = `completing the sign-on with the answer "${label}"`;
      const rejection: Rejection =
        oauthError === AS_ANSWERED
          ? { reason, oauthError: answer.error, description: answer.description }
          : oauthError === undefined
            ? { reason, oauthError, description: undefined }
            : { reason, oauthError };
      expectRejected(await client.completeSignOn(answer.search), rejection, what);
    },
  };
}
