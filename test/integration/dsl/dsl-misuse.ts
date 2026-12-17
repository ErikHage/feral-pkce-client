import { inspect } from 'node:util';

import { DslParamsError } from '@feral-auth/ts-simple-dsl';

import { expectTrue } from '../drivers/assertions';

/**
 * Expectations about the DSL itself rather than about the client: a step
 * called wrongly must say so clearly, or a mistyped parameter name would look
 * like a client failure.
 *
 * The one DSL-layer file that asserts, because its subject is a broken call,
 * which no driver sees. It still goes through drivers/assertions.
 */

const indent = (text: string): string =>
  text
    .split('\n')
    .map((line) => `  ${line}`)
    .join('\n');

/**
 * Runs a step that should be rejected before it reaches the client, and
 * checks it reported exactly the expected problems (each matched as a
 * substring).
 */
export async function expectStepRejected(
  step: () => Promise<void>,
  ...expectedProblems: string[]
): Promise<void> {
  let caught: unknown;

  try {
    await step();
  } catch (err) {
    caught = err;
  }

  if (!(caught instanceof DslParamsError)) {
    expectTrue(
      false,
      `expected the step to be rejected before it reached the client, but got: ${caught === undefined ? 'no error' : inspect(caught)}`,
    );
    return;
  }

  const problems = caught.problems;
  const reported = indent(problems.join('\n'));

  for (const expected of expectedProblems) {
    expectTrue(
      problems.some((problem) => problem.includes(expected)),
      `expected a problem mentioning:\n  ${expected}\nbut the step reported:\n${reported}`,
    );
  }

  expectTrue(
    problems.length === expectedProblems.length,
    `expected exactly ${expectedProblems.length} problem(s), but the step reported:\n${reported}`,
  );
}
