/**
 * Shared generator for the arithmetic verification question used on the login
 * screen and the Change Gmail step.
 *
 * The two operands are always chosen so their sum lands on MAX_CAPTCHA_ANSWER
 * or below, keeping the question answerable at a glance.
 */
export const MAX_CAPTCHA_ANSWER = 50;

const MIN_FIRST_OPERAND = 10;
const MIN_SECOND_OPERAND = 1;
const MAX_SECOND_OPERAND = 9;

function randomBetween(min, max) {
  return Math.floor(Math.random() * (max - min + 1)) + min;
}

export function createCaptcha() {
  // Pick the small operand first, then bound the large one by what is left of
  // the budget, so the ceiling holds for every possible pair.
  const b = randomBetween(MIN_SECOND_OPERAND, MAX_SECOND_OPERAND);
  const a = randomBetween(MIN_FIRST_OPERAND, MAX_CAPTCHA_ANSWER - b);

  return { a, b };
}
