---
"rawsql-ts": minor
---

Parse named UNIQUE KEY and FOREIGN KEY indexes in ALTER TABLE ADD as well as CREATE TABLE. Table key constraints expose the declared constraint symbol and index name separately, and MySQL formatting preserves both in their original roles.
