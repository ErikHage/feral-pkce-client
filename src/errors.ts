/**
 * Why a sign-on did not complete:
 * - `refused`: feral sent the browser back with an OAuth error, such as `access_denied`.
 * - `unknown_request`: the answer is not for the sign-on that this tab started, or this tab
 *   started none.
 * - `no_code`: feral's answer had no code.
 * - `rejected`: feral refused to redeem the code, with an OAuth error such as `invalid_grant`.
 * - `unavailable`: feral could not be reached, or did not answer as OAuth says. `getAccessToken`
 *   rejects with this one only.
 */
export type PkceSignOnReason =
  'refused' | 'unknown_request' | 'no_code' | 'rejected' | 'unavailable';

export interface PkceSignOnErrorDetails {
  /** The OAuth error code that feral sent, if it sent one. */
  error?: string | undefined;
  /** The OAuth `error_description` that feral sent, if it sent one. */
  description?: string | undefined;
  cause?: unknown;
}

/** The one error that `completeSignOn` and `getAccessToken` reject with. */
export class PkceSignOnError extends Error {
  readonly reason: PkceSignOnReason;
  /** The OAuth error code, for `refused` and `rejected`. */
  readonly error: string | undefined;
  /** The OAuth `error_description`, when feral sent one. */
  readonly description: string | undefined;

  constructor(reason: PkceSignOnReason, message: string, details: PkceSignOnErrorDetails = {}) {
    super(message, details.cause === undefined ? undefined : { cause: details.cause });
    this.name = 'PkceSignOnError';
    this.reason = reason;
    this.error = details.error;
    this.description = details.description;
  }
}
