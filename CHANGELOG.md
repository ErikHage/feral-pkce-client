# Changelog

All notable changes to `@feral-auth/pkce-client` are listed here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and the package uses
[Semantic Versioning](https://semver.org/spec/v2.0.0.html).

The package is pre-1.0, so a minor version may break the API. A version that breaks it lists its
**breaking changes** first, then the steps to **upgrade from the previous version**. Changes users
will see without the app changing anything are listed under **Changed**.

## [0.2.1] - 2026-12-29

### Fixed

- **A new sign-in ends the one it replaces.** When `completeSignOn` succeeds while tokens from an
  earlier sign-in are kept, the client asks feral's `/revoke` to end that sign-in. Before, the old
  refresh token stayed alive in feral for up to 30 days, with nothing left in the browser to end
  it. A sign-on that fails keeps the earlier sign-in as it was, and a revoke that fails does not
  fail the sign-on.

## [0.2.0] - 2026-12-17

### Breaking changes

- **`revokeUrl` is a required option**, the full URL of feral-authentication-service's `/revoke`.
  Without it, `createPkceClient` throws a `TypeError`.
- **`completeSignOn` needs a `refresh_token` in feral's answer.** An answer without one rejects
  with a `PkceSignOnError` whose `reason` is `unavailable`.
- **The client keeps the tokens.** Apps get the access token from `getAccessToken` before each
  request, instead of keeping the one `completeSignOn` resolves to. `completeSignOn` still
  resolves to `{ accessToken, expiresIn }`, so 0.1.0 code compiles, but that token is not
  refreshed.

### Upgrading from 0.1.0

1. **Options:** pass `revokeUrl` to `createPkceClient`, from the app's configuration, as
   `tokenUrl` is.
2. **The access token:** stop keeping the token from `completeSignOn`. Before each request to the
   backend, call `await pkce.getAccessToken()`, and send what it gives in the
   `x-feral-auth-token` header. When it gives `null`, the user must sign on.
3. **Signing out:** replace the code that forgot the app's own token with `await pkce.signOut()`.
4. **A 401 from the backend** for a token that `getAccessToken` gave means feral ended the sign-in.
   Call `signOut`, and show the sign-on page.
5. **Outside a browser,** where there is no `localStorage`, pass a `tokenStorage`.

### Added

- **`getAccessToken()`** gives the kept access token, and refreshes it at `/token` when it expires
  within a minute. It resolves to `null` when there are no tokens or feral refused the refresh,
  and then forgets them. When feral can't be reached, it gives the kept token while that still
  works, then rejects with `unavailable` and keeps the tokens.
- **`signOut()`** forgets the tokens, then asks feral's `/revoke` to end the sign-in. It never
  rejects.
- **Tabs take turns to refresh**, under a Web Lock per application, since feral ends a sign-in
  when a refresh token is used twice. Without the Web Locks API, calls in one page take turns, but
  tabs do not wait for each other.
- **The `tokenStorage` option** says where the tokens are kept. The default is `localStorage`,
  under a key per application, so apps on one origin don't share tokens.

## [0.1.0] - 2026-12-16

### Added

- **`createPkceClient`**, with `startSignOn()` and `completeSignOn(search)`, for the OAuth 2.1
  authorization code flow with PKCE (S256) against feral-authentication. `completeSignOn` resolves
  to `{ accessToken, expiresIn }`, or rejects with a `PkceSignOnError` whose `reason` is
  `refused`, `unknown_request`, `no_code`, `rejected` or `unavailable`.
- **`createVerifier`, `createState` and `challengeFor`**, the PKCE helpers the client uses.
