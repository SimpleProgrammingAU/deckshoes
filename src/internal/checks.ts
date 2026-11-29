import {
  InsufficientCardsError,
  InvalidArgumentError,
  InvalidCardError,
} from "../errors.ts";
import { display } from "./display.ts";

// Each check returns the error for a public function to throw itself, so that
// `jsdoc/require-throws` sees the `throw`, or `undefined` when the value is
// fine. Chain them with `??` to run them in order and throw the first problem.
// `readSize` returns a stack's size or its error instead, so it's thrown first
// and the checks that need the size are chained after it. The `unknown…`
// functions and `notInOrder` only build the error, for a value a lookup has
// already failed to find.

/** The longest the spec lets an array be, 2³² − 1: the most cards a stack or shoe can hold, and the most hands a deal can give. Engines can cap arrays that aren't all holes lower, as V8 does at 2²⁷ − 3 elements (#91). */
export const MAX_ARRAY_LENGTH: number = 2 ** 32 - 1;

/** Writes a number of cards for an error message, such as "1 card" or "52 cards". */
export function cardCountText(count: number): string {
  return `${String(count)} ${count === 1 ? "card" : "cards"}`;
}

/** Whether a value is an integer from `min` to `max`, the one test behind every count and size check. */
function isInteger(value: unknown, min: number, max = Infinity): boolean {
  return (
    typeof value === "number" &&
    Number.isInteger(value) &&
    value >= min &&
    value <= max
  );
}

/** Returns the error for cards that aren't an array, or `undefined` for cards that are. */
export function cardsProblem(value: unknown): InvalidArgumentError | undefined {
  return Array.isArray(value)
    ? undefined
    : new InvalidArgumentError(
        `Invalid cards ${display(value)}: expected an array of cards`,
      );
}

/** Returns the error for a count that isn't an integer from `min` to `max` (no limit if left out), or `undefined` for one that is. */
export function countProblem(
  value: unknown,
  name = "count",
  min = 0,
  max?: number,
): InvalidArgumentError | undefined {
  if (isInteger(value, min, max)) return undefined;
  const range =
    max === undefined
      ? `of ${String(min)} or more`
      : `from ${String(min)} to ${String(max)}`;
  return new InvalidArgumentError(
    `Invalid ${name} ${display(value)}: expected an integer ${range}`,
  );
}

/** Returns the error for an on/off option that isn't `true` or `false`, or `undefined` for one that is; `name` names the option in the message. */
export function flagProblem(
  value: unknown,
  name: string,
): InvalidArgumentError | undefined {
  return value === true || value === false
    ? undefined
    : new InvalidArgumentError(
        `Invalid ${name} option ${display(value)}: expected true or false`,
      );
}

/** Returns the error for options that aren't an object, or are an array, or `undefined` for options that are an object; `example` shows valid options in the message. An array is rejected because it's never options, and is easy to pass by mistake, such as a suit order in place of `{ suitOrder }`. */
export function optionsProblem(
  value: unknown,
  example: string,
): InvalidArgumentError | undefined {
  return typeof value === "object" && value !== null && !Array.isArray(value)
    ? undefined
    : new InvalidArgumentError(
        `Invalid options ${display(value)}: expected an object, such as ${example}`,
      );
}

/** Returns the error for a position that isn't an integer from 0 to `size` or one of the `named` values, or `undefined` for one that is; `constant` names their constant in the message. */
export function positionProblem(
  value: unknown,
  size: number,
  named: Readonly<Record<string, string>>,
  constant: string,
): InvalidArgumentError | undefined {
  const names = Object.keys(named);
  return isInteger(value, 0, size) ||
    names.some((name) => named[name] === value)
    ? undefined
    : new InvalidArgumentError(
        `Invalid position ${display(value)}: expected an integer from 0 to ${String(size)}, ${names.map((name) => `${constant}.${name}`).join(" or ")}`,
      );
}

/** Options with a `random` option, shown in the error for options that aren't an object by every operation that takes one. */
export const RANDOM_OPTIONS_EXAMPLE = "{ random: seededRandom(42) }";

/** Returns the error for a `random` option that's neither a function nor `undefined`, or `undefined` for one that is. */
export function randomProblem(
  value: unknown,
): InvalidArgumentError | undefined {
  return value === undefined || typeof value === "function"
    ? undefined
    : new InvalidArgumentError(
        `Invalid random option ${display(value)}: expected a random source, a function returning a number from 0 up to 1`,
      );
}

