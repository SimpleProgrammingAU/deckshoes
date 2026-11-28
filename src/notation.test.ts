import fc, { type Arbitrary } from "fast-check";
import { describe, expect, it } from "vitest";

import { asText, standardPairs, thrownBy } from "../test/helpers.ts";
import { type Card, card, type Rank, type Suit } from "./card.ts";
import { isDeckshoesError } from "./errors.ts";
import { rankName, suitName } from "./names.ts";
import {
  formatCard,
  type FormatCardOptions,
  Notation,
  parseCard,
  tryParseCard,
} from "./notation.ts";
import { standard52 } from "./presets/standard52.ts";

// Written out here rather than imported, so the tests don't share the
// implementation's tables.
const SYMBOLS: Readonly<Record<Suit, string>> = {
  C: "♣",
  D: "♦",
  H: "♥",
  S: "♠",
};

const OUTLINE_SYMBOLS: Readonly<Record<Suit, string>> = {
  C: "♧",
  D: "♢",
  H: "♡",
  S: "♤",
};

/** U+1F0A0, the card back, where Unicode's Playing Cards block starts. */
const BLOCK_START = 0x1_f0_a0;

/** U+1F0FF, the last code point in the Playing Cards block. */
const BLOCK_END = 0x1_f0_ff;

/** Where each suit's row of 16 starts in the Playing Cards block, from the Unicode chart. */
const CHARACTER_ROWS: Readonly<Record<Suit, number>> = {
  C: 0x1_f0_d0,
  D: 0x1_f0_c0,
  H: 0x1_f0_b0,
  S: 0x1_f0_a0,
};

/** Where each rank sits in its suit's row, from the Unicode chart. The knight, at 0xC, is skipped. */
const CHARACTER_COLUMNS: Readonly<Record<Rank, number>> = {
  A: 0x1,
  2: 0x2,
  3: 0x3,
  4: 0x4,
  5: 0x5,
  6: 0x6,
  7: 0x7,
  8: 0x8,
  9: 0x9,
  10: 0xa,
  J: 0xb,
  Q: 0xd,
  K: 0xe,
};

/** Returns a card's Unicode character, from the Playing Cards block. */
function characterOf(rank: Rank, suit: Suit): string {
  return String.fromCodePoint(CHARACTER_ROWS[suit] + CHARACTER_COLUMNS[rank]);
}

/** Every code point in the Playing Cards block, as text. */
const BLOCK = Array.from({ length: BLOCK_END - BLOCK_START + 1 }, (_, i) =>
  String.fromCodePoint(BLOCK_START + i),
);

/** U+FE0E, which asks for a character to be shown as text. */
const TEXT_SELECTOR = String.fromCodePoint(0xfe_0e);

/** U+FE0F, which asks for a character to be shown as an emoji. */
const EMOJI_SELECTOR = String.fromCodePoint(0xfe_0f);

/** U+212A, the Kelvin sign, which looks like K and lower-cases to k. */
const KELVIN_SIGN = String.fromCodePoint(0x21_2a);

/** Every notation, as the test lists them. */
const NOTATIONS = [
  Notation.SHORT,
  Notation.SYMBOL,
  Notation.NAME,
  Notation.UNICODE_CHARACTER,
] as const;

/** Lets a test pass a value that isn't a card, as untyped callers can. */
function asCard(value: unknown): Card {
  return value as Card;
}

/** Lets a test pass options that the types rule out. */
function asFormatCardOptions(value: unknown): FormatCardOptions {
  return value as FormatCardOptions;
}

/** Lower-cases A–Z only, as parsing does. */
function lowerAZ(text: string): string {
  return text.replaceAll(/[A-Z]/gu, (letter) => letter.toLowerCase());
}

/**
 * Every form parseCard's doc comment lists, lower-cased for A–Z, with the card
 * it names: short and symbol notation with 10 or T for ten, outline symbols,
 * one variation selector after a symbol, names, and Unicode characters
 * (ADR 0011).
 */
