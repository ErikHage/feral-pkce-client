import { createHash, randomUUID } from 'node:crypto';

/**
 * A stand-in for feral: the feral-authentication app's `/authorize` page, and
 * feral-authentication-service's `/token` and `/revoke` endpoints, served
 * through a `fetch` that the client is given.
 *
 * It checks each request as the real service does. The URLs, the parameter
 * names, the error codes and the S256 rule are re-declared here rather than
 * taken from src/, so a change in what the client sends breaks a test instead
 * of silently agreeing with it.
 */
export const AUTHORIZE_URL = 'http://feral.test/auth/authorize';
export const TOKEN_URL = 'http://feral.test/api/feral-authentication-service/v0/token';
export const REVOKE_URL = 'http://feral.test/api/feral-authentication-service/v0/revoke';
// A PKCE client's access token, as feral-authentication-service's default
export const TOKEN_LIFETIME_SECONDS = 900;

const CHALLENGE_PATTERN = /^[A-Za-z0-9_-]{43}$/;
const TOKEN_FIELDS = ['grant_type', 'code', 'code_verifier', 'client_id', 'redirect_uri'] as const;
const REFRESH_FIELDS = ['grant_type', 'refresh_token', 'client_id'] as const;
const REVOKE_FIELDS = ['token', 'client_id'] as const;
const AUTHORIZE_FIELDS = [
  'response_type',
  'client_id',
  'redirect_uri',
  'code_challenge',
  'code_challenge_method',
  'state',
] as const;

export interface MockApplication {
  applicationId: string;
  applicationName: string;
  redirectUri: string;
}

/** Where feral sent the browser back to, and what came with it. */
export interface Answer {
  /** The query string of the redirect, as `location.search` has it. */
  search: string;
  /** The token that the answer's code redeems for, if it has a code. */
  accessToken: string | undefined;
  /** The OAuth error, if feral refused. */
  error: string | undefined;
  description: string | undefined;
}

/**
 * How feral fails, at `/token` and `/revoke`:
 * - `unreachable`: the request never arrives.
 * - `server error`: it answers 503.
 * - `no token`: it answers 200 with no token in the body.
 * - `no refresh token`: it answers 200 with an access token alone.
 */
export type Outage = 'unreachable' | 'server error' | 'no token' | 'no refresh token';

interface IssuedCode {
  applicationId: string;
  redirectUri: string;
  challenge: string;
  accessToken: string;
  used: boolean;
  expired: boolean;
  /** The sign-in the code started, once it was redeemed. */
  chainId?: string;
}

/** One sign-in: the tokens issued from one code, and from refreshing them. */
interface Chain {
  applicationId: string;
  ended: boolean;
  latestAccessToken: string;
}

interface IssuedRefreshToken {
  chainId: string;
  used: boolean;
}

interface AuthorizeRequest {
  application: MockApplication;
  redirectUri: string;
  challenge: string;
  state: string;
}

export interface FeralMock {
  /** What the client is given in place of the global fetch. */
  fetch: typeof fetch;
  addApplication(applicationName: string): MockApplication;
  /** What feral would refuse in this `/authorize` URL, in words. Empty when it would accept it. */
  problemsWithAuthorizeUrl(url: string): string[];
  /** Issues a code for a valid `/authorize` URL, and sends the browser back with it. */
  approve(url: string): Answer;
  /** Sends the browser back with an OAuth error, as feral does for a user with no access. */
  refuse(url: string, error: string): Answer;
  /** Sends the browser back with the state and nothing else. */
  answerWithoutCode(url: string): Answer;
  expireCode(answer: Answer): void;
  /** Ends the sign-in that the answer's code started, as suspending the user does. */
  endSignIn(answer: Answer): void;
  /** Whether the sign-in that the answer's code started has ended. */
  signInEnded(answer: Answer): boolean;
  /** The access token feral last issued in the sign-in that the answer's code started. */
  latestAccessToken(answer: Answer): string;
  goDown(outage: Outage): void;
  comeBackUp(): void;
  /** Requests to `/token`, for either grant. */
  tokenRequestCount(): number;
  revokeRequestCount(): number;
  reset(): void;
}

const json = (status: number, body: unknown): Response =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json', 'cache-control': 'no-store' },
  });

const oauthError = (error: string, description: string): Response =>
  json(400, { error, error_description: description });

const requestUrl = (input: Parameters<typeof fetch>[0]): string =>
  typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;

const s256 = (verifier: string): string =>
  createHash('sha256').update(verifier, 'ascii').digest('base64url');

