# @feral-auth/pkce-client

Sign a browser app on through feral-authentication, with the OAuth 2.1 authorization code flow
and PKCE (RFC 7636).

The client keeps a secret verifier in the tab's `sessionStorage`, and sends the tab to the
`/authorize` page of the feral-authentication app with the verifier's S256 challenge. feral
signs the user in, and sends the tab back to the app's redirect URI with a code. The client
then redeems the code at feral-authentication-service's `/token`, with the verifier, for an
access token and a refresh token, and keeps both in `localStorage`. The access token is an actor
token for the `x-feral-auth-token` header. It lasts 15 minutes, and the client refreshes it.

The package has no runtime dependencies. It uses Web Crypto, `fetch`, `sessionStorage`,
`localStorage` and the Web Locks API, which every current browser has on `localhost` and over
HTTPS.

## Install

```sh
npm install --save-exact @feral-auth/pkce-client
```

The package is ESM only.

## Before you use it

The application must have a redirect URI in feral. Set it in the feral-authentication app's
admin, or with `PUT /applications/:applicationId`. Without one, feral's `/authorize` page shows
that the application can't sign the user in.

feral compares the redirect URI by exact string. Give the client the same string, from your
configuration. Do not make it from `location`.

## Use

Create one client:

```ts
import { createPkceClient } from '@feral-auth/pkce-client';

const pkce = createPkceClient({
  applicationId: '<the application id in feral>',
  redirectUri: 'https://app.example/apps/my-app/callback',
  authorizeUrl: 'https://auth.example/auth/authorize',
  tokenUrl: 'https://auth.example/api/feral-authentication-service/v0/token',
  revokeUrl: 'https://auth.example/api/feral-authentication-service/v0/revoke',
});
```

To sign on, for example from a "Sign on" button:

```ts
await pkce.startSignOn();
```

The tab goes to feral. When it comes back to the redirect URI, complete the sign-on on that
page:

```ts
import { PkceSignOnError } from '@feral-auth/pkce-client';

try {
  await pkce.completeSignOn(location.search);
  // Signed on: the client keeps the tokens
} catch (error) {
  if (error instanceof PkceSignOnError) {
    // Show error.reason, and a button that calls startSignOn again
  }
}
```

Replace the callback page in the history after the sign-on, for example with
`router.replace`, so that Back does not go to a used code.

`completeSignOn` also resolves to `{ accessToken, expiresIn }`, but don't keep the access token
yourself: get it from `getAccessToken` for each request.

### Sending the access token

Before each request to the app's backend:

```ts
const accessToken = await pkce.getAccessToken();
if (accessToken === null) {
  // The user must sign on: show the sign-on page
} else {
  // Send accessToken in the x-feral-auth-token header
}
```

`getAccessToken` gives the kept access token. When the token expires within a minute, it first
refreshes it at `/token`, and keeps the new tokens. It resolves to `null` when there are no
tokens, or feral refused the refresh: the sign-in ended (see below). It then forgets the tokens.

When feral can't be reached, or answers with a server error, `getAccessToken` gives the kept
token while it still works. Once it has expired, `getAccessToken` rejects with a
`PkceSignOnError` whose `reason` is `unavailable`, and keeps the tokens, so a later call can try
again.

A backend that answers 401 for a token that `getAccessToken` gave means that feral ended the
sign-in before the token expired. Treat it as signed out: call `signOut`, and show the sign-on
page.

### Signing out

```ts
await pkce.signOut();
```

`signOut` forgets the tokens, then asks feral's `/revoke` to end the sign-in. It never rejects:
when feral can't be reached, the tokens are forgotten anyway, and the sign-in expires on its own.

### How long a sign-in lasts

feral decides, and these are its defaults:

- The access token lasts 15 minutes.
- A refresh token that is not used expires after 14 days. Each refresh gets a new one.
- A sign-in lasts 30 days, however often it is refreshed. The user then signs on again.

feral also ends a sign-in when the user signs out, is suspended, loses access to the
application, or has their password reset by an admin, and when a refresh token is used twice.

### Options

| Option          | Required | Use                                                                 |
| --------------- | -------- | ------------------------------------------------------------------- |
| `applicationId` | yes      | The application's id in feral: the OAuth `client_id`.               |
| `redirectUri`   | yes      | The application's registered redirect URI, character for character. |
| `authorizeUrl`  | yes      | The `/authorize` page of the feral-authentication app.              |
| `tokenUrl`      | yes      | The `/token` endpoint of feral-authentication-service.              |
| `revokeUrl`     | yes      | The `/revoke` endpoint of feral-authentication-service.             |
| `storage`       | no       | Where the request is kept. Default: `sessionStorage`.               |
| `tokenStorage`  | no       | Where the tokens are kept. Default: `localStorage`.                 |
| `fetch`         | no       | Default: the global `fetch`.                                        |
| `navigate`      | no       | Sends the tab to a URL. Default: `location.assign`.                 |

