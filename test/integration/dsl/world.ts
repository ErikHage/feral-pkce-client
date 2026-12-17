import type { Drivers } from '../drivers/drivers';
import type { Answer, MockApplication } from '../support/feral-mock';
import { createTestContext } from '../support/test-context';
import type { TestContext } from '../support/test-context';

/**
 * What a spec has named so far.
 *
 * The DSL modules are stateless. An application or an answer named in one step
 * (on feral) is used in another (by the client), so the names live here.
 * Wraps the test context, which holds the plumbing underneath. One world per
 * spec file.
 */
export interface World {
  /** So a DSL module can be handed the driver it drives. */
  drivers: Drivers;
  nameApplication(alias: string, application: MockApplication): void;
  applicationNamed(alias: string): MockApplication;
  nameAnswer(alias: string, answer: Answer): void;
  answerNamed(alias: string): Answer;
  /**
   * Forgets every name and resets the mock, the tab and the client. The two
   * happen together, or a later test could resolve a name to something the
   * mock has forgotten.
   */
  cleanup(): void;
}

function createNames<T>(kind: string, howToAdd: (alias: string) => string) {
  const named = new Map<string, T>();
  return {
    name(alias: string, thing: T): void {
      if (named.has(alias)) {
        throw new Error(
          `${kind} called "${alias}" is already in this test -- give the second one another name`,
        );
      }
      named.set(alias, thing);
    },
    get(alias: string): T {
      const thing = named.get(alias);
      if (thing === undefined) {
        throw new Error(`no ${kind} called "${alias}" in this test -- ${howToAdd(alias)}`);
      }
      return thing;
    },
    clear: () => named.clear(),
  };
}

export function createWorld(testContext: TestContext = createTestContext()): World {
  const applications = createNames<MockApplication>(
    'application',
    (alias) => `add one first with feral.hasApplication('application: ${alias}')`,
  );
  const answers = createNames<Answer>(
    'answer',
    (alias) => `get one first with feral.approvesSignOn('answer: ${alias}')`,
  );

  return {
    drivers: testContext.drivers,
    nameApplication: (alias, application) => applications.name(alias, application),
    applicationNamed: (alias) => applications.get(alias),
    nameAnswer: (alias, answer) => answers.name(alias, answer),
    answerNamed: (alias) => answers.get(alias),

    cleanup(): void {
      applications.clear();
      answers.clear();
      testContext.cleanup();
    },
  };
}