export function createFeralMock(): FeralMock {
  const applications = new Map<string, MockApplication>();
  const codes = new Map<string, IssuedCode>();
  const chains = new Map<string, Chain>();
  const refreshTokens = new Map<string, IssuedRefreshToken>();
  let outage: Outage | undefined;
  let tokenRequests = 0;
  let revokeRequests = 0;

  function readAuthorizeUrl(url: string): { problems: string[]; request?: AuthorizeRequest } {
    const problems: string[] = [];
    const parsed = new URL(url);
    const query = parsed.searchParams;

    if (`${parsed.origin}${parsed.pathname}` !== AUTHORIZE_URL) {
      problems.push(`went to ${parsed.origin}${parsed.pathname}, not ${AUTHORIZE_URL}`);
    }
    for (const name of AUTHORIZE_FIELDS) {
      if (query.getAll(name).length !== 1) {
        problems.push(`${name} must be there once`);
      }
    }
    if (query.has('code_verifier')) {
      problems.push('carries the code_verifier, which must never leave the tab');
    }
    if (query.get('response_type') !== 'code') {
      problems.push('response_type must be code');
    }
    if (query.get('code_challenge_method') !== 'S256') {
      problems.push('code_challenge_method must be S256');
    }

    const challenge = query.get('code_challenge') ?? '';
    if (!CHALLENGE_PATTERN.test(challenge)) {
      problems.push('code_challenge must be 43 base64url characters');
    }

    const application = applications.get(query.get('client_id') ?? '');
    if (application === undefined) {
      problems.push(`client_id ${query.get('client_id')} names no application`);
    } else if (query.get('redirect_uri') !== application.redirectUri) {
      problems.push(`redirect_uri is not ${application.redirectUri}, the registered one`);
    }

    const state = query.get('state') ?? '';
    if (problems.length > 0 || application === undefined) {
      return { problems };
    }
    return {
      problems,
      request: { application, redirectUri: application.redirectUri, challenge, state },
    };
  }

  function validRequest(url: string): AuthorizeRequest {
    const { problems, request } = readAuthorizeUrl(url);
    if (request === undefined) {
      throw new Error(`feral would refuse this /authorize request: ${problems.join('; ')}`);
    }
    return request;
  }

  const answerTo = (
    request: AuthorizeRequest,
    fields: Record<string, string>,
  ): Pick<Answer, 'search'> => {
    const back = new URL(request.redirectUri);
    for (const [name, value] of Object.entries(fields)) {
      back.searchParams.set(name, value);
    }
    back.searchParams.set('state', request.state);
    return { search: back.search };
  };

  /** A new access token and refresh token in the chain, as feral's reply. */
  function issueTokens(chainId: string, chain: Chain, accessToken: string): Response {
    const refreshToken = `refresh-token-${randomUUID()}`;
    refreshTokens.set(refreshToken, { chainId, used: false });
    chain.latestAccessToken = accessToken;

    if (outage === 'no refresh token') {
      return json(200, {
        access_token: accessToken,
        token_type: 'Bearer',
        expires_in: TOKEN_LIFETIME_SECONDS,
      });
    }
    return json(200, {
      access_token: accessToken,
      token_type: 'Bearer',
      expires_in: TOKEN_LIFETIME_SECONDS,
      refresh_token: refreshToken,
    });
  }

  function codeOf(answer: Answer): IssuedCode {
    const issued = codes.get(new URLSearchParams(answer.search).get('code') ?? '');
    if (issued === undefined) {
      throw new Error('the feral mock issued no code for that answer');
    }
    return issued;
  }

  function chainOf(answer: Answer): Chain {
    const chain = chains.get(codeOf(answer).chainId ?? '');
    if (chain === undefined) {
      throw new Error("the answer's code was never redeemed -- complete the sign-on with it first");
    }
    return chain;
  }

  // As feral-authentication-service: every failure is invalid_grant, and a
  // used token presented again ends its whole sign-in
  function refresh(body: URLSearchParams): Response {
    for (const name of REFRESH_FIELDS) {
      if (body.getAll(name).length !== 1) {
        return oauthError('invalid_request', `${name} is required, once`);
      }
    }

    const issued = refreshTokens.get(body.get('refresh_token') ?? '');
    const chain = chains.get(issued?.chainId ?? '');
    if (issued === undefined || chain === undefined || chain.ended) {
      return oauthError('invalid_grant', 'the refresh token is unknown, or its sign-in ended');
    }
    if (body.get('client_id') !== chain.applicationId) {
      return oauthError('invalid_grant', 'client_id is not the client the token was issued to');
    }
    if (issued.used) {
      chain.ended = true;
      return oauthError('invalid_grant', 'the refresh token was used before');
    }

    issued.used = true;
    return issueTokens(issued.chainId, chain, `actor-token-${randomUUID()}`);
  }

  function revoke(body: URLSearchParams): Response {
    for (const name of REVOKE_FIELDS) {
      if (body.getAll(name).length !== 1) {
        return oauthError('invalid_request', `${name} is required, once`);
      }
    }

    const chain = chains.get(refreshTokens.get(body.get('token') ?? '')?.chainId ?? '');
    if (chain !== undefined && chain.applicationId === body.get('client_id')) {
      chain.ended = true;
    }
    return new Response(null, { status: 200, headers: { 'cache-control': 'no-store' } });
  }

  function redeem(body: URLSearchParams): Response {
    for (const name of TOKEN_FIELDS) {
      if (body.getAll(name).length !== 1) {
        return oauthError('invalid_request', `${name} is required, once`);
      }
    }
    if (body.get('grant_type') !== 'authorization_code') {
      return oauthError('unsupported_grant_type', 'grant_type must be authorization_code');
    }

    const issued = codes.get(body.get('code') ?? '');
    if (issued === undefined || issued.used || issued.expired) {
      return oauthError('invalid_grant', 'the code is unknown, used or expired');
    }
    // The first attempt uses the code, even when it fails
    issued.used = true;

    if (body.get('client_id') !== issued.applicationId) {
      return oauthError('invalid_grant', 'client_id is not the client the code was issued to');
    }
    if (body.get('redirect_uri') !== issued.redirectUri) {
      return oauthError('invalid_grant', 'redirect_uri is not the one the code was issued for');
    }
    if (s256(body.get('code_verifier') ?? '') !== issued.challenge) {
      return oauthError('invalid_grant', 'code_verifier does not match the code_challenge');
    }

    const chainId = randomUUID();
    const chain = { applicationId: issued.applicationId, ended: false, latestAccessToken: '' };
    chains.set(chainId, chain);
    issued.chainId = chainId;
    return issueTokens(chainId, chain, issued.accessToken);
  }

  const mockFetch: typeof fetch = (input, init) => {
    const url = requestUrl(input);
    const method = init?.method ?? 'GET';

    if ((url !== TOKEN_URL && url !== REVOKE_URL) || method !== 'POST') {
      return Promise.resolve(json(404, { errors: [`no route for ${method} ${url}`] }));
    }
    if (url === TOKEN_URL) {
      tokenRequests += 1;
    } else {
      revokeRequests += 1;
    }

    if (outage === 'unreachable') {
      return Promise.reject(new TypeError('fetch failed'));
    }
    if (outage === 'server error') {
      return Promise.resolve(json(503, { errors: [{ message: 'Something went wrong!' }] }));
    }
    if (outage === 'no token') {
      return Promise.resolve(json(200, {}));
    }

    const contentType = new Headers(init?.headers).get('content-type') ?? '';
    if (!contentType.startsWith('application/x-www-form-urlencoded')) {
      return Promise.resolve(
        oauthError('invalid_request', 'the body must be application/x-www-form-urlencoded'),
      );
    }
    const body = new URLSearchParams(typeof init?.body === 'string' ? init.body : '');
    if (url === REVOKE_URL) {
      return Promise.resolve(revoke(body));
    }
    if (body.get('grant_type') === 'refresh_token') {
      return Promise.resolve(refresh(body));
    }
    return Promise.resolve(redeem(body));
  };

  return {
    fetch: mockFetch,

    addApplication(applicationName: string): MockApplication {
      const application = {
        applicationId: randomUUID(),
        applicationName,
        redirectUri: `http://${applicationName}.test/apps/${applicationName}/callback`,
      };
      applications.set(application.applicationId, application);
      return application;
    },

    problemsWithAuthorizeUrl: (url) => readAuthorizeUrl(url).problems,

    approve(url: string): Answer {
      const request = validRequest(url);
      const code = randomUUID();
      const accessToken = `actor-token-${randomUUID()}`;
      codes.set(code, {
        applicationId: request.application.applicationId,
        redirectUri: request.redirectUri,
        challenge: request.challenge,
        accessToken,
        used: false,
        expired: false,
      });
      return {
        ...answerTo(request, { code }),
        accessToken,
        error: undefined,
        description: undefined,
      };
    },

    refuse(url: string, error: string): Answer {
      const description = `feral refused with ${error}`;
      return {
        ...answerTo(validRequest(url), { error, error_description: description }),
        accessToken: undefined,
        error,
        description,
      };
    },

    answerWithoutCode(url: string): Answer {
      return {
        ...answerTo(validRequest(url), {}),
        accessToken: undefined,
        error: undefined,
        description: undefined,
      };
    },

    expireCode(answer: Answer): void {
      codeOf(answer).expired = true;
    },

    endSignIn(answer: Answer): void {
      chainOf(answer).ended = true;
    },

    signInEnded: (answer) => chainOf(answer).ended,

    latestAccessToken: (answer) => chainOf(answer).latestAccessToken,

    goDown(next: Outage): void {
      outage = next;
    },

    comeBackUp(): void {
      outage = undefined;
    },

    tokenRequestCount: () => tokenRequests,
    revokeRequestCount: () => revokeRequests,

    reset(): void {
      applications.clear();
      codes.clear();
      chains.clear();
      refreshTokens.clear();
      outage = undefined;
      tokenRequests = 0;
      revokeRequests = 0;
    },
  };
}