function documentedForms(): ReadonlyMap<string, Card> {
  const forms = new Map<string, Card>();
  for (const [rank, suit] of standardPairs) {
    const named = card(rank, suit);
    const name = `${rankName(rank)} of ${suitName(suit)}`;
    forms.set(lowerAZ(name), named);
    forms.set(characterOf(rank, suit), named);
    for (const written of rank === "10" ? ["10", "t"] : [lowerAZ(rank)]) {
      forms.set(`${written}${lowerAZ(suit)}`, named);
      for (const symbol of [SYMBOLS[suit], OUTLINE_SYMBOLS[suit]]) {
        for (const selector of ["", TEXT_SELECTOR, EMOJI_SELECTOR]) {
          forms.set(`${written}${symbol}${selector}`, named);
        }
      }
    }
  }
  return forms;
}

/** Ranks and near misses, for short and symbol notation in {@link nearCardText}. */
const RANK_PIECES = ["", KELVIN_SIGN, ..."A 2 9 10 T J Q K 1 11 0".split(" ")];

/** Suits, symbols and near misses, for short and symbol notation in {@link nearCardText}. */
const SUIT_PIECES = ["", ..."S H D C X ♠ ♥ ♦ ♣ ♤ ♡ ♢ ♧ ❤".split(" ")];

/** What can come after a suit, right and wrong, in {@link nearCardText}. */
const ENDINGS = ["", " ", "S", TEXT_SELECTOR, EMOJI_SELECTOR].flatMap(
  (ending) => [ending, `${ending}${EMOJI_SELECTOR}`],
);

/** Rank names and near misses, for names in {@link nearCardText}. */
const RANK_WORDS = [
  `${KELVIN_SIGN}ing`,
  ..."Ace Two Three Four Five Six Seven Eight Nine Ten Jack Queen King".split(
    " ",
  ),
  ..."Tens A 10 T".split(" "),
];

/** Suit names and near misses, for names in {@link nearCardText}. */
const SUIT_WORDS =
  "Spades Hearts Diamonds Clubs Spade Heart Diamond Club Spadess ♠ S".split(
    " ",
  );

/** Text made of pieces of cards' text and near misses, in any case, shaped like short and symbol notation, like a name, or like a Unicode character, so parsing often succeeds and often fails. */
function nearCardText(): Arbitrary<string> {
  const written = fc.tuple(
    fc.constantFrom(...RANK_PIECES),
    fc.constantFrom("", " "),
    fc.constantFrom(...SUIT_PIECES),
    fc.constantFrom(...ENDINGS),
  );
  const named = fc.tuple(
    fc.constantFrom(...RANK_WORDS),
    fc.constantFrom(" of ", "  of ", " ", "of", " of the "),
    fc.constantFrom(...SUIT_WORDS),
    fc.constantFrom("", " ", "s"),
  );
  const character = fc.tuple(
    fc.constantFrom(...BLOCK),
    fc.constantFrom(...ENDINGS),
  );
  return fc.mixedCase(
    fc.oneof(written, named, character).map((parts) => parts.join("")),
  );
}

