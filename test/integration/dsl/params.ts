import { required } from '@feral-auth/ts-simple-dsl';
import type { ParamDefinition } from '@feral-auth/ts-simple-dsl';

import { AS_ANSWERED } from '../drivers/client-driver';
import { REQUIRED_OPTIONS, reason } from '../support/reasons';
import type { Reason, RequiredOption } from '../support/reasons';

/**
 * Parameter declarations shared across the DSL modules, so every module asks
 * the same question with the same word.
 */

/** The name a spec gives a thing, to refer to it in a later step. */
export function alias(): ParamDefinition<string, false, false> {
  return required();
}

/** What a step should do, e.g. `expect: signed on`. A typo fails at parse time. */
export function outcome<const TValues extends readonly string[]>(
  ...values: TValues
): ParamDefinition<TValues[number], false, false> {
  return required().allowedValues(...values);
}

/**
 * What completing a sign-on should come to, in words: the reason each rejection carries, and
 * the OAuth error with it. `AS_ANSWERED` is the error that feral's answer carried.
 */
export const SIGN_ON_OUTCOMES = {
  'signed on': undefined,
  'is rejected as refused': { reason: reason.refused, oauthError: AS_ANSWERED },
  'is rejected as unknown request': { reason: reason.unknownRequest, oauthError: undefined },
  'is rejected as no code': { reason: reason.noCode, oauthError: undefined },
  'is rejected as invalid grant': { reason: reason.rejected, oauthError: 'invalid_grant' },
  'is rejected as unavailable': { reason: reason.unavailable, oauthError: undefined },
} as const satisfies Record<string, { reason: Reason; oauthError: string | undefined } | undefined>;

type SignOnOutcome = keyof typeof SIGN_ON_OUTCOMES;

/** `expect: signed on | is rejected as <reason>`. */
export function signOn(): ParamDefinition<SignOnOutcome, false, false> {
  return outcome(...(Object.keys(SIGN_ON_OUTCOMES) as SignOnOutcome[]));
}

/** A whole number of things, such as `times: 2` or `seconds: 841`. */
export function count(): ParamDefinition<number, false, false> {
  return required().asInteger();
}

/** `without: applicationId | redirectUri | authorizeUrl | tokenUrl | revokeUrl`. */
export function requiredOption(): ParamDefinition<RequiredOption, false, false> {
  return outcome(...REQUIRED_OPTIONS);
}
