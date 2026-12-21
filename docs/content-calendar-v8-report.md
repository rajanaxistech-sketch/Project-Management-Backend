# Content Calendar V8 verification

## Existing behavior and implementation

V7 already enforced company and active project scope, menu permissions, write serialization, versioned approval decisions, soft deletion and uniqueness among retained active identities. Its service rejected status changes and rescheduling whenever a post was published. Those service guards explain the transition conflict. The SQL Server and PostgreSQL schemas both use 16-character string statuses without a database enum or status check. V8 retains the existing column, filtered index, IDs and links. The SQL Server HTTP lifecycle now exercises the permitted transitions.

The old parser converted Scheduled to Planned and lacked the Drive location header. Its fallback could lose hyperlink targets. V8 uses the bounded archive reader and ExcelJS for both supported formats. The reference workbook contains a rich-text caption inside a hyperlink. The parser keeps the visible caption and takes the asset target from column L.

The four new routes, sixteen existing routes, frontend flags, permissions, status labels, backup instructions and migration commands are in [README section 11](../README.md#11-content-calendar-v8). See [cURL](content-calendar-curl.md) and [Postman](../postman/collection.json). No frontend changes, new roles, status seeding or external storage are required.

## Requirement coverage

| Requirement group | Result | Evidence |
|---|---|---|
| Workbook selection, aliases, rich text, dates and times, formats and statuses | Implemented and verified | Original XLSM on both engines and synthetic ExcelJS tests |
| Drive Location and backward compatibility | Implemented and verified | URL and conflict checks, migration comparison, literal XLSX export and round trip |
| Published editing, rescheduling, transitions and review | Implemented and verified | Individual and bulk HTTP operations, previous publication events, London winter and summer timing |
| Ordinary append and validation modes | Implemented and verified | SQL Server HTTP import, duplicates, valid-only selection and second-batch rollback |
| Super Admin, login and scope | Implemented and verified | Denied Client, Developer, Graphic Designer and a test-only Team Leader with calendar grants, missing authentication, inactive project and cross-company access |
| Impact preview, explicit consent and replay protection | Implemented and verified | Invalid and duplicate rows, changed file, altered options, expiry, other project, intervening edit, approval changes and replay |
| Project replacement and history | Implemented and verified | 25 archived and 12 inserted, retained independent deletion and unaffected projects in both companies, history and event counts |
| Rollback and serialization | Implemented and verified | Injected constraint violation after content inserts preserved 25 records and pending approval. Competing confirmations returned 200 and 409 |
| Approval independence, dashboard and project dependencies | Implemented and verified | Pending withdrawal, retained approved decision, stale rejection, active reporting and project usage checks |
| Migrations, local synchronization and seeders | Implemented and verified | Both native engines preserved a populated READY row. Repeated SQL Server synchronization and seeding added nothing |
| Postman, cURL and README | Implemented and verified | 24 examples cover all 20 calendar routes. Automated checks parse JSON and match methods, paths and commands |
| Live Postman client execution | Implemented but verification unavailable | Collection scripts were checked statically. HTTP tests exercised the backend directly |

## Test runs

| Command | Result |
|---|---|
| npm run typecheck, npm run lint, npm run build | Passed |
| npm test | 198 passed, 0 failed, 1 skipped out of 199 |
| node scripts/test-v7-postgres.js | 5 passed |
| node scripts/test-v7-sql.js v7 | 4 passed |
| node scripts/test-v7-sql.js api | 7 passed, including the SQL Server lifecycle skipped by the default run |
| node scripts/test-v7-sql.js sync | Second run issued 0 schema statements and inserted 0 seed records |

Counts include nested tests and overlapping runs. The requested scenarios are grouped into test cases and assertions. The counts do not represent 165 individually named tests.

The original read-only XLSM produced 12 rows from Calendar, with 2 Published, 6 Planned, 4 Check Brief, 6 Static, 4 Reel, 2 Carousel and 2 Drive targets. The first entry was Full range on 17 December 2026 at 12:30 and the last was Restock offer on 15 January 2027 at 18:30. No supporting rows were imported. The workbook was neither copied into the repository nor modified.

The application uses its existing shared access lock. Long replacement transactions may delay other writes. The 15-second archive budget is checked cooperatively. Failed batch logging requires a working database after rollback. No operational database was upgraded. No historical actual time is inferred without explicit confirmation.

## Created files

- `docs/content-calendar-curl.md`
- `src/database/calendar-v8.ts`
- `src/database/migrations/1798243200000-CalendarV8.ts`
- `src/database/migrations/mssql/1798243200000-CalendarV8.ts`
- `src/entities/calendar-history.entity.ts`
- `src/services/content-calendar-reupload.service.ts`
- `tests/content-calendar-docs.test.js`
- `tests/content-calendar-v8.js`
- `docs/content-calendar-v8-report.md`

## Modified files

- `README.md`
- `postman/collection.json`
- `src/constants/content-calendar.ts`
- `src/controllers/content-calendar.controller.ts`
- `src/database/data-source.ts`
- `src/database/database.ts`
- `src/middlewares/spreadsheet.middleware.ts`
- `src/repositories/content-calendar.repository.ts`
- `src/routes/content-calendar.routes.ts`
- `src/services/content-calendar-excel.service.ts`
- `src/services/content-calendar.service.ts`
- `src/services/dashboard.service.ts`
- `src/utils/content-calendar-archive.ts`
- `src/utils/content-calendar-excel.ts`
- `src/validators/content-calendar.validator.ts`
- `tests/content-calendar-api.js`
- `tests/content-calendar-excel.test.js`
- `tests/content-calendar.test.js`
- `tests/core.test.js`
- `tests/v7.test.js`
