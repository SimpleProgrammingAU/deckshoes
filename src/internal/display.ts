/** How many characters (code points) of a rejected string an error message shows. */
const MAX_LENGTH = 30;

/**
 * The characters an error message escapes in a rejected string: all but
 * printable ASCII, the suit symbols, solid and outline, and Unicode's Playing
 * Cards block. Text that deckshoes reads holds no other, but for a variation
 * selector after a suit symbol (`notation-table.ts` lists what parsing reads),
 * so each is likely what's wrong with the text.
 * Shown as it is, an invisible one, such as a no-break space (U+00A0), or a
 * lookalike, such as the Kelvin sign (U+212A) for K, makes the text look valid.
 */
const ESCAPED = /[^\u{20}-\u{7E}\u{2660}-\u{2667}\u{1F0A0}-\u{1F0FF}]/gu;

/** Quotes text with `JSON.stringify`, then writes each character in {@link ESCAPED} as an escape such as `\u{A0}`, so the result is still a JavaScript string literal for the text. */
function quote(text: string): string {
  // JSON.stringify's own escapes are ASCII, so this finds only the text's own
  // characters.
  return JSON.stringify(text).replaceAll(
    ESCAPED,
    (character) =>
      // String.raw would hold `\u{`, an invalid escape that only engines with
      // ES2018's template literal revision parse.
      // eslint-disable-next-line unicorn/prefer-string-raw -- see above
      `\\u{${(character.codePointAt(0) ?? 0).toString(16).toUpperCase()}}`,
  );
}

/** Shows a value that was rejected as input in an error message, without calling into it: a string quoted, with any character deckshoes never reads escaped, and an array, other object or function only as what it is. */
export function display(value: unknown): string {
  if (typeof value === "string") {
    // The first MAX_LENGTH code points, so a character such as an emoji is
    // never split. They fit in twice as many UTF-16 units, and any code point
    // that slice splits comes after them.
    const shown = Array.from(value.slice(0, 2 * MAX_LENGTH))
      .slice(0, MAX_LENGTH)
      .join("");
    return shown.length < value.length ? `${quote(shown)}…` : quote(value);
  }
  if (typeof value === "bigint") return `${String(value)}n`;
  if (
    (typeof value === "object" && value !== null) ||
    typeof value === "function"
  ) {
    // `Array.isArray` reads no property and calls no Proxy trap.
    return Array.isArray(value) ? "(array)" : `(${typeof value})`;
  }
  return String(value);
}
