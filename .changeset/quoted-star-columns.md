---
"rawsql-ts": minor
"@rawsql-ts/investigation-core": patch
"@rawsql-ts/sql-grep-core": patch
---

Preserve columns named `"*"` during formatting, projection expansion, lineage analysis and usage searches. Use `ColumnReference.isWildcard` to identify a wildcard and `ColumnReference.fromName` to reference a resolved name literally. Existing `new ColumnReference(null, "*")` calls still create a wildcard.

Query contract inspection keeps positions for unnamed expressions and warns when a wildcard cannot be expanded completely. Pass `{ requireComplete: true }` as the third `SelectOutputCollector` constructor argument to reject partial named output lists. The default collection behavior is unchanged.
