import fc, { type Arbitrary } from "fast-check";
import { describe, expect, it } from "vitest";

import type { CardStack } from "./stack.ts";

import {
  arraySubclasses,
  asStack,
  countingReads,
  invalidLengths,
  isPlainFrozen,
  nonArrays,
  sameValues,
  sparseStacks,
  stacks,
  stacksWithCards,
  stacksWithCounts,
  thrownBy,
  withLength,
} from "../test/helpers.ts";
import { type Card, card } from "./card.ts";
import { insert } from "./cut.ts";
import { standard52 } from "./presets/standard52.ts";
import { contains, count, remove } from "./remove.ts";

const ACE = card("A", "S");
const KING = card("K", "H");
const TEN = card("10", "D");
const QUEEN = card("Q", "C");
const hand = [ACE, KING, TEN];

/** A stack with cards that are sometimes all in it and sometimes not, including short ones of just three cards, where copies interleave and a copy too few is common. */
function stacksWithAnyCards(): Arbitrary<{ cards: Card[]; stack: Card[] }> {
  const few = fc.array(fc.constantFrom(ACE, KING, TEN), { maxLength: 8 });
  return fc.oneof(
    stacksWithCards(),
    fc.record({ cards: stacks(), stack: stacks() }),
    fc.record({ cards: few, stack: few }),
  );
}

/** What `run` returns, or the code and message of the error it throws, so a test can compare either without a branch. */
function outcomeOf(
  run: () => unknown,
): { code: unknown; message: unknown } | { value: unknown } {
  try {
    return { value: run() };
  } catch (error) {
    const { code, message } = error as { code?: unknown; message?: unknown };
    return { code, message };
  }
}

/** What `remove` should give, worked out one entry at a time with `findIndex` and `splice`: the cards left, or the index of the first entry with no copy. */
function removeOracle(
  stack: readonly unknown[],
  cards: readonly unknown[],
): { left: unknown[] } | { missing: number } {
  const left = [...stack];
  for (const [missing, wanted] of cards.entries()) {
    // `includes` matches with SameValueZero, as `remove` should.
    const i = left.findIndex((value) => [wanted].includes(value));
    if (i === -1) return { missing };
    left.splice(i, 1);
  }
  return { left };
}

/** What `remove` gives when the oracle finds the entry at `missing` has no copy. */
function missingOutcome(missing: number): { code: string; message: string } {
  return {
    code: "INVALID_ARGUMENT",
    message: `Can't remove cards[${String(missing)}]: the stack has no copy of it left`,
  };
}

describe.each<
  readonly [
    name: "contains" | "remove",
    operation: (
      stack: CardStack<unknown>,
      cards: CardStack<unknown>,
    ) => unknown,
  ]
