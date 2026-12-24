---
"rawsql-ts": minor
"@rawsql-ts/investigation-core": patch
"@rawsql-ts/sql-grep-core": patch
---

Preserve columns named `"*"` during formatting, projection expansion, lineage analysis and usage searches. Use `ColumnReference.isWildcard` to identify a wildcard and `ColumnReference.fromName` to reference a resolved name literally. Existing `new ColumnReference(null, "*")` calls still create a wildcard.
