import { PkceSignOnError } from './errors';
import { challengeFor, createState, createVerifier } from './pkce';
import { rememberRequest, takeVerifier } from './sign-on-request';
import type { SignOnStorage } from './sign-on-request';
import { forgetTokens, keepTokens, lockName, readTokens } from './tokens';
import type { KeptTokens, TokenStorage } from './tokens';

export interface PkceClientOptions {
  /** The application's id in feral: the OAuth `client_id`. */
  applicationId: string;
  /** The application's registered redirect URI. feral compares it by exact string. */
  redirectUri: string;
  /** The URL of the `/authorize` page of the feral-authentication app. */
  authorizeUrl: string;
  /** The URL of feral-authentication-service's `/token` endpoint. */
  tokenUrl: string;
  /** The URL of feral-authentication-service's `/revoke` endpoint. */
  revokeUrl: string;
  /** Where the request is kept during the round trip. Default: `sessionStorage`. */
  storage?: SignOnStorage;
  /** Where the tokens are kept between visits. Default: `localStorage`. */
  tokenStorage?: TokenStorage;
  /** Default: the global `fetch`. */
  fetch?: typeof fetch;
  /** Sends the browser to a URL. Default: `location.assign`. */
  navigate?: (url: string) => void;
}

export interface SignOnResult {
  /** An actor token from feral, for the `x-feral-auth-token` header. */
  accessToken: string;
  /** The token's lifetime, in seconds. */
  expiresIn: number;
}

export interface PkceClient {
  /** Keeps a new request in storage, and sends the browser to feral's `/authorize`. */
  startSignOn(): Promise<void>;
  /**
   * Completes the sign-on from the query string that feral sent the browser back with, such as
   * `location.search`. The request is removed from storage, so each answer works one time only.
   * The tokens are kept in the token storage, for `getAccessToken`.
   *
   * @throws PkceSignOnError
   */
  completeSignOn(search: string | URLSearchParams): Promise<SignOnResult>;
  /**
   * The access token to send now, refreshed first when it expires within a minute. `null` when
   * the user must sign on: there are no tokens, or feral ended the sign-in.
   *
   * @throws PkceSignOnError `unavailable`, when the token has expired and feral can't refresh
   * it now. The tokens are kept, so a later call can try again.
   */
  getAccessToken(): Promise<string | null>;
  /** Forgets the tokens, and asks feral to end the sign-in. Never rejects. */
  signOut(): Promise<void>;
}

const REQUIRED_OPTIONS = [
  'applicationId',
  'redirectUri',
  'authorizeUrl',
  'tokenUrl',
  'revokeUrl',
] as const;

// An access token this close to its expiry is refreshed first, so it can't expire on the way
const REFRESH_MARGIN_MS = 60_000;

function checkOptions(options: PkceClientOptions): void {
  for (const name of REQUIRED_OPTIONS) {
    const value: unknown = options[name];
    if (typeof value !== 'string' || value === '') {
      throw new TypeError(`createPkceClient needs ${name}, as a string that is not empty`);
    }
  }
}

function defaultStorage(): SignOnStorage {
  if (typeof sessionStorage === 'undefined') {
    throw new TypeError('There is no sessionStorage here. Give createPkceClient a storage');
  }
  return sessionStorage;
}

function defaultTokenStorage(): TokenStorage {
  if (typeof localStorage === 'undefined') {
    throw new TypeError('There is no localStorage here. Give createPkceClient a tokenStorage');
  }
  return localStorage;
}

// The work under each name in this page, for when there are no Web Locks
const pageLocks = new Map<string, Promise<unknown>>();

/**
 * Runs `work` while no other tab of this origin runs work under the same name. Without the Web
 * Locks API, as in an old browser or Node 22, the calls in this page still take turns; other tabs
 * don't wait for them.
 */
async function withLock<T>(name: string, work: () => Promise<T>): Promise<T> {
  const locks = globalThis.navigator?.locks;
  if (locks !== undefined) {
    return locks.request(name, work);
  }

  const run = (pageLocks.get(name) ?? Promise.resolve()).then(work);
  const settled = run.catch(() => undefined);
  pageLocks.set(name, settled);
  try {
    return await run;
  } finally {
    if (pageLocks.get(name) === settled) {
      pageLocks.delete(name);
    }
  }
}

const FORM_HEADERS = { 'content-type': 'application/x-www-form-urlencoded' };

const defaultFetch: typeof fetch = (input, init) => globalThis.fetch(input, init);

const defaultNavigate = (url: string): void => {
  globalThis.location.assign(url);
};

async function readBody(response: Response): Promise<Record<string, unknown> | undefined> {
  try {
    const body: unknown = await response.json();
    return typeof body === 'object' && body !== null
      ? (body as Record<string, unknown>)
      : undefined;
  } catch {
    return undefined;
  }
}

const stringOrUndefined = (value: unknown): string | undefined =>
  typeof value === 'string' ? value : undefined;

