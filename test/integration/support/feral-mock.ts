import { createHash, randomUUID } from 'node:crypto';

/**
 * A stand-in for feral: the feral-authentication app's `/authorize` page, and
 * feral-authentication-service's `/token` endpoint, served through a `fetch`
 * that the client is given.
 *
 * It checks each request as the real service does. The URLs, the parameter
 * names, the error codes and the S256 rule are re-declared here rather than
 * taken from src/, so a change in what the client sends breaks a test instead
 * of silently agreeing with it.
 */
export const AUTHORIZE_URL = 'http://feral.test/auth/authorize';
export const TOKEN_URL = 'http://feral.test/api/feral-authentication-service/v0/token';
export const TOKEN_LIFETIME_SECONDS = 3600;

const CHALLENGE_PATTERN = /^[A-Za-z0-9_-]{43}$/;
const TOKEN_FIELDS = ['grant_type', 'code', 'code_verifier', 'client_id', 'redirect_uri'] as const;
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
 * How feral fails:
 * - `unreachable`: the request never arrives.
 * - `server error`: it answers 503.
 * - `no token`: it answers 200 with no token in the body.
 */
export type Outage = 'unreachable' | 'server error' | 'no token';

interface IssuedCode {
  applicationId: string;
  redirectUri: string;
  challenge: string;
  accessToken: string;
  used: boolean;
  expired: boolean;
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
  goDown(outage: Outage): void;
  comeBackUp(): void;
  tokenRequestCount(): number;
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
  let outage: Outage | undefined;
  let tokenRequests = 0;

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

    return json(200, {
      access_token: issued.accessToken,
      token_type: 'Bearer',
      expires_in: TOKEN_LIFETIME_SECONDS,
    });
  }

  const mockFetch: typeof fetch = (input, init) => {
    const url = requestUrl(input);
    const method = init?.method ?? 'GET';

    if (url !== TOKEN_URL || method !== 'POST') {
      return Promise.resolve(json(404, { errors: [`no route for ${method} ${url}`] }));
    }
    tokenRequests += 1;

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
    const body = typeof init?.body === 'string' ? init.body : '';
    return Promise.resolve(redeem(new URLSearchParams(body)));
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
      const code = new URLSearchParams(answer.search).get('code');
      const issued = codes.get(code ?? '');
      if (issued === undefined) {
        throw new Error('the feral mock issued no code for that answer');
      }
      issued.expired = true;
    },

    goDown(next: Outage): void {
      outage = next;
    },

    comeBackUp(): void {
      outage = undefined;
    },

    tokenRequestCount: () => tokenRequests,

    reset(): void {
      applications.clear();
      codes.clear();
      outage = undefined;
      tokenRequests = 0;
    },
  };
}
