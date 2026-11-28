---
"deckshoes": patch
---

Error messages now escape every character of rejected text but printable ASCII, the suit symbols and Unicode's Playing Cards block, so a no-break space (U+00A0), a zero-width space (U+200B) or the Kelvin sign (U+212A) shows as `\u{A0}`, `\u{200B}` or `\u{212A}`, and text that looks valid shows what's wrong with it. A symbol's description is quoted and escaped the same way.
