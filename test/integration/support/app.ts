/**
 * The code under test, and the one module in the suite that imports src/.
 *
 * Specs, DSL modules and drivers never import src/. They reach the client
 * through these wrappers, which, like an http client, never throw: they report
 * what happened and leave the verdict to the drivers.
 */
import {
  PkceSignOnError,
  challengeFor,
  createPkceClient,
  createVerifier,
} from '../../../src/index';
import type { PkceClient, PkceClientOptions } from '../../../src/index';
import type { Browser } from './browser';
import { AUTHORIZE_URL, REVOKE_URL, TOKEN_URL } from './feral-mock';
import type { MockApplication } from './feral-mock';
import type { RequiredOption } from './reasons';

export interface SignOnAttempt {
  accessToken: string | undefined;
  expiresIn: number | undefined;
  /** What it rejected with, when it did. */
  error: unknown;
  /** The error's `reason`, when it was a PkceSignOnError. */
  reason: string | undefined;
  /** The error's OAuth `error` and `description`, when it was a PkceSignOnError. */
  oauthError: string | undefined;
  description: string | undefined;
}

export interface AccessTokenAttempt {
  /** What getAccessToken resolved to: a token, or null. Undefined when it rejected. */
  accessToken: string | null | undefined;
  error: unknown;
  reason: string | undefined;
}

export interface ClientUnderTest {
  configure(application: MockApplication): void;
  /** What createPkceClient threw without this option, or undefined if it made a client. */
  tryConfigureWithout(application: MockApplication, option: RequiredOption): unknown;
  /** What startSignOn threw, or undefined. */
  startSignOn(): Promise<unknown>;
  completeSignOn(search: string): Promise<SignOnAttempt>;
  getAccessToken(): Promise<AccessTokenAttempt>;
  /**
   * getAccessToken in `tabs` tabs at once: a client each, over the same local
   * storage, as tabs of one origin share it.
   */
  getAccessTokenInTabs(tabs: number): Promise<AccessTokenAttempt[]>;
  /** getAccessToken `calls` times at once, on the one client. */
  getAccessTokenInCalls(calls: number): Promise<AccessTokenAttempt[]>;
  /** What signOut rejected with, or undefined. */
  signOut(): Promise<unknown>;
  reset(): void;
}

async function attemptAccessToken(client: PkceClient): Promise<AccessTokenAttempt> {
  try {
    return { accessToken: await client.getAccessToken(), error: undefined, reason: undefined };
  } catch (error) {
    const reason = error instanceof PkceSignOnError ? error.reason : undefined;
    return { accessToken: undefined, error, reason };
  }
}

export function createClientUnderTest(feralFetch: typeof fetch, browser: Browser): ClientUnderTest {
  let client: PkceClient | undefined;
  let application: MockApplication | undefined;

  const optionsFor = (application: MockApplication): PkceClientOptions => ({
    applicationId: application.applicationId,
    redirectUri: application.redirectUri,
    authorizeUrl: AUTHORIZE_URL,
    tokenUrl: TOKEN_URL,
    revokeUrl: REVOKE_URL,
    storage: browser.storage,
    tokenStorage: browser.tokenStorage,
    fetch: feralFetch,
    navigate: (url) => browser.navigate(url),
  });

  const configured = (): PkceClient => {
    if (client === undefined) {
      throw new Error(
        "no client in this test -- configure one first with client.isConfiguredFor('application: ...')",
      );
    }
    return client;
  };

  return {
    configure(configuredFor: MockApplication): void {
      client = createPkceClient(optionsFor(configuredFor));
      application = configuredFor;
    },

    tryConfigureWithout(configuredFor: MockApplication, option: RequiredOption): unknown {
      const { [option]: _left, ...rest } = optionsFor(configuredFor);
      try {
        createPkceClient(rest as PkceClientOptions);
        return undefined;
      } catch (error) {
        return error;
      }
    },

    async startSignOn(): Promise<unknown> {
      try {
        await configured().startSignOn();
        return undefined;
      } catch (error) {
        return error;
      }
    },

    async completeSignOn(search: string): Promise<SignOnAttempt> {
      try {
        const { accessToken, expiresIn } = await configured().completeSignOn(search);
        return {
          accessToken,
          expiresIn,
          error: undefined,
          reason: undefined,
          oauthError: undefined,
          description: undefined,
        };
      } catch (error) {
        const known = error instanceof PkceSignOnError ? error : undefined;
        return {
          accessToken: undefined,
          expiresIn: undefined,
          error,
          reason: known?.reason,
          oauthError: known?.error,
          description: known?.description,
        };
      }
    },

    getAccessToken: async () => attemptAccessToken(configured()),

    async getAccessTokenInTabs(tabs: number): Promise<AccessTokenAttempt[]> {
      configured();
      const options = optionsFor(application as MockApplication);
      const clients = Array.from({ length: tabs }, () => createPkceClient(options));
      return Promise.all(clients.map(attemptAccessToken));
    },

    async getAccessTokenInCalls(calls: number): Promise<AccessTokenAttempt[]> {
      const one = configured();
      return Promise.all(Array.from({ length: calls }, async () => attemptAccessToken(one)));
    },

    async signOut(): Promise<unknown> {
      try {
        await configured().signOut();
        return undefined;
      } catch (error) {
        return error;
      }
    },

    reset(): void {
      client = undefined;
      application = undefined;
    },
  };
}

export interface ChallengeAttempt {
  challenge: string | undefined;
  error: unknown;
}

/** The PKCE values on their own. */
export interface PkceFunctions {
  createVerifier(): string;
  challengeFor(verifier: string): Promise<ChallengeAttempt>;
}

export const pkceFunctions: PkceFunctions = {
  createVerifier,

  async challengeFor(verifier: string): Promise<ChallengeAttempt> {
    try {
      return { challenge: await challengeFor(verifier), error: undefined };
    } catch (error) {
      return { challenge: undefined, error };
    }
  },
};
