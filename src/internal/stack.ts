import type { CardStack } from "../stack.ts";

/** Copies part of a stack into a new plain array by index, from `start` up to `end`, so nothing on the array (`slice`, species, constructor, iterator) can change what's copied. `end` is never read from the stack: pass the size `readSize` read, so its length is read once. */
export function copyStack<C>(
  stack: CardStack<C>,
  start: number,
  end: number,
): C[] {
  // eslint-disable-next-line unicorn/no-new-array -- sized up front, because growing a literal with push is slower
  const copy = new Array<C>(end - start);
  for (let i = start; i < end; i++) copy[i - start] = stack[i] as C;
  return copy;
}

/** Takes the topmost copy of each of `cards` out of a stack of `size` cards by index, matching as `includes` does, and returns the index in `cards`, which holds `count`, of the first one with no copy left (-1 when every one had a copy) and, if `keepLeft` is true, the cards left; otherwise `left` is empty and the scan stops once every card has a copy. Only the first `size + 1` of `cards` are read, once each: a stack of `size` cards can't hold a copy for more, so the first with none is among them, and the copy of `cards` is never longer than the stack. */
export function removeTopmost<C>(
  stack: CardStack<C>,
  size: number,
  cards: CardStack<C>,
  count: number,
  keepLeft: boolean,
): { left: C[]; missing: number } {
  // The cards are read once, into a copy, so the walk back below sees the
  // cards this first pass counts, however a Proxy reads them. Past the first
  // `size + 1`, none can change which comes first with no copy.
  const read = Math.min(count, size + 1);
  const wantedCards = copyStack(cards, 0, read);
  // How many copies of each card are still to be removed. A Map compares keys
  // with SameValueZero, as `includes` does.
  const wanted = new Map<C, number>();
  for (let i = 0; i < read; i++) {
    const card = wantedCards[i] as C;
    wanted.set(card, (wanted.get(card) ?? 0) + 1);
  }

  let unmatched = read;
  const left: C[] = [];
  for (let i = 0; i < size && (keepLeft || unmatched > 0); i++) {
    const card = stack[i] as C;
    const still = wanted.get(card) ?? 0;
    if (still > 0) {
      wanted.set(card, still - 1);
      unmatched -= 1;
    } else if (keepLeft) {
      left.push(card);
    }
  }
  if (unmatched === 0) return { left, missing: -1 };

  // Copies are interchangeable, so the entries with no copy are the last of
  // each card's entries, as many as `wanted` still holds for it. Walking back
  // from the end marks them, and the last one marked comes first in `cards`.
  let missing = -1;
  for (let i = read - 1; i >= 0; i--) {
    const card = wantedCards[i] as C;
    // eslint-disable-next-line @typescript-eslint/no-non-null-assertion -- every card in `cards` is a key
    const short = wanted.get(card)!;
    if (short > 0) {
      wanted.set(card, short - 1);
      missing = i;
    }
  }
  return { left, missing };
}