export function createPkceClient(options: PkceClientOptions): PkceClient {
  checkOptions(options);

  const { applicationId, redirectUri, authorizeUrl, tokenUrl, revokeUrl } = options;
  const storage = (): SignOnStorage => options.storage ?? defaultStorage();
  const tokenStorage = (): TokenStorage => options.tokenStorage ?? defaultTokenStorage();
  const fetchFromFeral = options.fetch ?? defaultFetch;
  const navigate = options.navigate ?? defaultNavigate;

  /**
   * Asks `/token` for tokens with `form`, and keeps them. `what` names the grant in the
   * rejection's message: "the code", "the refresh token".
   */
  async function requestTokens(
    form: URLSearchParams,
    what: string,
  ): Promise<KeptTokens & { expiresIn: number }> {
    let response: Response;
    try {
      response = await fetchFromFeral(tokenUrl, {
        method: 'POST',
        headers: FORM_HEADERS,
        body: form.toString(),
      });
    } catch (cause) {
      throw new PkceSignOnError('unavailable', 'feral could not be reached', { cause });
    }

    const body = await readBody(response);
    const error = stringOrUndefined(body?.error);

    if (response.status === 400 && error !== undefined) {
      const description = stringOrUndefined(body?.error_description);
      throw new PkceSignOnError('rejected', `feral refused ${what}: ${error}`, {
        error,
        description,
      });
    }
    if (!response.ok) {
      throw new PkceSignOnError('unavailable', `feral answered ${response.status}`);
    }

    const accessToken = body?.access_token;
    const refreshToken = body?.refresh_token;
    const expiresIn = body?.expires_in;
    if (
      typeof accessToken !== 'string' ||
      typeof refreshToken !== 'string' ||
      typeof expiresIn !== 'number'
    ) {
      throw new PkceSignOnError('unavailable', 'feral answered without its tokens');
    }

    const tokens = { accessToken, refreshToken, expiresAt: Date.now() + expiresIn * 1000 };
    keepTokens(tokenStorage(), applicationId, tokens);
    return { ...tokens, expiresIn };
  }

  async function redeem(code: string, verifier: string): Promise<SignOnResult> {
    const form = new URLSearchParams({
      grant_type: 'authorization_code',
      code,
      code_verifier: verifier,
      client_id: applicationId,
      redirect_uri: redirectUri,
    });

    // Under the lock, so a refresh in another tab can't keep the replaced tokens again
    return withLock(lockName(applicationId), async () => {
      const replaced = readTokens(tokenStorage(), applicationId);
      const { accessToken, expiresIn } = await requestTokens(form, 'the code');
      // Only once the new sign-in is kept: feral would keep the replaced one
      // alive for weeks, with nothing left in the browser to end it
      if (replaced !== undefined) {
        await revoke(replaced.refreshToken);
      }
      return { accessToken, expiresIn };
    });
  }

  const isFresh = (tokens: KeptTokens): boolean =>
    tokens.expiresAt - Date.now() > REFRESH_MARGIN_MS;

  /** Run under the lock. Another tab may have refreshed while this one waited for it. */
  async function refresh(): Promise<string | null> {
    const tokens = readTokens(tokenStorage(), applicationId);
    if (tokens === undefined) {
      return null;
    }
    if (isFresh(tokens)) {
      return tokens.accessToken;
    }

    const form = new URLSearchParams({
      grant_type: 'refresh_token',
      refresh_token: tokens.refreshToken,
      client_id: applicationId,
    });

    try {
      return (await requestTokens(form, 'the refresh token')).accessToken;
    } catch (error) {
      // feral ended the sign-in. No retry: a second try with the token is a reuse
      if (error instanceof PkceSignOnError && error.reason === 'rejected') {
        forgetTokens(tokenStorage(), applicationId);
        return null;
      }
      // Not expired yet: it still works, and the next call refreshes
      if (tokens.expiresAt > Date.now()) {
        return tokens.accessToken;
      }
      throw error;
    }
  }

  async function revoke(refreshToken: string): Promise<void> {
    try {
      await fetchFromFeral(revokeUrl, {
        method: 'POST',
        headers: FORM_HEADERS,
        body: new URLSearchParams({
          token: refreshToken,
          token_type_hint: 'refresh_token',
          client_id: applicationId,
        }).toString(),
      });
    } catch {
      // The tokens are forgotten, and the chain expires on its own
    }
  }

  return {
    async startSignOn(): Promise<void> {
      const verifier = createVerifier();
      const state = createState();
      const query = new URLSearchParams({
        response_type: 'code',
        client_id: applicationId,
        redirect_uri: redirectUri,
        code_challenge: await challengeFor(verifier),
        code_challenge_method: 'S256',
        state,
      });

      rememberRequest(storage(), { verifier, state });
      navigate(`${authorizeUrl}${authorizeUrl.includes('?') ? '&' : '?'}${query.toString()}`);
    },

    async completeSignOn(search: string | URLSearchParams): Promise<SignOnResult> {
      const answer = typeof search === 'string' ? new URLSearchParams(search) : search;
      // Taken first, whatever the answer, so the request can't be used again.
      // An answer, an error included, counts only if its state is this tab's
      const verifier = takeVerifier(storage(), answer.get('state'));

      if (verifier === undefined) {
        throw new PkceSignOnError(
          'unknown_request',
          'This answer is not for a sign-on that this tab started',
        );
      }

      const error = answer.get('error');
      if (error !== null) {
        const description = answer.get('error_description') ?? undefined;
        throw new PkceSignOnError('refused', `feral refused the sign-on: ${error}`, {
          error,
          description,
        });
      }

      const code = answer.get('code');
      if (code === null || code === '') {
        throw new PkceSignOnError('no_code', "feral's answer has no code");
      }

      return redeem(code, verifier);
    },

    async getAccessToken(): Promise<string | null> {
      const tokens = readTokens(tokenStorage(), applicationId);
      if (tokens === undefined) {
        return null;
      }
      if (isFresh(tokens)) {
        return tokens.accessToken;
      }
      return withLock(lockName(applicationId), refresh);
    },

    async signOut(): Promise<void> {
      // Under the lock, so a refresh in another tab can't keep tokens again after this
      await withLock(lockName(applicationId), async () => {
        const tokens = readTokens(tokenStorage(), applicationId);
        forgetTokens(tokenStorage(), applicationId);
        if (tokens !== undefined) {
          await revoke(tokens.refreshToken);
        }
      });
    },
  };
}
