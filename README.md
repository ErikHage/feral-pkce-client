# @feral-auth/pkce-client

Sign a browser app on through feral-authentication, with the OAuth 2.1 authorization code flow
and PKCE (RFC 7636).

The client keeps a secret verifier in the tab's `sessionStorage`, and sends the tab to the
`/authorize` page of the feral-authentication app with the verifier's S256 challenge. feral
signs the user in, and sends the tab back to the app's redirect URI with a code. The client
then redeems the code at feral-authentication-service's `/token`, with the verifier. The result
is an actor token for the `x-feral-auth-token` header.

The package has no runtime dependencies. It uses Web Crypto, `fetch` and `sessionStorage`,
which every current browser has on `localhost` and over HTTPS.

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
  const { accessToken, expiresIn } = await pkce.completeSignOn(location.search);
  // Keep accessToken, and send it in the x-feral-auth-token header
} catch (error) {
  if (error instanceof PkceSignOnError) {
    // Show error.reason, and a button that calls startSignOn again
  }
}
```

Replace the callback page in the history after the sign-on, for example with
`router.replace`, so that Back does not go to a used code.

### Options

| Option          | Required | Use                                                                 |
| --------------- | -------- | ------------------------------------------------------------------- |
| `applicationId` | yes      | The application's id in feral: the OAuth `client_id`.               |
| `redirectUri`   | yes      | The application's registered redirect URI, character for character. |
| `authorizeUrl`  | yes      | The `/authorize` page of the feral-authentication app.              |
| `tokenUrl`      | yes      | The `/token` endpoint of feral-authentication-service.              |
| `storage`       | no       | Where the request is kept. Default: `sessionStorage`.               |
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

## When a sign-on fails

`completeSignOn` rejects with a `PkceSignOnError`. Its `reason` is one of:

| `reason`          | Means                                                                                          |
| ----------------- | ---------------------------------------------------------------------------------------------- |
| `refused`         | feral sent the tab back with an OAuth error, such as `access_denied`.                          |
| `unknown_request` | The answer is not for the sign-on that this tab started, or this tab started none.             |
| `no_code`         | feral's answer had no code.                                                                    |
| `rejected`        | feral refused to redeem the code, usually with `invalid_grant`: the code expired, or was used. |
| `unavailable`     | feral could not be reached, or did not answer as OAuth says.                                   |

`error` and `description` hold the OAuth `error` and `error_description`, when feral sent them.
feral sends `access_denied` for a user with no access to the application.

## Other exports

- `createVerifier()`: a new verifier, 43 base64url characters.
- `createState()`: a new state, 22 base64url characters.
- `challengeFor(verifier)`: the S256 challenge. It throws a `TypeError` for a verifier that is
  not 43 to 128 unreserved characters.

## What it needs from feral

- feral-authentication-service with `POST /token`, and the feral-authentication app with its
  `/authorize` page.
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

By hand: `npm publish`. `publishConfig.access` is `public`. `prepublishOnly` cleans, verifies and
checks the packed package first. The package is pre-1.0, so consumers should pin an exact
version.