Without a required option, `createPkceClient` throws a `TypeError` that names it.

## How it keeps a sign-on safe

- **The verifier stays in the tab.** Only its challenge goes to feral in the URL. The verifier
  goes to `/token` in a `POST` body.
- **The state ties the answer to the request.** `completeSignOn` redeems a code only when the
  answer's `state` is the state that this tab sent. This also applies to an error answer.
- **Each request works one time.** `completeSignOn` removes the request from storage before it
  does anything else, also when it fails. A second answer, or a second try with the same answer,
  is `unknown_request`. To try again, call `startSignOn` again.
- **The storage is per tab.** `sessionStorage` is per tab and per origin. An answer that opens in
  another tab is `unknown_request`.

## How it keeps the tokens safe

- **Each refresh token works one time.** feral gives a new one with each refresh. A refresh
  token used a second time ends the whole sign-in, so a stolen token is useful only until the
  app or the thief uses it.
- **The tabs take turns.** A refresh runs under a Web Lock per application, and checks the
  storage again once it has the lock. When several tabs need a refresh at the same time, one
  refreshes and the others use its tokens. Without the lock, the second tab's refresh would be a
  reuse, and end the sign-in. A browser without the Web Locks API takes turns within the page
  only: two of its tabs that refresh at the same moment can end the sign-in.
- **A new sign-in ends the one it replaces.** When `completeSignOn` keeps new tokens over
  kept ones, another user's or the same user's, it asks feral's `/revoke` to end the old
  sign-in. Otherwise feral would keep it alive with nothing left in the browser to end it. A
  sign-on that fails keeps the old tokens, and ends nothing.
- **No retry.** A refused refresh is a sign-out. A second try with the same token would be a
  reuse.
- **The tokens are per application.** Each application's tokens are under their own key in
  `localStorage`, so applications on one origin don't share them.
- **`localStorage` is open to script on the origin.** An XSS in the app, or in any app on its
  origin, can read the refresh token and use it elsewhere for as long as the sign-in lasts. The
  defenses are the ones above, and the app's own care for XSS. Give a `tokenStorage` to keep the
  tokens elsewhere.

## When a sign-on fails

`completeSignOn` rejects with a `PkceSignOnError`. Its `reason` is one of:

| `reason`          | Means                                                                                          |
| ----------------- | ---------------------------------------------------------------------------------------------- |
| `refused`         | feral sent the tab back with an OAuth error, such as `access_denied`.                          |
| `unknown_request` | The answer is not for the sign-on that this tab started, or this tab started none.             |
| `no_code`         | feral's answer had no code.                                                                    |
| `rejected`        | feral refused to redeem the code, usually with `invalid_grant`: the code expired, or was used. |
| `unavailable`     | feral could not be reached, or did not answer as OAuth says, such as with no refresh token.    |

`error` and `description` hold the OAuth `error` and `error_description`, when feral sent them.
feral sends `access_denied` for a user with no access to the application.

## Other exports

- `createVerifier()`: a new verifier, 43 base64url characters.
- `createState()`: a new state, 22 base64url characters.
- `challengeFor(verifier)`: the S256 challenge. It throws a `TypeError` for a verifier that is
  not 43 to 128 unreserved characters.

## What it needs from feral

- feral-authentication-service with `POST /token`, which issues refresh tokens, and
  `POST /revoke`. The feral-authentication app with its `/authorize` page.
- The application's redirect URI, set in feral.
- A user with access to the application. Without access, the sign-on is `refused`, with
  `access_denied`.

## Developing

```sh
npm run verify        # format check, lint, type check, tests, build
npm run test:package  # packs the package, installs it, and imports it
```

The tests are an integration suite in `test/integration/`. They run against a stand-in for
feral that checks each request as feral does, and are written as prose over
`@feral-auth/ts-simple-dsl`. See [test/integration/README.md](test/integration/README.md).

## Publishing

Record the release in [CHANGELOG.md](CHANGELOG.md), then publish by hand: `npm publish`.
`publishConfig.access` is `public`. `prepublishOnly` cleans, verifies and checks the packed
package first. The package is pre-1.0, so consumers should pin an exact version.
