---
"rawsql-ts": patch
"@rawsql-ts/investigation-core": patch
---

Report a missing physical column named `"*"` inside a derived table even when the outer query sorts by a matching output alias.
Respect nested sort aliases, correlated references and local shadowing.
