# Roadmap security verification

Verified locally on 2026-12-12 against the actual 003 and 004 SQL migrations using PostgreSQL in PGlite 0.6.3. No live Supabase data was read or modified. The harness stubs the Auth JWT helpers and existing player-account schema; it does not test the hosted Auth gateway, token signatures, rate limits or production configuration.

Run from the repository root:

```sh
npm install --prefix tmp/roadmap-security @electric-sql/pglite@0.6.3
node scripts/test-roadmap-security.cjs
node --test tests/*.test.cjs
```

Seventeen passing adversarial scenarios cover guest access, metadata impersonation, both allowed editors, unconfirmed/anonymous admins, direct table access, retired APIs, injected status values, HTML/script/SVG and selected prohibited text, inert SQL-looking text, malformed fields, stale revisions, overlapping save requests, vote retry/switch/withdrawal, forged vote values/user IDs, pending account deletion, seven-day expiration, completion timestamps and private audits. PGlite serializes its single connection: the overlapping-request check verifies revision conflicts, not contention between separate production database connections.

The permission checks use confirmed email addresses from Auth's private users table, never client-supplied profile metadata. Browser roles have no table write grants. Public text is escaped on rendering. Fixed statuses prevent custom injected column names; a supplemental server text guard blocks the tested prohibited phrases but is not a comprehensive profanity or language classifier. A compromised authorized admin account remains capable of ordinary edits. Private audit history records editor IDs and before/after values for investigation.

Before public release, apply the migrations in order and verify the actual hosted project with both editor accounts, a normal registered account and a guest. Local tests do not establish that unapplied production migrations are active.

## Local visual demonstration

`node scripts/preview-news-admin.cjs` serves a clearly labeled local demo at `http://127.0.0.1:4187/news.html#roadmap`. Its test login is `admin@example.test` / `preview-only`. It binds only to localhost, serves a restricted set of public News assets and substitutes a mock backend in the served JavaScript only. It never grants production privileges or contacts Supabase. Demo tasks and counts exist only in process memory. The production frontend has no admin-preview switch.
