// The PKCE values (RFC 7636): a secret verifier that only the browser tab
// knows, and the challenge that feral sees in its place.

// 43 to 128 unreserved characters (RFC 7636, section 4.1)
const VERIFIER_PATTERN = /^[A-Za-z0-9\-._~]{43,128}$/;

function base64url(bytes: Uint8Array): string {
  let binary = '';
  for (const byte of bytes) {
    binary += String.fromCharCode(byte);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

const randomBase64url = (byteCount: number): string =>
  base64url(crypto.getRandomValues(new Uint8Array(byteCount)));

/** A new verifier: 32 random bytes, as 43 base64url characters, the shortest RFC 7636 allows. */
export function createVerifier(): string {
  return randomBase64url(32);
}

/** A new state: 16 random bytes, as 22 base64url characters. */
export function createState(): string {
  return randomBase64url(16);
}

/**
 * The S256 challenge for a verifier: BASE64URL(SHA-256(verifier)).
 *
 * @throws TypeError if the verifier is not 43 to 128 unreserved characters.
 */
export async function challengeFor(verifier: string): Promise<string> {
  if (!VERIFIER_PATTERN.test(verifier)) {
    throw new TypeError('A PKCE verifier must be 43 to 128 unreserved characters (RFC 7636)');
  }
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier));
  return base64url(new Uint8Array(digest));
}