>([
  ["remove", remove],
  ["contains", contains],
])("%s", (name, operation) => {
  it("leaves the stack and cards unchanged, frozen or not", () => {
    fc.assert(
      fc.property(
        stacksWithAnyCards(),
        fc.boolean(),
        ({ cards: originalCards, stack: original }, frozen) => {
          const stack = frozen ? Object.freeze([...original]) : [...original];
          const cards = frozen
            ? Object.freeze([...originalCards])
            : [...originalCards];
          outcomeOf(() => operation(stack, cards));
          expect(sameValues(stack, original)).toBe(true);
          expect(sameValues(cards, originalCards)).toBe(true);
          expect(Object.isFrozen(stack)).toBe(frozen);
          expect(Object.isFrozen(cards)).toBe(frozen);
        },
      ),
    );
  });

  it.each(arraySubclasses())(
    "gives what a plain array gives for %s as the stack or the cards, frozen or not",
    (_label, make) => {
      fc.assert(
        fc.property(
          stacksWithCards(),
          fc.boolean(),
          ({ cards, stack }, frozen) => {
            const expected = operation(stack, cards);
            const given = (from: CardStack): CardStack =>
              frozen ? Object.freeze(make(from)) : make(from);
            expect(operation(given(stack), cards)).toStrictEqual(expected);
            expect(operation(stack, given(cards))).toStrictEqual(expected);
          },
        ),
      );
    },
  );

  it("reads a hole in the stack or the cards as undefined", () => {
    fc.assert(
      fc.property(sparseStacks(), sparseStacks(), (stack, cards) => {
        // Spreading turns each hole into undefined, and toStrictEqual tells them apart.
        expect(outcomeOf(() => operation(stack, cards))).toStrictEqual(
          outcomeOf(() => operation([...stack], [...cards])),
        );
      }),
    );
  });

  it("matches NaN with NaN and -0 with 0, as includes does", () => {
    expect(operation([NaN], [NaN])).toBeTruthy();
    expect(operation([0], [-0])).toBeTruthy();
    expect(operation([-0], [0])).toBeTruthy();
  });

  it.each(nonArrays())("rejects %s as the stack", (_label, stack) => {
    expect(thrownBy(() => operation(asStack(stack), []))).toMatchObject({
      code: "INVALID_ARGUMENT",
    });
  });

  it.each(nonArrays())("rejects %s as the cards", (_label, cards) => {
    expect(thrownBy(() => operation(hand, asStack(cards)))).toMatchObject({
      code: "INVALID_ARGUMENT",
    });
  });

  it.each(invalidLengths())(
    "rejects a stack or cards whose length is %s",
    (_label, length) => {
      expect(
        thrownBy(() => operation(withLength(hand, length), [])),
      ).toMatchObject({ code: "INVALID_ARGUMENT" });
      expect(
        thrownBy(() => operation(hand, withLength([], length))),
      ).toMatchObject({ code: "INVALID_ARGUMENT" });
    },
  );

  it.each([
    // contains stops once every card has a copy, before the ten.
    [
      "every card has a copy",
      [KING, ACE],
      { contains: [1, 1, 0], remove: [1, 1, 1] },
    ],
    [
      "a card has no copy",
      [KING, QUEEN],
      { contains: [1, 1, 1], remove: [1, 1, 1] },
    ],
  ])(
    "reads each length once, and each card it needs once, when %s",
    (_label, wanted, stackPositions) => {
      const stack = countingReads(hand);
      const cards = countingReads(wanted);
      outcomeOf(() => operation(stack.stack, cards.stack));
      expect(stack.reads).toStrictEqual({
        length: 1,
        positions: stackPositions[name],
      });
      expect(cards.reads).toStrictEqual({ length: 1, positions: [1, 1] });
    },
  );

  it("reads only as many of the cards as the stack holds, and one more", () => {
    // A stack of 1 card can't hold a copy for 2, so the first with none is
    // cards[0] or cards[1], and the rest can't change which.
    const cards = countingReads([ACE, ACE, ACE, ACE]);
    expect(outcomeOf(() => operation([ACE], cards.stack))).toStrictEqual(
      outcomeOf(() => operation([ACE], [ACE, ACE])),
    );
    expect(cards.reads.positions).toStrictEqual([1, 1, 0, 0]);
  });

  it("takes cards longer than any array the engine can fill", () => {
    // Copying every one of 2³² − 1 holes would throw a RangeError, or run
    // the process out of memory.
    const cards: unknown[] = [];
    cards.length = 2 ** 32 - 1;
    expect(outcomeOf(() => operation([ACE], cards))).toStrictEqual(
      outcomeOf(() => operation([ACE], [undefined, undefined])),
    );
  });

  it("gives what it gives for the cards as first read, when a card reads differently later", () => {
    // The king reads as an ace after its first read: read again, the king
    // that has no copy would look like the ace that has one.
    let kingReads = 0;
    const cards = new Proxy([KING], {
      get(target, key, receiver) {
        if (key === "0") {
          kingReads += 1;
          return kingReads === 1 ? KING : ACE;
        }
        return Reflect.get(target, key, receiver) as unknown;
      },
    });
    expect(outcomeOf(() => operation([ACE], cards))).toStrictEqual(
      outcomeOf(() => operation([ACE], [KING])),
    );
  });
});

