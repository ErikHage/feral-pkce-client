import { afterEach, describe, it } from 'vitest';

import { createIntegrationDsl } from '../dsl/integration-dsl';

describe('the integration DSL', () => {
  const { feral, client, misuse, cleanup } = createIntegrationDsl();

  afterEach(cleanup);

  it('rejects a misspelled parameter before calling the client', async () => {
    await misuse.expectStepRejected(
      () => client.completesSignOn('anser: alice', 'expect: signed on'),
      "unknown parameter: 'anser'",
      'missing required parameter: answer',
    );
  });

  it('rejects a step that takes no parameters when given one', async () => {
    await misuse.expectStepRejected(
      () => client.startsSignOn('application: harvest'),
      "unknown parameter: 'application'",
    );
  });

  it("rejects a completion that doesn't say what it expects", async () => {
    await misuse.expectStepRejected(
      () => client.completesSignOn('answer: alice'),
      'missing required parameter: expect',
    );
  });

  it('rejects an outcome it does not know', async () => {
    await misuse.expectStepRejected(
      () => client.completesSignOn('answer: alice', 'expect: works'),
      "'works'",
    );
  });

  it('rejects a way to fail that feral does not have', async () => {
    await misuse.expectStepRejected(() => feral.isDown('reply: slow'), "'slow'");
  });
});
