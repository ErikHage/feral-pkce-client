# Integration tests

The client, run in-process against a stand-in for feral and a stand-in for the browser tab. Each
test reads as prose:

```ts
it('completes an answer one time only', async () => {
  await client.startsSignOn();
  await feral.approvesSignOn('answer: alice');
  await client.completesSignOn('answer: alice', 'expect: signed on');

  await client.completesSignOn('answer: alice', 'expect: is rejected as unknown request');
  await feral.checkTokenRequests('times: 1');
});
```

## Rules

1. **Specs are prose.** A spec passes `"name: value"` strings and nothing else. Its only imports
   are `dsl/integration-dsl` and vitest's `describe`, `it`, `beforeEach` and `afterEach`.
2. **Assertions live in the drivers.** No spec or DSL module contains an `expect`, a reason code
   or a parameter name of OAuth.
3. **Each seam has exactly one file.**
   - Only `drivers/assertions.ts` imports `expect`.
   - Only `support/feral-mock.ts` answers requests. The client's `fetch` is the mock's.
4. **Only `support/app.ts` touches the code under test.** feral's URLs, the OAuth parameters, the
   S256 rule and the rejection reasons are re-declared in `support/` and in the drivers, and not
   imported. A change in `src/` then breaks a test, and does not silently agree with it.

## Running them

```sh
npm test                        # once
npm run test:integration:watch  # on every change
npm run tsc:integration         # type-check. Steps take strings, so only a run proves a call
```

There is nothing to start and nothing to configure. The suite needs no network and no browser.
Node has the same Web Crypto, `fetch` and `btoa` as a browser.

## How it hangs together

```
specs/*.spec.ts          what the client should do, in words
   |
dsl/integration-dsl.ts   the one import: builds the world, composes the modules, exposes cleanup
dsl/*-dsl.ts             parse the prose, resolve names through the world, call a driver
   |
drivers/*-driver.ts      typed arguments in. Every assertion goes through drivers/assertions.ts
   |
support/app.ts           the client and the PKCE functions, wrapped so they never throw:
                         they report what happened
support/feral-mock.ts    feral's /authorize decisions and its /token and /revoke endpoints, as a fetch
support/browser.ts       the tab: its session storage, its origin's local storage, and where it was sent
support/clock.ts         the time the client reads: Date, faked, and nothing else
```

There are five DSL modules:

- `feral` arranges the world: applications, and its answer to the request the tab was sent
  with. It approves, refuses, or answers without a code. It also expires codes, fails, and
  counts the requests to `/token`. It ends a sign-in, as suspending the user does, and counts the
  requests to `/revoke`.
- `client` configures the client, starts a sign-on, and checks what completing an answer comes
  to. It checks the access token, in one tab or several at once, and signs out.
- `browser` changes the tab's storage, and checks that no request or tokens are left in it.
- `clock` moves the time on. It stands still otherwise, so a spec says exactly how long passed.
- `pkce` checks the verifier and the challenge on their own, with the RFC 7636 example.

## The stand-in feral

`feral.approvesSignOn` reads the URL that the tab was last sent to. It fails the test if feral
would refuse that request: a wrong `client_id` or `redirect_uri`, a challenge that is not S256,
no `state`, or a `code_verifier` in the URL.

Its `/token` checks the request as feral-authentication-service does. It needs a form body,
with each field one time. It refuses a code that is unknown, used or expired. It checks the
client, the redirect URI, and the verifier against the challenge. The first attempt uses the
code, also when it fails.

A redeemed code starts a sign-in. A refresh in it gets a new access token and refresh token, and
uses up the refresh token it was given; a used one presented again ends the sign-in, as feral
does. `/revoke` ends the sign-in of a refresh token, when the client is the one it was issued to.
`client.checkAccessToken('answer: alice')` expects the access token that feral last issued in
the sign-in that answer's code started.

Each client that `client.checkAccessTokenInTabs` makes is a tab: its own client, over the same
local storage, with Node's own Web Locks. Node 22 has no Web Locks, so there the tabs share the
client's lock for one page, and the spec proves less. `browser.hasNoWebLocks` takes them away
in any Node, for the spec of that lock.

## Names

`application: harvest` and `answer: alice` are aliases.

- An application alias becomes an application with a made-up id, and the redirect URI
  `http://harvest.test/apps/harvest/callback`.
- An answer alias is the query string that feral sent the tab back with, and the token that its
  code redeems for.

A name is valid only in the test that made it. `cleanup`, passed to `afterEach`, forgets every
name, empties the mock and the tab, and drops the client.

## The DSL dependency

`@feral-auth/ts-simple-dsl` parses each step's arguments. It follows semver from 1.0.0, so it is
installed with a `^1` range.

## Adding a test

1. Write the spec first, in the steps you wish existed.
2. Add any missing step to its `dsl/*-dsl.ts` module. Call `parseDslArgs` also when the step
   takes no parameters, and add a doc comment that lists what it takes.
3. Add the driver method it calls. Assertions go through `drivers/assertions.ts`. Add a
   primitive there, and do not import `expect`.
4. Run the suite. Then break the code under test in the way that the spec is about, and check
   that only the specs about it fail.
5. Check the layering:

   ```sh
   grep -rn "fetch(" test/integration                  # support/feral-mock.ts only
   grep -rlnE "\bexpect\(|import \{[^}]*\bexpect\b" test/integration  # drivers/assertions.ts only
   grep -rhn "^import" test/integration/specs         # vitest and the DSL entry only
   grep -rn "from '.*src/" test/integration           # support/app.ts only
   ```
