---
"rawsql-ts": patch
---

Parse `ALTER TABLE ... ADD [COLUMN]` as an `AlterTableAddColumn` action with its column definition and constraints. Keep commas in expressions and type arguments inside the definition while preserving comma-separated ALTER actions.
