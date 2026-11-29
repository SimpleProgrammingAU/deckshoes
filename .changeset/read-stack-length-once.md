---
"deckshoes": patch
---

Every operation reads a stack's `length` once and uses it for every check and copy, so a Proxy whose length changes from one read to the next can't pass a check with one length and run the operation on another. A stack whose length isn't an integer from 0 to 2³² − 1, which only a Proxy's can be, now throws `INVALID_ARGUMENT`. Some operations threw a `RangeError` with no code for one, and `insert` could lose a card. `remove` and `contains` also read each card to remove once, where a card that read differently the second time could be removed though the stack held no copy of it.
