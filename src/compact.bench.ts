import { it } from "vitest";

import { decks } from "../test/helpers.ts";
import { formatStack } from "./compact.ts";
import { Notation } from "./notation.ts";
import { standard52 } from "./presets/standard52.ts";

const deck = standard52();

/** Six decks' worth of cards, as many blackjack games deal from. */
const sixDecks = decks(6);

// The fixture is renamed because the lint rules for Vitest's old top-level
// `bench()` would treat each `bench(...)` here as a test.
it("formatting 52 cards", async ({ bench: benchmark }) => {
  await benchmark.compare(
    benchmark("Notation.SHORT", () => {
      formatStack(deck);
    }),
    benchmark("Notation.SYMBOL", () => {
      formatStack(deck, { notation: Notation.SYMBOL });
    }),
    benchmark("Notation.UNICODE_CHARACTER", () => {
      formatStack(deck, { notation: Notation.UNICODE_CHARACTER });
    }),
  );
});

it("formatting 312 cards", async ({ bench: benchmark }) => {
  await benchmark.compare(
    benchmark("Notation.SHORT", () => {
      formatStack(sixDecks);
    }),
    benchmark("Notation.SYMBOL", () => {
      formatStack(sixDecks, { notation: Notation.SYMBOL });
    }),
    benchmark("Notation.UNICODE_CHARACTER", () => {
      formatStack(sixDecks, { notation: Notation.UNICODE_CHARACTER });
    }),
  );
});