/** Reads a stack's length once and returns it, or the error for a stack that isn't an array, or whose length isn't an integer from 0 to 2³² − 1, as only a Proxy's can be; `name` names it in the message, such as "cards" or "discard pile". Every check and copy then takes the size returned, so a Proxy can't give a check one length and the operation another (ADR 0004). A length of -0 comes back as 0. */
export function readSize(
  value: unknown,
  name = "stack",
): InvalidArgumentError | number {
  if (!Array.isArray(value)) {
    return new InvalidArgumentError(
      `Invalid ${name} ${display(value)}: expected an array of cards`,
    );
  }
  const size: unknown = value.length;
  return isInteger(size, 0, MAX_ARRAY_LENGTH)
    ? (size as number) || 0
    : new InvalidArgumentError(
        `Invalid ${name} ${display(value)}: its length ${display(size)} isn't one an array can have`,
      );
}

/** Returns the error for a stack of `size` cards, as `readSize` read it, that holds fewer than `needed`, or `undefined` for one holding enough. */
export function shortfall(
  needed: number,
  size: number,
): InsufficientCardsError | undefined {
  return needed > size ? new InsufficientCardsError(needed, size) : undefined;
}

/** Returns the error for a size that isn't an integer of 1 or more or the `named` value, or `undefined` for one that is; `constant` names the value in the message. */
export function sizeProblem(
  value: unknown,
  name: string,
  named: string,
  constant: string,
): InvalidArgumentError | undefined {
  return value === named || isInteger(value, 1)
    ? undefined
    : new InvalidArgumentError(
        `Invalid ${name} ${display(value)}: expected an integer of 1 or more, or ${constant}`,
      );
}

/** Returns the error for a stack that isn't an array, named as `name` in the message, such as "remainder" where a call takes two stacks; or `undefined` for one that is. */
export function namedStackProblem(
  value: unknown,
  name: string,
): InvalidArgumentError | undefined {
  return Array.isArray(value)
    ? undefined
    : new InvalidArgumentError(
        `Invalid ${name} ${display(value)}: expected an array of cards`,
      );
}

/** Returns the error for compact-string text that isn't a string, or `undefined` for text that is; `example` shows valid text in the message. */
export function textProblem(
  value: unknown,
  example: string,
): InvalidArgumentError | undefined {
  return typeof value === "string"
    ? undefined
    : new InvalidArgumentError(
        `Invalid text ${display(value)}: expected a string, such as ${JSON.stringify(example)}`,
      );
}

/** Returns the error for `value`, named `name` in the message, when `total` is more than 2³² − 1 cards, or `undefined` when it isn't; `describe` says what would hold them, such as "6 decks of 52 cards", and is called only when they don't fit. */
export function cardTotalProblem(
  total: number,
  name: string,
  value: unknown,
  describe: () => string,
): InvalidArgumentError | undefined {
  return total > MAX_ARRAY_LENGTH
    ? new InvalidArgumentError(
        `Invalid ${name} ${display(value)}: ${describe()} would hold more cards than an array can`,
      )
    : undefined;
}

/** A trait of a card that an order lists: its rank or its suit. */
export type Trait = "rank" | "suit";

/** Returns the error for a card, named as `name`, whose rank or suit, as `trait` says, is `actual` and has no place in its order; `verb` says what couldn't be done to it. */
export function notInOrder(
  verb: string,
  name: string,
  trait: Trait,
  actual: unknown,
): InvalidArgumentError {
  return new InvalidArgumentError(
    `Can't ${verb} ${name}: its ${trait} ${display(actual)} isn't in the ${trait} order`,
  );
}

/** Returns the error for a rank that isn't a standard rank; `where` says where its card was, such as " at position 3 of the stack". */
export function unknownRank(value: unknown, where = ""): InvalidCardError {
  return new InvalidCardError(
    `Unknown rank ${display(value)}${where}: expected "A", "2" to "10", "J", "Q" or "K"`,
  );
}

/** Returns the error for a suit that isn't a standard suit; `where` says where its card was, as for {@link unknownRank}. */
export function unknownSuit(value: unknown, where = ""): InvalidCardError {
  return new InvalidCardError(
    `Unknown suit ${display(value)}${where}: expected "S", "H", "D" or "C"`,
  );
}
