---
"rawsql-ts": patch
---

Fix `SSSQLFilterBuilder.planRemove` dropping other WHERE conditions when removing a nested optional filter or a filter separated from AND by a comment.
