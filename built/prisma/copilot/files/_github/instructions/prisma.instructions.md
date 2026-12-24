---
description: How the database is changed and asked
applyTo: "**/prisma/**,**/*.prisma,**/prisma.config.ts,**/*.service.ts,**/*.repository.ts"
---

# Prisma and Postgres

- A migration never changes after it was merged. A correction is a new migration.
- The version of the app before a migration still works after it. To rename or remove, first add the new one and write both, then copy the old data, and remove the old one in a later release.
- Read the SQL that Prisma made before you commit it. Look for a `DROP`, a new `NOT NULL` without a default, and a lock on a large table.
- An index on a large table that is in use needs `CREATE INDEX CONCURRENTLY`. That cannot run in a transaction, so it is alone in its migration.
- On staging and production, run only the command that applies migrations. The commands for development can delete all data, and `db push` leaves no migration.
- The database keeps the rules that must always hold, with `NOT NULL`, unique and foreign keys. A check in the code alone fails when two requests come at once.
- Changes that belong together are in one transaction. It is short, and calls nothing outside the database.
- Ask for all rows in one query, and not for one in each turn of a loop. Select only the fields that you need, and give each list a limit.
- A foreign key and a field that a query filters or sorts by need an index. Prisma makes none for a relation in Postgres.
- SQL of your own gets its values through the template `$queryRaw`, and never through `$queryRawUnsafe` with text from outside.
- One client for each process. Many of them use up the connections of Postgres.
