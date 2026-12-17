import { PkceSignOnError } from './errors';
import { challengeFor, createState, createVerifier } from './pkce';
import { rememberRequest, takeVerifier } from './sign-on-request';
import type { SignOnStorage } from './sign-on-request';

export interface PkceClientOptions {
  /** The application's id in feral: the OAuth `client_id`. */
  applicationId: string;
  /** The application's registered redirect URI. feral compares it by exact string. */
  redirectUri: string;
  /** The URL of the `/authorize` page of the feral-authentication app. */
  authorizeUrl: string;
  /** The URL of feral-authentication-service's `/token` endpoint. */
  tokenUrl: string;
  /** Where the request is kept during the round trip. Default: `sessionStorage`. */
  storage?: SignOnStorage;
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
   *
   * @throws PkceSignOnError
   */
  completeSignOn(search: string | URLSearchParams): Promise<SignOnResult>;
}

const REQUIRED_OPTIONS = ['applicationId', 'redirectUri', 'authorizeUrl', 'tokenUrl'] as const;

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

  const { applicationId, redirectUri, authorizeUrl, tokenUrl } = options;
  const storage = (): SignOnStorage => options.storage ?? defaultStorage();
  const fetchToken = options.fetch ?? defaultFetch;
  const navigate = options.navigate ?? defaultNavigate;

  async function redeem(code: string, verifier: string): Promise<SignOnResult> {
    const form = new URLSearchParams({
      grant_type: 'authorization_code',
      code,
      code_verifier: verifier,
      client_id: applicationId,
      redirect_uri: redirectUri,
    });

    let response: Response;
    try {
      response = await fetchToken(tokenUrl, {
        method: 'POST',
        headers: { 'content-type': 'application/x-www-form-urlencoded' },
        body: form.toString(),
      });
    } catch (cause) {
      throw new PkceSignOnError('unavailable', 'feral could not be reached', { cause });
    }

    const body = await readBody(response);
    const error = stringOrUndefined(body?.error);

    if (response.status === 400 && error !== undefined) {
      const description = stringOrUndefined(body?.error_description);
      throw new PkceSignOnError('rejected', `feral refused the code: ${error}`, {
        error,
        description,
      });
    }
    if (!response.ok) {
      throw new PkceSignOnError('unavailable', `feral answered ${response.status}`);
    }

    const accessToken = body?.access_token;
    const expiresIn = body?.expires_in;
    if (typeof accessToken !== 'string' || typeof expiresIn !== 'number') {
      throw new PkceSignOnError('unavailable', 'feral answered without a token');
    }

    return { accessToken, expiresIn };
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
  };
}
