import { createBrowserDsl } from './browser-dsl';
import type { BrowserDsl } from './browser-dsl';
import { createClientDsl } from './client-dsl';
import type { ClientDsl } from './client-dsl';
import { expectStepRejected } from './dsl-misuse';
import { createFeralDsl } from './feral-dsl';
import type { FeralDsl } from './feral-dsl';
import { createPkceDsl } from './pkce-dsl';
import type { PkceDsl } from './pkce-dsl';
import { createWorld } from './world';

export interface IntegrationDsl {
  feral: FeralDsl;
  client: ClientDsl;
  browser: BrowserDsl;
  pkce: PkceDsl;
  misuse: { expectStepRejected: typeof expectStepRejected };
  cleanup: () => void;
}

/**
 * The one thing a spec imports.
 *
 * Everything a spec can say lives behind this, so the layering is checkable:
 * any other import in specs/ is a spec reaching past the DSL. Create one per
 * spec file and pass `cleanup` to afterEach, so each test starts with no
 * names, an empty feral, an empty tab and no client.
 */
export function createIntegrationDsl(): IntegrationDsl {
  const world = createWorld();
  const { feral, client, browser, pkce } = world.drivers;

  return {
    feral: createFeralDsl(world, feral),
    client: createClientDsl(world, client),
    browser: createBrowserDsl(browser),
    pkce: createPkceDsl(pkce),
    misuse: { expectStepRejected },
    cleanup: () => world.cleanup(),
  };
}
