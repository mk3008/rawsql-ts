---
"rawsql-ts": patch
---

Preserve named outputs such as `"*"` when converting a SELECT with wildcards to INSERT. Respect declared CTE column names, allow reordering resolved wildcard outputs, and keep ORDER BY references bound to the original projection. Reject a requested output name when multiple known outputs match it.
