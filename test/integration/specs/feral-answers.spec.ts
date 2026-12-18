import { afterEach, beforeEach, describe, it } from 'vitest';

import { createIntegrationDsl } from '../dsl/integration-dsl';

describe("when feral doesn't give a token", () => {
  const { feral, client, browser, cleanup } = createIntegrationDsl();

  beforeEach(async () => {
    await feral.hasApplication('application: harvest');
    await client.isConfiguredFor('application: harvest');
    await client.startsSignOn();
  });

  afterEach(cleanup);

  it("reports feral's refusal, with its error and description", async () => {
    await feral.refusesSignOn('answer: refusal', 'error: access_denied');

    await client.completesSignOn('answer: refusal', 'expect: is rejected as refused');
    await feral.checkTokenRequests('times: 0');
  });

  // An error counts only for this tab's request, as a code does (RFC 6749, section 10.12)
  it('rejects a refusal of an earlier sign-on as an unknown request', async () => {
    await feral.refusesSignOn('answer: refusal', 'error: access_denied');
    await client.startsSignOn();

    await client.completesSignOn('answer: refusal', 'expect: is rejected as unknown request');
  });

  it('reports an answer without a code', async () => {
    await feral.answersWithoutCode('answer: empty');

    await client.completesSignOn('answer: empty', 'expect: is rejected as no code');
    await feral.checkTokenRequests('times: 0');
  });

  it("reports feral's refusal to redeem the code", async () => {
    await feral.approvesSignOn('answer: alice');
    await feral.expiresCode('answer: alice');

    await client.completesSignOn('answer: alice', 'expect: is rejected as invalid grant');
  });

  it('reports feral as unavailable when it cannot be reached', async () => {
    await feral.approvesSignOn('answer: alice');
    await feral.isDown('reply: unreachable');

    await client.completesSignOn('answer: alice', 'expect: is rejected as unavailable');
  });

  it('reports feral as unavailable when it answers with a server error', async () => {
    await feral.approvesSignOn('answer: alice');
    await feral.isDown('reply: server error');

    await client.completesSignOn('answer: alice', 'expect: is rejected as unavailable');
  });

  it('reports feral as unavailable when it answers without a token', async () => {
    await feral.approvesSignOn('answer: alice');
    await feral.isDown('reply: no token');

    await client.completesSignOn('answer: alice', 'expect: is rejected as unavailable');
  });

  // Without one, the user would sign on again every 15 minutes
  it('reports feral as unavailable when it answers without a refresh token', async () => {
    await feral.approvesSignOn('answer: alice');
    await feral.isDown('reply: no refresh token');

    await client.completesSignOn('answer: alice', 'expect: is rejected as unavailable');
    await browser.checkNoTokensKept();
  });

  it('signs on with a new start once feral is back', async () => {
    await feral.approvesSignOn('answer: first');
    await feral.isDown('reply: unreachable');
    await client.completesSignOn('answer: first', 'expect: is rejected as unavailable');
    await feral.isBackUp();

    await client.startsSignOn();
    await feral.approvesSignOn('answer: second');
    await client.completesSignOn('answer: second', 'expect: signed on');
  });
});
