---
"rawsql-ts": patch
---

Preserve named outputs such as `"*"` when converting a SELECT with wildcards to INSERT. Respect declared CTE column names and allow reordering resolved wildcard outputs. Reject ambiguous mappings and ordered projections that cannot safely preserve the original row selection.
