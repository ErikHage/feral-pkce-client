import type { SignOnStorage } from './sign-on-request';

/**
 * Where the client keeps its tokens between visits: the part of the Web Storage API it uses.
 * `localStorage` is one.
 */
export type TokenStorage = SignOnStorage;

/** The tokens of one sign-in, as kept. */
export interface KeptTokens {
  accessToken: string;
  refreshToken: string;
  /** When the access token expires, in milliseconds since the epoch. */
  expiresAt: number;
}

// Per application: every app on an origin shares its localStorage
const tokensKey = (applicationId: string): string =>
  `@feral-auth/pkce-client:tokens:${applicationId}`;

export function keepTokens(storage: TokenStorage, applicationId: string, tokens: KeptTokens): void {
  storage.setItem(tokensKey(applicationId), JSON.stringify(tokens));
}

export function forgetTokens(storage: TokenStorage, applicationId: string): void {
  storage.removeItem(tokensKey(applicationId));
}

/** The kept tokens, or undefined. Anything unreadable is removed, and counts as none. */
export function readTokens(storage: TokenStorage, applicationId: string): KeptTokens | undefined {
  const raw = storage.getItem(tokensKey(applicationId));
  if (raw === null) {
    return undefined;
  }

  let kept: unknown;
  try {
    kept = JSON.parse(raw);
  } catch {
    kept = undefined;
  }

  const tokens = kept as Partial<KeptTokens> | undefined;
  if (
    typeof tokens?.accessToken === 'string' &&
    typeof tokens.refreshToken === 'string' &&
    typeof tokens.expiresAt === 'number'
  ) {
    return tokens as KeptTokens;
  }

  forgetTokens(storage, applicationId);
  return undefined;
}

/** The lock the tabs of one application take turns with, around a refresh or a sign-out. */
export const lockName = (applicationId: string): string =>
  `@feral-auth/pkce-client:tokens:${applicationId}`;
