---
"rawsql-ts": minor
---

Parse and format table and column renames in `ALTER TABLE` statements. The public AST exposes `AlterTableRenameTable` and `AlterTableRenameColumn` actions, and the target table retains its schema qualification.
