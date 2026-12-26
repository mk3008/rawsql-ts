---
"rawsql-ts": minor
"@rawsql-ts/investigation-core": minor
---

Report a missing physical column named `"*"` inside a derived table even when the outer query sorts by a matching output alias.
Respect nested sort aliases, correlated references and local shadowing.

Preserve DDL column positions in optional schema facts and allow resolvers to flag unknown order when validating source column aliases.
