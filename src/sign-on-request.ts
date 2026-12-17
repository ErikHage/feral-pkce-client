/** The part of the Web Storage API that the client uses. `sessionStorage` is one. */
export interface SignOnStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

const REQUEST_KEY = '@feral-auth/pkce-client:sign-on-request';

interface SignOnRequest {
  verifier: string;
  state: string;
}

export function rememberRequest(storage: SignOnStorage, request: SignOnRequest): void {
  storage.setItem(REQUEST_KEY, JSON.stringify(request));
}

function readRequest(storage: SignOnStorage): Partial<SignOnRequest> | undefined {
  try {
    const stored: unknown = JSON.parse(storage.getItem(REQUEST_KEY) ?? 'null');
    return typeof stored === 'object' && stored !== null ? stored : undefined;
  } catch {
    // Something else wrote the key: there is no request
    return undefined;
  }
}

/**
 * The verifier of the request this tab made, only when `state` is the state it sent. The request
 * is removed as it is read, match or not, so a code cannot be redeemed with it twice.
 */
export function takeVerifier(storage: SignOnStorage, state: string | null): string | undefined {
  const request = readRequest(storage);
  storage.removeItem(REQUEST_KEY);

  if (
    state === null ||
    typeof request?.verifier !== 'string' ||
    typeof request.state !== 'string' ||
    request.state !== state
  ) {
    return undefined;
  }
  return request.verifier;
}
