import { inspect } from 'node:util';
import { expect } from 'vitest';

import type { AccessTokenAttempt, SignOnAttempt } from '../support/app';

/**
 * Low-level expectations shared by the drivers.
 *
 * The only file in the suite that imports the runner's expect. Specs and DSL
 * modules contain no assertions. Drivers express theirs through these, and
 * every message says what was being done, what was expected and what actually
 * happened.
 */

const MAX_IN_MESSAGE = 500;

const truncate = (text: string): string =>
  text.length > MAX_IN_MESSAGE ? `${text.slice(0, MAX_IN_MESSAGE)}... (truncated)` : text;

const failureMessage = (what: string, expectation: string, actual: string): string =>
  `${what}\n  expected: ${expectation}\n  actual:   ${actual}`;

/** What completing the sign-on came to, in words, for a failure message. */
export function describeAttempt(attempt: SignOnAttempt): string {
  if (attempt.error === undefined) {
    return `signed on, token ${attempt.accessToken}, expires in ${attempt.expiresIn}`;
  }
  const message = attempt.error instanceof Error ? attempt.error.message : inspect(attempt.error);
  return truncate(
    `rejected, reason ${attempt.reason ?? '<none: not a PkceSignOnError>'}, ` +
      `error ${attempt.oauthError}, description ${attempt.description}: ${message}`,
  );
}

export function expectSignedOn(
  attempt: SignOnAttempt,
  accessToken: string | undefined,
  expiresIn: number,
  what: string,
): void {
  const expectation = `signed on, token ${accessToken}, expires in ${expiresIn}`;
  const actual = describeAttempt(attempt);
  expect(attempt.error, failureMessage(what, expectation, actual)).toBeUndefined();
  expect(attempt.accessToken, failureMessage(what, expectation, actual)).toBe(accessToken);
  expect(attempt.expiresIn, failureMessage(what, expectation, actual)).toBe(expiresIn);
}

export interface Rejection {
  reason: string;
  oauthError: string | undefined;
  /** Not checked when undefined. */
  description?: string | undefined;
}

export function expectRejected(attempt: SignOnAttempt, rejection: Rejection, what: string): void {
  const expectation = `rejected, reason ${rejection.reason}, error ${rejection.oauthError}${
    'description' in rejection ? `, description ${rejection.description}` : ''
  }`;
  const actual = describeAttempt(attempt);
  expect(attempt.reason, failureMessage(what, expectation, actual)).toBe(rejection.reason);
  expect(attempt.oauthError, failureMessage(what, expectation, actual)).toBe(rejection.oauthError);
  if ('description' in rejection) {
    expect(attempt.description, failureMessage(what, expectation, actual)).toBe(
      rejection.description,
    );
  }
}

/** What getAccessToken came to, in words, for a failure message. */
function describeAccessToken(attempt: AccessTokenAttempt): string {
  if (attempt.error === undefined) {
    return attempt.accessToken === null ? 'null: signed out' : `token ${attempt.accessToken}`;
  }
  const message = attempt.error instanceof Error ? attempt.error.message : inspect(attempt.error);
  return truncate(
    `rejected, reason ${attempt.reason ?? '<none: not a PkceSignOnError>'}: ${message}`,
  );
}

/** It resolved to `accessToken`: a token, or null for none. */
export function expectAccessToken(
  attempt: AccessTokenAttempt,
  accessToken: string | null,
  what: string,
): void {
  const expectation = accessToken === null ? 'null: signed out' : `token ${accessToken}`;
  const message = failureMessage(what, expectation, describeAccessToken(attempt));
  expect(attempt.error, message).toBeUndefined();
  expect(attempt.accessToken, message).toBe(accessToken);
}

export function expectAccessTokenRejected(
  attempt: AccessTokenAttempt,
  reason: string,
  what: string,
): void {
  const message = failureMessage(what, `rejected, reason ${reason}`, describeAccessToken(attempt));
  expect(attempt.reason, message).toBe(reason);
}

/** For conditions worked out already; `message` says what should have been true. */
export function expectTrue(condition: boolean, message: string): void {
  expect(condition, message).toBe(true);
}

export function expectCount(actual: number, expected: number, what: string): void {
  expect(actual, failureMessage(what, String(expected), String(actual))).toBe(expected);
}

export function expectEqual(actual: unknown, expected: unknown, what: string): void {
  expect(actual, failureMessage(what, inspect(expected), inspect(actual))).toEqual(expected);
}

/** It threw a TypeError whose message names `mentioning`. */
export function expectTypeError(error: unknown, mentioning: string, what: string): void {
  const actual = error === undefined ? 'nothing thrown' : inspect(error);
  const expectation = `a TypeError that mentions ${mentioning}`;
  expect(error, failureMessage(what, expectation, actual)).toBeInstanceOf(TypeError);
  expect((error as Error).message, failureMessage(what, expectation, actual)).toContain(mentioning);
}