describe("remove", () => {
  it("removes the topmost copy for each entry, as the oracle does", () => {
    fc.assert(
      fc.property(stacksWithCards(), ({ cards, stack }) => {
        const expected = removeOracle(stack, cards);
        expect(expected).toHaveProperty("left");
        const left = "left" in expected ? expected.left : [];
        expect(sameValues(remove(stack, cards), left)).toBe(true);
      }),
    );
  });

  it("removes from a stack of anything as the oracle does", () => {
    fc.assert(
      fc.property(
        stacksWithCards(fc.array(fc.anything())),
        ({ cards, stack }) => {
          const expected = removeOracle(stack, cards);
          const left = "left" in expected ? expected.left : [];
          expect(sameValues(remove(stack, cards), left)).toBe(true);
        },
      ),
    );
  });

  it("throws exactly when the oracle finds an entry with no copy, naming the first one", () => {
    fc.assert(
      fc.property(stacksWithAnyCards(), ({ cards, stack }) => {
        const expected = removeOracle(stack, cards);
        expect(outcomeOf(() => remove(stack, cards))).toStrictEqual(
          "left" in expected
            ? { value: expected.left }
            : missingOutcome(expected.missing),
        );
      }),
    );
  });

  it("gives back the stack after removing what was put on top", () => {
    fc.assert(
      fc.property(stacks(), stacks(), (stack, cards) => {
        expect(remove(insert(stack, cards, 0), cards)).toStrictEqual(stack);
      }),
    );
  });

  it("removes one copy for each entry, so two aces from two decks", () => {
    const twoDecks = [...standard52(), ...standard52()];
    const left = remove(twoDecks, [ACE, ACE]);
    expect(left).toHaveLength(102);
    expect(left).not.toContain(ACE);
    expect(remove(twoDecks, [ACE])).toHaveLength(103);
  });

  it("takes the topmost copy and keeps the order of what's left", () => {
    expect(remove([KING, ACE, TEN, ACE], [ACE])).toStrictEqual([
      KING,
      TEN,
      ACE,
    ]);
    expect(remove([ACE, KING, ACE, TEN], [TEN, ACE])).toStrictEqual([
      KING,
      ACE,
    ]);
  });

  it("returns a new frozen stack, even with no cards to remove", () => {
    const stack = Object.freeze([ACE, KING]);
    for (const cards of [[], [ACE], [ACE, KING]]) {
      const left = remove(stack, cards);
      expect(isPlainFrozen(left)).toBe(true);
      expect(left).not.toBe(stack);
    }
  });

  it.each(arraySubclasses())(
    "gives a plain frozen stack for %s",
    (_label, make) => {
      expect(isPlainFrozen(remove(make(hand), make([KING])))).toBe(true);
    },
  );

  it("names the first entry with no copy left by its index in the cards", () => {
    expect(thrownBy(() => remove(hand, [KING, QUEEN]))).toMatchObject({
      code: "INVALID_ARGUMENT",
      message: "Can't remove cards[1]: the stack has no copy of it left",
    });
    // Copies are interchangeable, so it's the second ace that has no copy.
    expect(
      (thrownBy(() => remove([ACE, KING], [ACE, KING, ACE, QUEEN])) as Error)
        .message,
    ).toBe("Can't remove cards[2]: the stack has no copy of it left");
    expect((thrownBy(() => remove([], [TEN, ACE])) as Error).message).toBe(
      "Can't remove cards[0]: the stack has no copy of it left",
    );
  });

  it("matches a hole on either side with a hole or undefined on the other", () => {
    // eslint-disable-next-line no-sparse-arrays -- a hole reads as undefined
    expect(remove([ACE, , KING], [undefined])).toStrictEqual([ACE, KING]);
    // eslint-disable-next-line no-sparse-arrays -- a hole reads as undefined
    expect(remove([ACE, undefined], [, ACE])).toStrictEqual([]);
  });

  it("throws for one copy too few, even when the other entries are there", () => {
    expect(thrownBy(() => remove([ACE, KING], [KING, ACE, ACE]))).toMatchObject(
      { code: "INVALID_ARGUMENT" },
    );
  });
});

describe("contains", () => {
  it("stops reading the stack once every card has a copy", () => {
    const read: string[] = [];
    const deck = new Proxy([...standard52()], {
      get(target, key, receiver) {
        if (typeof key === "string" && key !== "length") read.push(key);
        return Reflect.get(target, key, receiver) as unknown;
      },
    });
    expect(contains(deck, [card("A", "H"), card("3", "H")])).toBe(true);
    expect(read).toStrictEqual(["0", "1", "2"]);
  });

  it("is true exactly when remove doesn't throw", () => {
    fc.assert(
      fc.property(stacksWithAnyCards(), ({ cards, stack }) => {
        const removable = "value" in outcomeOf(() => remove(stack, cards));
        expect(contains(stack, cards)).toBe(removable);
      }),
    );
  });

  it("is true for no cards, even in an empty stack", () => {
    fc.assert(
      fc.property(stacks(), (stack) => {
        expect(contains(stack, [])).toBe(true);
      }),
    );
  });

  it("finds whatever was put in", () => {
    fc.assert(
      fc.property(stacksWithCounts(), stacks(), ({ count, stack }, cards) => {
        expect(contains(insert(stack, cards, count), cards)).toBe(true);
      }),
    );
  });

  it("counts copies, one for each entry", () => {
    const jack = card("J", "D");
    const queen = card("Q", "S");
    const pinochle = [jack, queen, ACE, jack, queen];
    expect(contains(pinochle, [jack, jack, queen, queen])).toBe(true);
    expect(contains(pinochle, [ACE])).toBe(true);
    expect(contains(pinochle, [ACE, ACE])).toBe(false);
    expect(contains(pinochle, [QUEEN])).toBe(false);
  });
});

