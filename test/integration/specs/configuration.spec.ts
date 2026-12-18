import { afterEach, beforeEach, describe, it } from 'vitest';

import { createIntegrationDsl } from '../dsl/integration-dsl';

describe('configuring a client', () => {
  const { feral, client, cleanup } = createIntegrationDsl();

  beforeEach(async () => {
    await feral.hasApplication('application: harvest');
  });

  afterEach(cleanup);

  it('refuses a client without an application id', async () => {
    await client.checkConfigurationIsRejected('application: harvest', 'without: applicationId');
  });

  it('refuses a client without a redirect URI', async () => {
    await client.checkConfigurationIsRejected('application: harvest', 'without: redirectUri');
  });

  it('refuses a client without an authorize URL', async () => {
    await client.checkConfigurationIsRejected('application: harvest', 'without: authorizeUrl');
  });

  it('refuses a client without a token URL', async () => {
    await client.checkConfigurationIsRejected('application: harvest', 'without: tokenUrl');
  });

  it('refuses a client without a revoke URL', async () => {
    await client.checkConfigurationIsRejected('application: harvest', 'without: revokeUrl');
  });
});
