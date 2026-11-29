---
"deckshoes": patch
---

`formatStack` and `formatShoe` no longer run Node.js out of memory on stacks of tens of millions of cards. They build the text a chunk of cards at a time, so they need little more memory than the text itself.
