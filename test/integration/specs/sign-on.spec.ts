import { afterEach, beforeEach, describe, it } from 'vitest';

import { createIntegrationDsl } from '../dsl/integration-dsl';

describe('signing on', () => {
  const { feral, client, browser, cleanup } = createIntegrationDsl();

  beforeEach(async () => {
    await feral.hasApplication('application: harvest');
    await client.isConfiguredFor('application: harvest');
  });

  afterEach(cleanup);

  it('sends the tab to feral with a challenge, and keeps the verifier', async () => {
    await client.startsSignOn();

    await client.checkSentToFeral('application: harvest');
  });

  // feral's /token checks the verifier against the challenge, so this also
  // proves that the challenge was made from the verifier
  it('redeems the code that feral sends back for a token', async () => {
    await client.startsSignOn();
    await feral.approvesSignOn('answer: alice');

    await client.completesSignOn('answer: alice', 'expect: signed on');
    await feral.checkTokenRequests('times: 1');
  });

  it('completes an answer one time only', async () => {
    await client.startsSignOn();
    await feral.approvesSignOn('answer: alice');
    await client.completesSignOn('answer: alice', 'expect: signed on');

    await client.completesSignOn('answer: alice', 'expect: is rejected as unknown request');
    await feral.checkTokenRequests('times: 1');
  });

  it('keeps no request after the sign-on completes', async () => {
    await client.startsSignOn();
    await feral.approvesSignOn('answer: alice');
    await client.completesSignOn('answer: alice', 'expect: signed on');

    await browser.checkNoRequestKept();
  });

  it('rejects the answer to an earlier sign-on, without asking feral', async () => {
    await client.startsSignOn();
    await feral.approvesSignOn('answer: first');
    await client.startsSignOn();
    await feral.approvesSignOn('answer: second');

    await client.completesSignOn('answer: first', 'expect: is rejected as unknown request');
    await feral.checkTokenRequests('times: 0');
  });

  // A failed answer uses up the request too, so a second answer can't try again with it
  it('rejects every answer after one it rejected', async () => {
    await client.startsSignOn();
    await feral.approvesSignOn('answer: first');
    await client.startsSignOn();
    await feral.approvesSignOn('answer: second');
    await client.completesSignOn('answer: first', 'expect: is rejected as unknown request');

    await client.completesSignOn('answer: second', 'expect: is rejected as unknown request');
    await browser.checkNoRequestKept();
  });

  it('rejects an answer in a tab that did not start the sign-on', async () => {
    await client.startsSignOn();
    await feral.approvesSignOn('answer: alice');
    await browser.opensNewTab();

    await client.completesSignOn('answer: alice', 'expect: is rejected as unknown request');
    await feral.checkTokenRequests('times: 0');
  });

  it('rejects an answer when the kept request is not readable', async () => {
    await client.startsSignOn();
    await feral.approvesSignOn('answer: alice');
    await browser.garblesStorage();

    await client.completesSignOn('answer: alice', 'expect: is rejected as unknown request');
    await browser.checkNoRequestKept();
  });

  it('signs on after a failed sign-on, with a new start', async () => {
    await client.startsSignOn();
    await feral.answersWithoutCode('answer: empty');
    await client.completesSignOn('answer: empty', 'expect: is rejected as no code');

    await client.startsSignOn();
    await feral.approvesSignOn('answer: alice');
    await client.completesSignOn('answer: alice', 'expect: signed on');
  });
});
