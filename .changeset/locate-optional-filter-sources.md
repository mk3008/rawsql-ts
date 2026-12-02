---
"rawsql-ts": patch
---

Locate optional WHERE filters in their original SQL, including unparenthesized filters. Removing a specific filter preserves matching text in other clauses, comments, and string literals.
