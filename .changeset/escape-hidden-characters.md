---
"deckshoes": patch
---

Error messages now show any character that deckshoes never reads, such as a no-break space (U+00A0), a zero-width space (U+200B) or the Kelvin sign (U+212A), as an escape such as `\u{A0}`, so text that looks valid shows what's wrong with it.