describe("formatCard", () => {
  it("writes every card in short notation, which is the default", () => {
    for (const [rank, suit] of standardPairs) {
      expect(formatCard(card(rank, suit))).toBe(`${rank}${suit}`);
      expect(formatCard(card(rank, suit), { notation: Notation.SHORT })).toBe(
        `${rank}${suit}`,
      );
    }
  });

  it("writes every card in symbol notation", () => {
    for (const [rank, suit] of standardPairs) {
      expect(formatCard(card(rank, suit), { notation: Notation.SYMBOL })).toBe(
        `${rank}${SYMBOLS[suit]}`,
      );
    }
  });

  it("writes every card's name from rankName and suitName", () => {
    for (const [rank, suit] of standardPairs) {
      expect(formatCard(card(rank, suit), { notation: Notation.NAME })).toBe(
        `${rankName(rank)} of ${suitName(suit)}`,
      );
    }
  });

  it("writes every card as its Unicode character, one code point long", () => {
    for (const [rank, suit] of standardPairs) {
      const written = formatCard(card(rank, suit), {
        notation: Notation.UNICODE_CHARACTER,
      });
      expect(written).toBe(characterOf(rank, suit));
      expect(Array.from(written)).toHaveLength(1);
    }
  });

  it.each([
    ["A", "S", "1F0A1"],
    ["10", "H", "1F0BA"],
    ["J", "D", "1F0CB"],
    // The queen and king come after the knight, which is at column C.
    ["Q", "C", "1F0DD"],
    ["K", "S", "1F0AE"],
  ] as const)("writes %s%s as U+%s", (rank, suit, hex) => {
    expect(
      formatCard(card(rank, suit), { notation: Notation.UNICODE_CHARACTER }),
    ).toBe(String.fromCodePoint(Number.parseInt(hex, 16)));
  });

  it.each([
    ["A", "S", "AS", "A♠", "Ace of Spades", "🂡"],
    ["10", "H", "10H", "10♥", "Ten of Hearts", "🂺"],
    ["Q", "D", "QD", "Q♦", "Queen of Diamonds", "🃍"],
    ["2", "C", "2C", "2♣", "Two of Clubs", "🃒"],
  ] as const)(
    "writes %s%s as %s, %s, %s and %s",
    (rank, suit, short, symbol, name, character) => {
      const written = NOTATIONS.map((notation) =>
        formatCard(card(rank, suit), { notation }),
      );
      expect(written).toStrictEqual([short, symbol, name, character]);
    },
  );

  it.each([
    ["no options", undefined],
    ["empty options", {}],
    ["notation set to undefined", { notation: undefined }],
  ] as const)("uses short notation with %s", (_label, options) => {
    expect(formatCard(card("10", "H"), options)).toBe("10H");
  });
});

describe("formatCard with input that isn't valid", () => {
  it.each([
    ["an object literal", { color: "black", rank: "A", suit: "S" }],
    ["an object spread from a card", { ...card("A", "S") }],
    ["a structured clone", structuredClone(card("A", "S"))],
    ["a card's text", "AS"],
    ["null", null],
    ["undefined", undefined],
  ])("rejects %s as the card", (_label, value) => {
    expect(thrownBy(() => formatCard(asCard(value)))).toMatchObject({
      code: "INVALID_CARD",
    });
  });

  it.each([
    ["null", null],
    ["a number", 1],
    ["a notation", "symbol"],
    ["true", true],
    ["an array", ["symbol"]],
  ])("rejects %s in place of the options object", (_label, options) => {
    expect(
      thrownBy(() => formatCard(card("A", "S"), asFormatCardOptions(options))),
    ).toMatchObject({ code: "INVALID_ARGUMENT" });
  });

  it.each([
    ["a constant's key", "SHORT"],
    ["an unknown notation", "long"],
    ["an empty string", ""],
    ["a number", 1],
    ["null", null],
    ["an object", {}],
  ])("rejects %s as the notation", (_label, notation) => {
    expect(
      thrownBy(() =>
        formatCard(card("A", "S"), asFormatCardOptions({ notation })),
      ),
    ).toMatchObject({ code: "INVALID_ARGUMENT" });
  });

  it("gives the Unicode character notation's value in the message, since it has a space", () => {
    expect(
      thrownBy(() =>
        formatCard(
          card("A", "S"),
          asFormatCardOptions({ notation: "unicode_character" }),
        ),
      ),
    ).toMatchObject({
      code: "INVALID_ARGUMENT",
      message:
        'Invalid notation option "unicode_character": expected Notation.SHORT, Notation.SYMBOL, Notation.NAME or Notation.UNICODE_CHARACTER ("unicode character")',
    });
  });

  it("checks the card before the options", () => {
    expect(
      thrownBy(() => formatCard(asCard({}), asFormatCardOptions(null))),
    ).toMatchObject({ code: "INVALID_CARD" });
  });

  it("reads the notation once", () => {
    let reads = 0;
    const options = {
      get notation() {
        reads++;
        return Notation.SYMBOL;
      },
    };
    expect(formatCard(card("K", "C"), options)).toBe("K♣");
    expect(reads).toBe(1);
  });
});

