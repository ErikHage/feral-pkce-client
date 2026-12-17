import { describe, it } from 'vitest';

import { createIntegrationDsl } from '../dsl/integration-dsl';

describe('the PKCE values', () => {
  const { pkce } = createIntegrationDsl();

  // RFC 7636, Appendix B
  it('makes the challenge that RFC 7636 gives for its example verifier', async () => {
    await pkce.checkChallenge(
      'verifier: dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk',
      'challenge: E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM',
    );
  });

  it('makes a different 43-character verifier each time', async () => {
    await pkce.checkVerifiers('count: 20');
  });

  it('refuses a verifier shorter than 43 characters', async () => {
    await pkce.checkChallengeIsRejected('verifier: too short');
  });

  it('refuses a verifier longer than 128 characters', async () => {
    await pkce.checkChallengeIsRejected('verifier: too long');
  });

  it('refuses a verifier with a character that is not unreserved', async () => {
    await pkce.checkChallengeIsRejected('verifier: not unreserved');
  });
});
