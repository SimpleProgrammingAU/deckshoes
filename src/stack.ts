import type { Card } from "./card.ts";

/**
 * A stack of cards: a readonly array whose first element is the top.
 *
 * `stack[0]` is the next card drawn, and `stack.length` is how many cards
 * there are. Decks, hands and piles are all stacks, and every stack operation
 * works on all of them. Operations accept any array of cards, frozen or not,
 * because they never change their input, and every stack they return is a plain
 * frozen array.
 *
 * An array here is one whose `length` is an integer from 0 to 2³² − 1, as every
 * real array's is. Only a Proxy's can be anything else, and an operation throws
 * `INVALID_ARGUMENT` for one, as it does for a value that isn't an array. Each
 * operation reads a stack's length once.
 *
 * Stack operations are generic over the card type, so a stack can hold copies,
 * and cards that aren't standard cards.
 *
 * @typeParam C - The type of card the stack holds: a standard {@link Card}
 * unless you say otherwise.
 *
 * @example
 * ```ts
 * import {
 *   card,
 *   type Card,
 *   type CardStack,
 *   seededRandom,
 *   shuffle,
 * } from "deckshoes";
 *
 * const hand: CardStack = [card("A", "S"), card("10", "H")];
 * hand[0]; // => { rank: "A", suit: "S", color: "black" }
 * hand.length; // => 2
 *
 * // Stacks that operations return are frozen.
 * const shuffled = shuffle(hand, { random: seededRandom(42) });
 * Object.isFrozen(shuffled); // => true
 *
 * // They're plain arrays, even when the stack is an Array subclass.
 * class Pile extends Array<Card> {}
 * const fromPile = shuffle(Pile.from(hand), { random: seededRandom(42) });
 * Object.getPrototypeOf(fromPile) === Array.prototype; // => true
 * ```
 *
 * @since 1.0.0
 */
export type CardStack<C = Card> = readonly C[];
