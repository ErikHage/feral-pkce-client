import { afterEach, beforeEach, describe, it } from 'vitest';

import { createIntegrationDsl } from '../dsl/integration-dsl';

// feral's access token lasts 900 seconds. The client refreshes it once it
// expires within a minute: from 840 seconds on
describe('the access token', () => {
  const { feral, client, browser, clock, cleanup } = createIntegrationDsl();

  beforeEach(async () => {
    await feral.hasApplication('application: harvest');
    await client.isConfiguredFor('application: harvest');
    await client.startsSignOn();
    await feral.approvesSignOn('answer: alice');
    await client.completesSignOn('answer: alice', 'expect: signed on');
  });

  afterEach(cleanup);

  it('is the one the sign-on got, without asking feral again', async () => {
    await clock.passes('seconds: 839');

    await client.checkAccessToken('answer: alice');
    await feral.checkTokenRequests('times: 1');
  });

  it('is refreshed once it expires within a minute', async () => {
    await clock.passes('seconds: 840');

    await client.checkAccessToken('answer: alice');
    await feral.checkTokenRequests('times: 2');
  });

  it('is kept from the refresh, until it too nears expiry', async () => {
    await clock.passes('seconds: 840');
    await client.checkAccessToken('answer: alice');
    await clock.passes('seconds: 839');
    await client.checkAccessToken('answer: alice');
    await feral.checkTokenRequests('times: 2');

    await clock.passes('seconds: 1');
    await client.checkAccessToken('answer: alice');
    await feral.checkTokenRequests('times: 3');
  });

  // feral ends a chain at a reuse, so a refresh with a used token would end the sign-in
  it('is refreshed each time with the refresh token from the last refresh', async () => {
    for (let refresh = 0; refresh < 3; refresh += 1) {
      await clock.passes('seconds: 840');
      await client.checkAccessToken('answer: alice');
    }

    await feral.checkTokenRequests('times: 4');
  });

  // With Web Locks. On Node 22, which has none, the tabs share one page's lock
  it('is refreshed once, for tabs that ask at the same time', async () => {
    await clock.passes('seconds: 840');

    await client.checkAccessTokenInTabs('answer: alice', 'tabs: 3');
    await feral.checkTokenRequests('times: 2');
  });

  it('is refreshed once, for calls in one tab at the same time', async () => {
    await clock.passes('seconds: 840');

    await client.checkAccessTokenInCalls('answer: alice', 'calls: 3');
    await feral.checkTokenRequests('times: 2');
  });

  it('is refreshed once, for calls in one tab at the same time, without Web Locks', async () => {
    await browser.hasNoWebLocks();
    await clock.passes('seconds: 840');

    await client.checkAccessTokenInCalls('answer: alice', 'calls: 3');
    await feral.checkTokenRequests('times: 2');
  });

  it('is kept between visits, as a new client finds it', async () => {
    await client.isConfiguredFor('application: harvest');

    await client.checkAccessToken('answer: alice');
  });

  it('is not shared with another application on the same origin', async () => {
    await feral.hasApplication('application: appetite');
    await client.isConfiguredFor('application: appetite');

    await client.checkSignedOut();
  });
});

describe('without an access token', () => {
  const { feral, client, browser, clock, cleanup } = createIntegrationDsl();

  beforeEach(async () => {
    await feral.hasApplication('application: harvest');
    await client.isConfiguredFor('application: harvest');
  });

  afterEach(cleanup);

  it('is signed out before any sign-on, without asking feral', async () => {
    await client.checkSignedOut();

    await feral.checkTokenRequests('times: 0');
  });

  describe('after a sign-on', () => {
    beforeEach(async () => {
      await client.startsSignOn();
      await feral.approvesSignOn('answer: alice');
      await client.completesSignOn('answer: alice', 'expect: signed on');
    });

    it('is signed out once feral ends the sign-in, and forgets the tokens', async () => {
      await feral.endsSignIn('answer: alice');
      await clock.passes('seconds: 840');

      await client.checkSignedOut();
      await browser.checkNoTokensKept();
    });

    // No retry: a second refresh with the same token would be a reuse
    it('asks feral once when it refuses the refresh', async () => {
      await feral.endsSignIn('answer: alice');
      await clock.passes('seconds: 840');
      await client.checkSignedOut();

      await client.checkSignedOut();
      await feral.checkTokenRequests('times: 2');
    });

    it('is signed out when the kept tokens are not readable', async () => {
      await browser.garblesTokenStorage();

      await client.checkSignedOut();
      await browser.checkNoTokensKept();
    });
  });
});

describe('when feral cannot refresh the access token now', () => {
  const { feral, client, clock, cleanup } = createIntegrationDsl();

  beforeEach(async () => {
    await feral.hasApplication('application: harvest');
    await client.isConfiguredFor('application: harvest');
    await client.startsSignOn();
    await feral.approvesSignOn('answer: alice');
    await client.completesSignOn('answer: alice', 'expect: signed on');
  });

  afterEach(cleanup);

  it('gives the token it has, until that expires', async () => {
    await feral.isDown('reply: unreachable');
    await clock.passes('seconds: 899');

    await client.checkAccessToken('answer: alice');
  });

  it('reports feral as unavailable once the token has expired', async () => {
    await feral.isDown('reply: unreachable');
    await clock.passes('seconds: 900');

    await client.checkAccessTokenIsUnavailable();
  });

  it('reports feral as unavailable when it answers with a server error', async () => {
    await feral.isDown('reply: server error');
    await clock.passes('seconds: 900');

    await client.checkAccessTokenIsUnavailable();
  });

  it('refreshes once feral is back, with the tokens it kept', async () => {
    await feral.isDown('reply: unreachable');
    await clock.passes('seconds: 900');
    await client.checkAccessTokenIsUnavailable();
    await feral.isBackUp();

    await client.checkAccessToken('answer: alice');
  });
});

describe('signing out', () => {
  const { feral, client, browser, cleanup } = createIntegrationDsl();

  beforeEach(async () => {
    await feral.hasApplication('application: harvest');
    await client.isConfiguredFor('application: harvest');
  });

  afterEach(cleanup);

  describe('after a sign-on', () => {
    beforeEach(async () => {
      await client.startsSignOn();
      await feral.approvesSignOn('answer: alice');
      await client.completesSignOn('answer: alice', 'expect: signed on');
    });

    it('asks feral to end the sign-in', async () => {
      await client.signsOut();

      await feral.checkSignInEnded('answer: alice');
      await feral.checkRevokeRequests('times: 1');
    });

    it('forgets the tokens', async () => {
      await client.signsOut();

      await client.checkSignedOut();
      await browser.checkNoTokensKept();
    });

    it('forgets the tokens when feral cannot be reached', async () => {
      await feral.isDown('reply: unreachable');

      await client.signsOut();
      await client.checkSignedOut();
      await browser.checkNoTokensKept();
    });
  });

  it('asks nothing of feral when not signed on', async () => {
    await client.signsOut();

    await feral.checkRevokeRequests('times: 0');
  });
});
