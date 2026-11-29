import { spawnSync } from "node:child_process";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { describe, expect, it } from "vitest";

import { standard52 } from "../src/presets/standard52.ts";

const ROOT = path.join(import.meta.dirname, "..");

/** A module in `src/`, as the quoted URL a child process imports it by. */
function source(file: string): string {
  return JSON.stringify(pathToFileURL(path.join(ROOT, "src", file)).href);
}

/** How many new decks the child process writes, one after another: 2,080,000 cards. */
const DECKS = 40_000;

// The check runs in a child Node with a heap of its own, so this test lives
// here rather than beside src/compact.ts: nothing in src/ imports a Node.js
// built-in (CONTRIBUTING.md, Code rules).
describe("formatStack", () => {
  // A concatenation for each card kept a rope node for each, about 56 bytes
  // in V8, so two million cards needed over 110 MB, and ran a 64 MB heap out
  // of memory, which no catch can stop (#93). Written a chunk at a time, the
  // text takes about 6 MB.
  it("writes 40,000 decks' worth of cards in a 64 MB heap", () => {
    const script = `
      import { formatStack } from ${source("compact.ts")};
      import { standard52 } from ${source("presets/standard52.ts")};
      const deck = standard52();
      const cards = Array.from({ length: ${String(DECKS)} * deck.length }, (_, i) => deck[i % deck.length]);
      process.stdout.write(String(formatStack(cards).length));
    `;
    const child = spawnSync(
      process.execPath,
      ["--max-old-space-size=64", "--input-type=module", "--eval", script],
      // A synchronous child can't be stopped by the test's own timeout.
      { encoding: "utf8", timeout: 25_000 },
    );

    // Each card is its rank and a suit letter, with a space between cards.
    const deck = standard52();
    const letters = deck.reduce((sum, { rank }) => sum + rank.length + 1, 0);
    const length = DECKS * (letters + deck.length) - 1;
    // The child's stderr, where V8 reports running out of memory, is the
    // message that says why it failed. It isn't checked empty: Node 22 warns
    // there about loading TypeScript.
    const result = { status: child.status, stdout: child.stdout };
    // eslint-disable-next-line vitest/valid-expect -- Vitest takes a message as expect's second argument
    expect(result, child.stderr).toStrictEqual({
      status: 0,
      stdout: String(length),
    });
  }, 30_000);
});
