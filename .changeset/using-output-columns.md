---
"rawsql-ts": patch
"@rawsql-ts/investigation-core": patch
---

Count each JOIN USING key once in unqualified wildcard output. Preserve qualified and explicit duplicates and stop reporting positions when the key cannot be resolved from the supplied columns.
Respect CTE column lists and warn on unsupported NATURAL expansion or dialect-dependent USING order.
