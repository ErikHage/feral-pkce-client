import { expectCount, expectTrue } from './assertions';
import type { Browser } from '../support/browser';
import type { Answer, FeralMock, MockApplication, Outage } from '../support/feral-mock';

/**
 * feral, as the client meets it. Its arrangers answer the `/authorize` request
 * that the tab was last sent with, and assert first that feral would accept it.
 */
export interface FeralDriver {
  hasApplication(applicationName: string): MockApplication;
  approvesSignOn(): Answer;
  refusesSignOn(error: string): Answer;
  answersWithoutCode(): Answer;
  expiresCode(answer: Answer): void;
  endsSignIn(answer: Answer): void;
  signInIsEnded(answer: Answer, label: string): void;
  goesDown(outage: Outage): void;
  comesBackUp(): void;
  tokenRequestsAre(times: number): void;
  revokeRequestsAre(times: number): void;
}

export function createFeralDriver(feral: FeralMock, browser: Browser): FeralDriver {
  function acceptedRequest(what: string): string {
    const url = browser.lastNavigation();
    if (url === undefined) {
      throw new Error(
        `${what}: the tab was never sent to feral -- call client.startsSignOn() first`,
      );
    }
    const problems = feral.problemsWithAuthorizeUrl(url);
    expectTrue(
      problems.length === 0,
      `${what}: feral would refuse the /authorize request ${url}\n  ${problems.join('\n  ')}`,
    );
    return url;
  }

  return {
    hasApplication: (applicationName) => feral.addApplication(applicationName),

    approvesSignOn: () => feral.approve(acceptedRequest('approving the sign-on')),

    refusesSignOn: (error) => feral.refuse(acceptedRequest(`refusing with ${error}`), error),

    answersWithoutCode: () => feral.answerWithoutCode(acceptedRequest('answering without a code')),

    expiresCode: (answer) => feral.expireCode(answer),

    endsSignIn: (answer) => feral.endSignIn(answer),

    signInIsEnded(answer: Answer, label: string): void {
      expectTrue(
        feral.signInEnded(answer),
        `checking the sign-in from the answer "${label}": expected feral to have ended it`,
      );
    },

    goesDown: (outage) => feral.goDown(outage),

    comesBackUp: () => feral.comeBackUp(),

    tokenRequestsAre(times: number): void {
      expectCount(feral.tokenRequestCount(), times, 'counting the requests to /token');
    },

    revokeRequestsAre(times: number): void {
      expectCount(feral.revokeRequestCount(), times, 'counting the requests to /revoke');
    },
  };
}
