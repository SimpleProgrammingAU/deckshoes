---
"deckshoes": patch
---

`formatStack` and `formatShoe` no longer run Node.js out of memory on stacks of tens of millions of cards. They now build the text a chunk of cards at a time, which takes about 3 bytes a card in short notation rather than 56.