describe("parseCard", () => {
  it.each([
    ["AS", "A", "S"],
    ["as", "A", "S"],
    ["aS", "A", "S"],
    ["As", "A", "S"],
    ["10h", "10", "H"],
    ["10H", "10", "H"],
    ["Th", "10", "H"],
    ["TH", "10", "H"],
    ["th", "10", "H"],
    ["kd", "K", "D"],
    ["2c", "2", "C"],
    ["A♠", "A", "S"],
    ["a♠", "A", "S"],
    ["10♥", "10", "H"],
    ["T♥", "10", "H"],
    ["t♥", "10", "H"],
    ["Q♦", "Q", "D"],
    ["j♣", "J", "C"],
    ["A♤", "A", "S"],
    ["10♡", "10", "H"],
    ["T♢", "10", "D"],
    ["k♧", "K", "C"],
    [`Q♥${EMOJI_SELECTOR}`, "Q", "H"],
    [`Q♥${TEXT_SELECTOR}`, "Q", "H"],
    [`q♡${EMOJI_SELECTOR}`, "Q", "H"],
    [`T♠${TEXT_SELECTOR}`, "10", "S"],
    ["Ace of Spades", "A", "S"],
    ["ace of spades", "A", "S"],
    ["ACE OF SPADES", "A", "S"],
    ["aCe Of sPaDeS", "A", "S"],
    ["Ten of Hearts", "10", "H"],
    ["Queen of Diamonds", "Q", "D"],
    ["Two of Clubs", "2", "C"],
    ["🂡", "A", "S"],
    ["🂺", "10", "H"],
    ["🃍", "Q", "D"],
    ["🃒", "2", "C"],
  ] as const)("reads %j", (text, rank, suit) => {
    expect(parseCard(text)).toBe(card(rank, suit));
    expect(tryParseCard(text)).toBe(card(rank, suit));
  });

  it("reads every documented form, in lower and upper case", () => {
    for (const [form, named] of documentedForms()) {
      expect(parseCard(form)).toBe(named);
      expect(parseCard(form.toUpperCase())).toBe(named);
    }
  });

  it("reads every card back from every notation", () => {
    for (const [rank, suit] of standardPairs) {
      for (const notation of NOTATIONS) {
        const written = formatCard(card(rank, suit), { notation });
        expect(parseCard(written)).toBe(card(rank, suit));
      }
    }
  });

  it("reads back any card written in any notation, in any case", () => {
    const written = fc
      .tuple(fc.constantFrom(...standard52()), fc.constantFrom(...NOTATIONS))
      .chain(([original, notation]) =>
        fc.tuple(
          fc.constant(original),
          fc.mixedCase(fc.constant(formatCard(original, { notation }))),
        ),
      );
    fc.assert(
      fc.property(written, ([original, text]) => {
        expect(parseCard(text)).toBe(original);
      }),
    );
  });

  it("names the input in the message, escaping characters such as a no-break space and cutting long input short", () => {
    expect(thrownBy(() => parseCard("ZZ"))).toMatchObject({
      message:
        'Unknown card "ZZ": expected text such as "AS", "10H", "A♠" or "Ace of Spades"',
    });
    // A no-break space, as text copied from a web page can hold.
    expect(thrownBy(() => parseCard("A\u{A0}S"))).toMatchObject({
      message: expect.stringContaining(
        String.raw`Unknown card "A\u{A0}S":`,
      ) as unknown,
    });
    expect(thrownBy(() => parseCard("x".repeat(1_000_000)))).toMatchObject({
      message: expect.stringMatching(
        new RegExp(`^Unknown card "${"x".repeat(30)}"…:`, "u"),
      ) as unknown,
    });
  });
});

