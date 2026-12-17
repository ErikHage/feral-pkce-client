import { parseDslArgs, required } from '@feral-auth/ts-simple-dsl';

import type { FeralDriver } from '../drivers/feral-driver';
import { alias, outcome } from './params';
import type { World } from './world';

/**
 * feral, in words: the applications it knows, how it answers the request the
 * tab was sent with, and how it fails.
 */
export interface FeralDsl {
  /** `application`. An application, with a registered redirect URI. */
  hasApplication(...args: string[]): Promise<void>;
  /** `answer`. Signs the user in and sends the tab back with a code, named `answer`. */
  approvesSignOn(...args: string[]): Promise<void>;
  /** `answer`, `error`. Sends the tab back with this OAuth error, such as `access_denied`. */
  refusesSignOn(...args: string[]): Promise<void>;
  /** `answer`. Sends the tab back with the state and no code. */
  answersWithoutCode(...args: string[]): Promise<void>;
  /** `answer`. The answer's code expires, so feral refuses to redeem it. */
  expiresCode(...args: string[]): Promise<void>;
  /** `reply: unreachable | server error | no token`. How `/token` fails from now on. */
  isDown(...args: string[]): Promise<void>;
  /** `/token` answers normally again. */
  isBackUp(...args: string[]): Promise<void>;
  /** `times`. Asserts how many requests reached `/token`. */
  checkTokenRequests(...args: string[]): Promise<void>;
}

export function createFeralDsl(world: World, feral: FeralDriver): FeralDsl {
  return {
    async hasApplication(...args: string[]): Promise<void> {
      const params = parseDslArgs(args, { application: alias() });

      world.nameApplication(params.application, feral.hasApplication(params.application));
    },

    async approvesSignOn(...args: string[]): Promise<void> {
      const params = parseDslArgs(args, { answer: alias() });

      world.nameAnswer(params.answer, feral.approvesSignOn());
    },

    async refusesSignOn(...args: string[]): Promise<void> {
      const params = parseDslArgs(args, { answer: alias(), error: required() });

      world.nameAnswer(params.answer, feral.refusesSignOn(params.error));
    },

    async answersWithoutCode(...args: string[]): Promise<void> {
      const params = parseDslArgs(args, { answer: alias() });

      world.nameAnswer(params.answer, feral.answersWithoutCode());
    },

    async expiresCode(...args: string[]): Promise<void> {
      const params = parseDslArgs(args, { answer: alias() });

      feral.expiresCode(world.answerNamed(params.answer));
    },

    async isDown(...args: string[]): Promise<void> {
      const params = parseDslArgs(args, {
        reply: outcome('unreachable', 'server error', 'no token'),
      });

      feral.goesDown(params.reply);
    },

    async isBackUp(...args: string[]): Promise<void> {
      parseDslArgs(args, {});

      feral.comesBackUp();
    },

    async checkTokenRequests(...args: string[]): Promise<void> {
      const params = parseDslArgs(args, { times: required().asInteger() });

      feral.tokenRequestsAre(params.times);
    },
  };
}
