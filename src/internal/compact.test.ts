import { describe, expect, it } from "vitest";

import type { Card } from "../card.ts";

import { decks, short } from "../../test/helpers.ts";
import { card } from "../card.ts";
import { standard52 } from "../presets/standard52.ts";
import { CHUNK_SIZE, writeShoe, writeStack } from "./compact.ts";

const ACE = card("A", "S");

/**
 * The strings that doubling "x" gives, from "x" itself up to the last before
 * the runtime refuses the next doubling. Doubling makes a rope rather than a
 * copy, so they cost next to no memory, whatever the runtime's limit.
 */
function doublings(): string[] {
  const found = ["x"];
  let text = "x";
  for (;;) {
    try {
      text += text;
    } catch {
      return found;
    }
    found.push(text);
  }
}

const DOUBLINGS = doublings();

/** The longest of {@link DOUBLINGS}: half the runtime's longest string or more, so two of them never fit. */
const LONG = DOUBLINGS.at(-1) ?? "";

/**
 * The longest string the runtime allows: {@link LONG}, with each shorter
 * doubling added in turn if the text still fits. Like the doublings, it's a
 * rope.
 */
function longestString(): string {
  let text = LONG;
  for (let i = DOUBLINGS.length - 2; i >= 0; i--) {
    try {
      text += DOUBLINGS[i] ?? "";
    } catch {
      // Too long with this doubling, so leave it out.
    }
  }
  return text;
}

/** Writes every card as {@link LONG}, so two cards are too long for a string side by side. */
const writeLong = (): string => LONG;

/** The longest string the runtime allows, from {@link longestString}. */
const LONGEST = longestString();

const TWO = card("2", "S");

/** Writes the ace of spades as {@link LONGEST}, and every other card in short notation. */
const writeAceLongest = (one: Card): string =>
  one === ACE ? LONGEST : short(one);

/**
 * A full chunk of twos, then the ace of spades, which
 * {@link writeAceLongest} writes as the longest string there is. Joining a
 * chunk of one string gives the same string back, so each chunk joins at next
 * to no cost, and it's adding the second chunk to the first one's text that's
 * too long.
 */
const TOO_LONG = [...Array.from({ length: CHUNK_SIZE }, () => TWO), ACE];

describe("writeStack", () => {
  it.each([CHUNK_SIZE - 1, CHUNK_SIZE, CHUNK_SIZE + 1, 2 * CHUNK_SIZE + 1])(
    "writes %i cards with one space between each, across chunks too",
    (length) => {
      const deckCount = Math.ceil(length / standard52().length);
      const stack = decks(deckCount).slice(0, length);
      const text = writeStack(stack, stack.length, short, "the stack", {
        name: "stack",
        value: stack,
      });
      expect(text).toBe(stack.map((one) => short(one)).join(" "));
    },
  );

  it("writes cards that fit", () => {
    const text = writeStack([ACE], 1, writeLong, "the stack", {
      name: "stack",
      value: [ACE],
    });
    expect(typeof text === "string" && text.length).toBe(LONG.length);
  });

  it("names the owner when a later chunk makes the text too long", () => {
    expect(
      writeStack(TOO_LONG, TOO_LONG.length, writeAceLongest, "the stack", {
        name: "stack",
        value: TOO_LONG,
      }),
    ).toMatchObject({
      code: "INVALID_ARGUMENT",
      message:
        "Invalid stack (array): its compact string would be longer than this runtime allows",
    });
  });

  it("names a card that isn't one over the text being too long, when both are in one chunk", () => {
    const mixed = [ACE, ACE, "AS"];
    expect(
      writeStack(mixed, mixed.length, writeLong, "the stack", {
        name: "stack",
        value: mixed,
      }),
    ).toMatchObject({ code: "INVALID_CARD" });
  });

  it("names the position of a card that isn't one past the first chunk", () => {
    const stack = [...Array.from({ length: CHUNK_SIZE + 1 }, () => TWO), "AS"];
    expect(
      writeStack(stack, stack.length, short, "the stack", {
        name: "stack",
        value: stack,
      }),
    ).toMatchObject({
      message: expect.stringMatching(
        /^Invalid card "AS" at position 1025 of the stack:/u,
      ) as unknown,
    });
  });
});

describe("writeShoe", () => {
  it("writes a shoe whose parts fit together", () => {
    const text = writeShoe(
      { cards: [ACE], cutCard: 0, discardPile: [] },
      writeLong,
    );
    expect(typeof text === "string" && text.length).toBe(LONG.length + 4);
  });

  it("names the shoe when its cards are too long for a string", () => {
    expect(
      writeShoe(
        { cards: TOO_LONG, cutCard: 0, discardPile: [] },
        writeAceLongest,
      ),
    ).toMatchObject({
      code: "INVALID_ARGUMENT",
      message:
        "Invalid shoe (object): its compact string would be longer than this runtime allows",
    });
  });

  it("names the shoe when its discard pile is too long for a string", () => {
    expect(
      writeShoe(
        { cards: [], cutCard: 0, discardPile: TOO_LONG },
        writeAceLongest,
      ),
    ).toMatchObject({
      code: "INVALID_ARGUMENT",
      message:
        "Invalid shoe (object): its compact string would be longer than this runtime allows",
    });
  });

  it("names the shoe when its cards and discard pile fit apart but not together", () => {
    expect(
      writeShoe({ cards: [ACE], cutCard: 0, discardPile: [ACE] }, writeLong),
    ).toMatchObject({
      code: "INVALID_ARGUMENT",
      message:
        "Invalid shoe (object): its compact string would be longer than this runtime allows",
    });
  });
});
