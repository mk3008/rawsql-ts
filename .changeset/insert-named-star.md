---
"rawsql-ts": patch
---

Keep explicitly selected columns named `"*"` when converting a SELECT with wildcards to INSERT. Reject a requested output name when multiple known outputs match it.
