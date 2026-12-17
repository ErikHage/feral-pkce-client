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
import { AUTHORIZE_URL, TOKEN_URL } from './feral-mock';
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

export interface ClientUnderTest {
  configure(application: MockApplication): void;
  /** What createPkceClient threw without this option, or undefined if it made a client. */
  tryConfigureWithout(application: MockApplication, option: RequiredOption): unknown;
  /** What startSignOn threw, or undefined. */
  startSignOn(): Promise<unknown>;
  completeSignOn(search: string): Promise<SignOnAttempt>;
  reset(): void;
}

export function createClientUnderTest(feralFetch: typeof fetch, browser: Browser): ClientUnderTest {
  let client: PkceClient | undefined;

  const optionsFor = (application: MockApplication): PkceClientOptions => ({
    applicationId: application.applicationId,
    redirectUri: application.redirectUri,
    authorizeUrl: AUTHORIZE_URL,
    tokenUrl: TOKEN_URL,
    storage: browser.storage,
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
    configure(application: MockApplication): void {
      client = createPkceClient(optionsFor(application));
    },

    tryConfigureWithout(application: MockApplication, option: RequiredOption): unknown {
      const { [option]: _left, ...rest } = optionsFor(application);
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

    reset(): void {
      client = undefined;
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