describe("count", () => {
  it("counts the cards that match accepts", () => {
    fc.assert(
      fc.property(stacks(), fc.func(fc.boolean()), (stack, match) => {
        const accepted = stack.filter((each) => match(each));
        expect(count(stack, (each) => match(each))).toBe(accepted.length);
      }),
    );
  });

  it("calls match once for each card, top first, with the card alone", () => {
    fc.assert(
      fc.property(stacks(), (stack) => {
        const calls: unknown[][] = [];
        count(stack, (...args: unknown[]) => {
          calls.push(args);
          return true;
        });
        expect(calls).toStrictEqual(stack.map((each) => [each]));
      }),
    );
  });

  it("reads the stack's size once, as filter does, even if match changes it", () => {
    const growing = [ACE, KING, TEN];
    let calls = 0;
    const grown = count(growing, () => {
      calls += 1;
      growing.push(ACE);
      return true;
    });
    expect(grown).toBe(3);
    expect(calls).toBe(3);

    // Cards popped off the end read as undefined, as a hole does.
    const shrinking = [ACE, KING, TEN, QUEEN];
    const seen: unknown[] = [];
    count(shrinking, (each) => {
      seen.push(each);
      shrinking.pop();
      return true;
    });
    expect(seen).toStrictEqual([ACE, KING, undefined, undefined]);
  });

  it("counts a truthy return, as filter does", () => {
    expect(count(hand, () => 1)).toBe(3);
    expect(count(hand, (each) => each === KING && each)).toBe(1);
    expect(count(hand, () => "")).toBe(0);
    expect(count(hand, () => NaN)).toBe(0);
  });

  it("counts copies, holes and values of any kind", () => {
    expect(count([ACE, KING, ACE], (each) => each === ACE)).toBe(2);
    // eslint-disable-next-line no-sparse-arrays -- a hole reads as undefined
    expect(count([1, , 3], (each) => each === undefined)).toBe(1);
    expect(count([], () => true)).toBe(0);
  });

  it.each(arraySubclasses())(
    "gives what a plain array gives for %s",
    (_label, make) => {
      fc.assert(
        fc.property(stacks(), fc.func(fc.boolean()), (stack, match) => {
          expect(count(make(stack), (each) => match(each))).toBe(
            count(stack, (each) => match(each)),
          );
        }),
      );
    },
  );

  it("leaves the stack unchanged", () => {
    fc.assert(
      fc.property(stacks(), (original) => {
        const stack = [...original];
        count(stack, () => true);
        expect(stack).toStrictEqual(original);
      }),
    );
  });

  it("passes on whatever match throws, unchanged", () => {
    const thrown = new Error("Not a card I know");
    expect(
      thrownBy(() =>
        count(hand, () => {
          throw thrown;
        }),
      ),
    ).toBe(thrown);
  });

  it.each([
    ["undefined", undefined],
    ["null", null],
    ["true", true],
    ["a suit", "H"],
    ["an object", {}],
    ["an array of cards", [ACE]],
  ])("rejects %s as match, even on an empty stack", (_label, match) => {
    for (const stack of [hand, []]) {
      expect(
        thrownBy(() => count(stack, match as (each: Card) => unknown)),
      ).toMatchObject({ code: "INVALID_ARGUMENT" });
    }
  });

  it.each(invalidLengths())(
    "rejects a stack whose length is %s without calling match",
    (_label, length) => {
      let calls = 0;
      expect(
        thrownBy(() =>
          count(withLength(hand, length), () => {
            calls += 1;
            return true;
          }),
        ),
      ).toMatchObject({ code: "INVALID_ARGUMENT" });
      expect(calls).toBe(0);
    },
  );

  it("reads the length and each card once", () => {
    const { reads, stack } = countingReads(hand);
    count(stack, () => true);
    expect(reads).toStrictEqual({ length: 1, positions: [1, 1, 1] });
  });

  it.each(nonArrays())(
    "rejects %s as the stack without calling match",
    (_label, stack) => {
      let calls = 0;
      expect(
        thrownBy(() =>
          count(asStack(stack), () => {
            calls += 1;
            return true;
          }),
        ),
      ).toMatchObject({ code: "INVALID_ARGUMENT" });
      expect(calls).toBe(0);
    },
  );
});