describe("parseCard and tryParseCard with text that isn't a card", () => {
  it.each([
    ["an empty string", ""],
    ["a space before", " AS"],
    ["a space after", "AS "],
    ["a newline after", "AS\n"],
    ["a space inside", "A S"],
    ["a space before a symbol", "A ♠"],
    ["1 for ace", "1S"],
    ["11", "11S"],
    ["a suit that isn't standard", "AX"],
    ["the suit first", "SA"],
    ["a rank alone", "10"],
    ["a suit alone", "S"],
    ["a symbol alone", "♠"],
    ["two cards", "AS KD"],
    ["two variation selectors", `A♠${EMOJI_SELECTOR}${EMOJI_SELECTOR}`],
    ["a variation selector before the symbol", `A${EMOJI_SELECTOR}♠`],
    ["a variation selector after a letter", `AS${EMOJI_SELECTOR}`],
    ["a singular suit name", "Ace of Spade"],
    ["two spaces in a name", "Ace  of Spades"],
    ["a name without of", "Ace Spades"],
    ["10 in a name", "10 of Spades"],
    ["T in a name", "T of Spades"],
    ["a rank's letter in a name", "A of Spades"],
    ["a symbol in a name", "Ace of ♠"],
    ["the Kelvin sign for K", `${KELVIN_SIGN}S`],
    ["the Kelvin sign in a name", `${KELVIN_SIGN}ing of Spades`],
    ["full-width letters", "ＡＳ"],
    ["the card back", "🂠"],
    ["a knight", "🂬"],
    ["the red joker", "🂿"],
    ["the black joker", "🃏"],
    ["the black joker as an emoji", `🃏${EMOJI_SELECTOR}`],
    ["the white joker", "🃟"],
    ["the fool", "🃠"],
    [
      "a code point the block leaves unassigned",
      String.fromCodePoint(0x1_f0_af),
    ],
    ["a text selector after a Unicode character", `🂡${TEXT_SELECTOR}`],
    ["an emoji selector after a Unicode character", `🂡${EMOJI_SELECTOR}`],
    ["a space after a Unicode character", "🂡 "],
    ["a rank before a Unicode character", "A🂡"],
    ["two Unicode characters", "🂡🂮"],
    ["half a Unicode character", "🂡".slice(0, 1)],
    ["a joker", "Joker"],
    ["a prototype key", "constructor"],
    ["__proto__", "__proto__"],
    ["a long string", "AS".repeat(1000)],
  ])("rejects %s", (_label, text) => {
    expect(thrownBy(() => parseCard(text))).toMatchObject({
      code: "INVALID_CARD",
    });
    expect(tryParseCard(text)).toBeUndefined();
  });

  it.each([
    ["a number", 10],
    ["null", null],
    ["undefined", undefined],
    ["an object", {}],
    ["an array", ["A", "S"]],
    ["a String object", new Object("AS")],
    ["a card", card("A", "S")],
  ])("rejects %s, which isn't text", (_label, value) => {
    expect(thrownBy(() => parseCard(asText(value)))).toMatchObject({
      code: "INVALID_CARD",
    });
    expect(tryParseCard(asText(value))).toBeUndefined();
  });

  it("reads only the standard cards' Unicode characters from the Playing Cards block", () => {
    const expected = new Map(
      standardPairs.map(
        ([rank, suit]) => [characterOf(rank, suit), card(rank, suit)] as const,
      ),
    );
    expect(expected.size).toBe(52);
    const read = new Map(
      BLOCK.flatMap((text) => {
        const found = tryParseCard(text);
        return found === undefined ? [] : [[text, found] as const];
      }),
    );
    expect(read).toStrictEqual(expected);
    const others = BLOCK.filter((text) => !expected.has(text));
    expect(others).toHaveLength(44);
    for (const text of others) {
      expect(thrownBy(() => parseCard(text))).toMatchObject({
        code: "INVALID_CARD",
      });
    }
  });

  it("reads nothing but the documented forms", () => {
    const forms = documentedForms();
    fc.assert(
      fc.property(fc.oneof(nearCardText(), fc.string()), (text) => {
        const found = tryParseCard(text);
        // Text that parses has to be a documented form of the card it gives.
        const expected =
          found === undefined ? undefined : forms.get(lowerAZ(text));
        expect(found).toBe(expected);
      }),
      { numRuns: 1000 },
    );
  });

  it("gives undefined from tryParseCard exactly when parseCard throws", () => {
    fc.assert(
      fc.property(
        fc.oneof(fc.anything(), fc.string(), nearCardText()),
        (value) => {
          const found = tryParseCard(asText(value));
          let parsed: Card | undefined;
          let thrown: unknown;
          try {
            parsed = parseCard(asText(value));
          } catch (error) {
            thrown = error;
          }
          expect(parsed).toBe(found);
          expect(
            found === undefined
              ? isDeckshoesError(thrown, "INVALID_CARD")
              : thrown === undefined,
          ).toBe(true);
        },
      ),
    );
  });
});
