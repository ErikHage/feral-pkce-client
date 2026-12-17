import { createHash } from 'node:crypto';

import { expectCount, expectEqual, expectTrue, expectTypeError } from './assertions';
import type { PkceFunctions } from '../support/app';

// RFC 7636: a verifier is 43 to 128 unreserved characters, and S256 is
// BASE64URL(SHA-256(verifier)). Re-declared, as everything the suite checks against is
const VERIFIER_PATTERN = /^[A-Za-z0-9\-._~]{43,128}$/;
const s256 = (verifier: string): string =>
  createHash('sha256').update(verifier, 'ascii').digest('base64url');

/** The PKCE values on their own: the verifier and its challenge. */
export interface PkceDriver {
  challengeIs(verifier: string, expected: string): Promise<void>;
  verifiersAreValidAndDistinct(count: number): Promise<void>;
  challengeIsRejected(verifier: string, label: string): Promise<void>;
}

export function createPkceDriver(pkce: PkceFunctions): PkceDriver {
  return {
    async challengeIs(verifier: string, expected: string): Promise<void> {
      const what = `making the challenge for the verifier ${verifier}`;
      const attempt = await pkce.challengeFor(verifier);
      expectTrue(attempt.error === undefined, `${what}: it threw ${String(attempt.error)}`);
      expectEqual(attempt.challenge, expected, what);
    },

    async verifiersAreValidAndDistinct(count: number): Promise<void> {
      const verifiers = Array.from({ length: count }, () => pkce.createVerifier());

      for (const verifier of verifiers) {
        const what = `checking the verifier ${verifier}`;
        expectTrue(VERIFIER_PATTERN.test(verifier), `${what}: not 43 to 128 unreserved characters`);
        expectCount(verifier.length, 43, `${what}: its length`);
        const attempt = await pkce.challengeFor(verifier);
        expectEqual(attempt.challenge, s256(verifier), `${what}: its challenge`);
      }
      expectCount(new Set(verifiers).size, count, `making ${count} verifiers: how many differ`);
    },

    async challengeIsRejected(verifier: string, label: string): Promise<void> {
      const what = `making the challenge for a verifier that is ${label}`;
      expectTypeError((await pkce.challengeFor(verifier)).error, 'RFC 7636', what);
    },
  };
}
