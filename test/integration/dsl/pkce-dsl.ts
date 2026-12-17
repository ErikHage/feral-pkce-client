import { parseDslArgs, required } from '@feral-auth/ts-simple-dsl';

import type { PkceDriver } from '../drivers/pkce-driver';
import { outcome } from './params';

/** The verifiers that RFC 7636 does not allow, made from their names. */
const BAD_VERIFIERS = {
  'too short': 'a'.repeat(42),
  'too long': 'a'.repeat(129),
  'not unreserved': `${'a'.repeat(42)}+`,
} as const;

/** The PKCE values on their own, in words. */
export interface PkceDsl {
  /** `verifier`, `challenge`. Asserts the S256 challenge for the verifier. */
  checkChallenge(...args: string[]): Promise<void>;
  /**
   * `count`. Makes that many verifiers, and asserts each is 43 unreserved characters with the
   * right challenge, and that no two are the same.
   */
  checkVerifiers(...args: string[]): Promise<void>;
  /** `verifier: too short | too long | not unreserved`. Asserts it gets no challenge. */
  checkChallengeIsRejected(...args: string[]): Promise<void>;
}

export function createPkceDsl(pkce: PkceDriver): PkceDsl {
  return {
    async checkChallenge(...args: string[]): Promise<void> {
      const params = parseDslArgs(args, { verifier: required(), challenge: required() });

      await pkce.challengeIs(params.verifier, params.challenge);
    },

    async checkVerifiers(...args: string[]): Promise<void> {
      const params = parseDslArgs(args, { count: required().asInteger() });

      await pkce.verifiersAreValidAndDistinct(params.count);
    },

    async checkChallengeIsRejected(...args: string[]): Promise<void> {
      const params = parseDslArgs(args, {
        verifier: outcome('too short', 'too long', 'not unreserved'),
      });

      await pkce.challengeIsRejected(BAD_VERIFIERS[params.verifier], params.verifier);
    },
  };
}
