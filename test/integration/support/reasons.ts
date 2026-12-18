/**
 * Why a sign-on fails. Re-declared rather than imported from src/, so a
 * renamed reason breaks a test instead of silently agreeing with it.
 */
export const reason = {
  refused: 'refused',
  unknownRequest: 'unknown_request',
  noCode: 'no_code',
  rejected: 'rejected',
  unavailable: 'unavailable',
} as const;

export type Reason = (typeof reason)[keyof typeof reason];

/** The options that createPkceClient requires, re-declared. */
export const REQUIRED_OPTIONS = [
  'applicationId',
  'redirectUri',
  'authorizeUrl',
  'tokenUrl',
  'revokeUrl',
] as const;

export type RequiredOption = (typeof REQUIRED_OPTIONS)[number];
