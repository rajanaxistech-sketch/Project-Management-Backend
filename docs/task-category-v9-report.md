# V9 backend implementation report

## 1. Implementation summary

Project users can classify actions with a project-specific category or leave them uncategorized. Changes are confined to Project_Management_System_Backend. No deployment or operational database changes were made.

## 2. Existing codebase analysis

The backend uses Express 5, TypeScript, TypeORM, Zod, ExcelJS and Node's test runner. Password categories provided the model for project access, audit fields and usage checks. Their credential-specific rules do not apply here. The new router uses the same project write transaction, access refresh, permission middleware, pagination and error handling as the existing modules.

The original tracker treated clients as managers and did not apply its scope predicate to list/detail queries. This contradicted the V5 tests and V9 access requirements. Tracker reads now apply the same scope as writes. Clients see their own submissions. Employees see work they created or own. Managers retain project scope. Assignment rejects client assignees in the manual assignment flow as required by the existing regression tests.

## 3. New functionality

The project category master includes search, pagination, active filtering, dropdown, detail, usage, rename, activation and protected soft deletion. Actor IDs and exact counts are restricted to Super Admin. An authorized category viewer receives isInUse and permission-aware canDelete.

## 4. Existing functionality updated

Tracker queries, assignments, re-task proposals and decisions, work summaries, dashboards, Excel handling, project usage and the permission catalog now understand task categories. Tracker settings, notes, work entries and status payloads require no new inputs.

## 5. Business rules

Names are normalized to Unicode NFC and whitespace is trimmed and collapsed. Controls, unpaired surrogates, blanks, wrong types and names exceeding 100 UTF-16 units are rejected. Lowercase normalized names are unique within a project until soft deletion. Project reassignment and audit-field writes are rejected. Inactive categories remain readable, including on historical actions. The server checks current dependencies again at delete time.

## 6. New APIs

The category root C is `/api/v1/projects/:projectId/task-categories`. The unversioned `/api/projects/:projectId/task-categories` alias also works. Permission suffixes use `project.task_category.` and every management operation requires view.

| Method | Path | Permission | Purpose |
|---|---|---|---|
| POST | C | view + create | Create from name, HTTP 201 |
| GET | C | view | Search and paginate management records |
| GET | C/dropdown | view or project.action_tracker.view | Active options, optional search |
| GET | C/:categoryId | view | Category and usage flags |
| PATCH | C/:categoryId | view + edit | Rename |
| PATCH | C/:categoryId/status | view + change_status | Set boolean isActive |
| DELETE | C/:categoryId | view + delete | Delete unused record, HTTP 200 |
| GET | C/:categoryId/usage | view | Dependency and deletion eligibility |

## 7. Updated APIs

T is `/api/v1/projects/:projectId/action-tracker` with the existing unversioned alias. Filters are taskCategoryId or uncategorized=true.

| Method | Path | Change |
|---|---|---|
| POST | T | Optional category |
| GET | T | Relationship, filters and scoped pagination |
| GET | T/:id | Current category, including inactive |
| PATCH | T/:id | Preserve, select or clear |
| PATCH | T/:id/assign | Assignment or reassignment with optional category |
| PATCH | T/bulk/assign | Per-assignment selection or removal |
| GET | T/summary | Filters and categorySummary |
| GET | T/work-summary, T/employee-work-summary | Filter action and work totals |
| GET | /api/v1/dashboard/:widget | Filter relevant tracker metrics |
| POST | T/:id/retask-requests | Optional proposedChanges.taskCategoryId |
| GET | T/retask-requests, T/:id/retask-requests, T/retask-requests/:requestId | Current and proposed selections |
| PATCH | T/retask-requests/:requestId/approve | Revalidate and apply atomically |
| PATCH | T/retask-requests/:requestId/reject, T/retask-requests/:requestId/withdraw | Record decision and retain original selection |
| POST | /api/v1/approvals | ACTION_RETASK accepts category proposals |
| GET | /api/v1/approvals/:id | ACTION_RETASK detail includes retask |
| PATCH | /api/v1/approvals/:id/approve, /reject and /withdraw under the same ID | Shared decision logic |
| GET | T/:id/history | Category events subject to existing redaction |
| GET | T/excel/template, T/excel/export | Optional name column, validation and filtered export |
| POST | T/excel/preview, T/excel/import | Resolve project names, report row errors |
| GET | /api/v1/projects/:id/usage | Include taskCategories |
| DELETE | /api/v1/projects/:id | Protect retained categories |

## 8. Database changes

task_categories uses UUID identifiers, managed audit fields, a project relationship, a filtered unique normalized-name index and a project/active index. task_category_events retains name snapshots. action_tracker_items gains a nullable task_category_id, single and composite indexes and a restrictive project/category foreign key. The upgrade does not rewrite legacy actions or V5 JSON.

## 9. Migration files

Both migration trees register 1798329600000-TaskCategoryV9.ts and share src/database/task-category-v9.ts. The down migration removes V9 tables, audit events and action links. Restore the matching backup for a full downgrade, including permission mappings and JSON history.

## 10. Entity relationships

A company owns projects. A project has many task categories. A category can classify many actions. Each action has zero or one category in the same project. Existing pending proposals are stored separately as JSON and protected by transactional dependency checks.

## 11. Roles and permissions

The five catalog permissions are view, create, edit, change_status and delete. Only the existing Super Admin mapping is automatic. Selection follows tracker permissions. The category manager cannot edit an action by virtue of that role.

## 12. Menu and seeding

Project Management places Task Category at /project/task-categories immediately before Action Tracker. The existing catalog-driven seeder adds the menu and permissions and preserves custom grants. No category examples are seeded.

## 13. Action Tracker integration

Omission preserves the relationship. Explicit null clears it. UUID selection is limited to active project categories, except that the current inactive category may be retained. The assignment contract still requires an assignee, positive estimated hours, priority and due date. Bulk assignment remains transactional. Bulk status preserves categories. There is no standalone bulk field editor.

## 14. Re-task approvals

The proposal JSON distinguishes omission, replacement and removal. The original action is unchanged pending review. Review checks action version and category availability. Invalid new selections return 409 and roll back. Rejection and withdrawal retain the prior relationship. The existing notification paths are reused.

## 15. Excel

Column D is Task Category. The dropdown uses a hidden project lookup and remains optional. Missing columns and blank values work. Preview and import independently resolve normalized names, with batched category reads. Unavailable names return row errors. Export writes plain text or blank cells. Dates, validation and conditional formatting moved with their columns.

## 16. Dashboards

The existing tracker summary groups the same visible filtered actions by category, including a null group when present. Counts use existing open, completed and overdue definitions. Category filters apply to tracker metrics in the existing reporting queries. Other widget data retains its own filters.

## 17. Audit and history

task_category_events stores the actor, project, company, category, time and old/new names. ACTION_CATEGORY_ASSIGNED, ACTION_CATEGORY_CHANGED and ACTION_CATEGORY_REMOVED events record selections. RETASK_REQUESTED, RETASK_APPROVED, RETASK_REJECTED and RETASK_WITHDRAWN include the relevant snapshots and request ID. Client history keeps existing redaction.

## 18. Automated test results

Counts below are runner results or individual command checks. Overlapping suites are not additive. The HTTP lifecycle contains multiple assertions per test.

| Check | Status | Passed | Failed | Skipped | Blocked | Remarks |
|---|---|---:|---:|---:|---:|---|
| npm ls --depth=0 | Passed | 1 | 0 | 0 | 0 | Installed dependencies, Node 24.15 |
| Typecheck, ESLint, production build | Passed | 3 | 0 | 0 | 0 | Existing npm scripts |
| npm test | Partial | 199 | 1 | 1 | 0 | V7 OTP failure, SQL fixture run separately |
| Targeted tracker, category and Excel suite | Passed | 28 | 0 | 0 | 0 | Node test runner with isolated PGlite |
| Native PostgreSQL tracker | Passed | 1 | 0 | 0 | 0 | Disposable PostgreSQL 18 cluster, migrations, API, Excel, grants and races |
| Native PostgreSQL combined | Partial | 3 | 1 | 0 | 0 | Same V7 OTP assertion |
| SQL Server API | Passed | 7 | 0 | 0 | 0 | Random loopback database, including tracker and calendar |
| SQL Server local sync | Passed | 1 | 0 | 0 | 0 | Second run added no schema statements or seeds |
| Isolated V7 tracker and V8 calendar checks | Passed | 4 | 0 | 0 | 0 | Temporary harness ran later test blocks independently of OTP |
| Access, core and V9 unit and documentation checks | Passed | 12 | 0 | 0 | 0 | Includes Postman paths, scripts, bodies, auth, multipart and cURL matching |
| V8 to V9 migration, rollback and reapplication | Passed | 2 | 0 | 0 | 0 | PGlite and SQL Server. Legacy proposals and action rows compared before and after |

## 19. Postman collection

[collection.json](../postman/collection.json) adds 14 Task Category requests and 26 tracker examples. Set baseUrl including /api/v1 and supply bearer tokens and UUIDs for your disposable project. Set taskCategoryId, retaskRequestId, actionId, employeeId and secondEmployeeId as required. The existing environment spelling retaskRequestId is retained. If environment values override collection variables, update them with the selected fixture IDs. Choose files manually in Postman. Approval, rejection, withdrawal and destructive examples require independent fixtures. An object comparison verified all original folders and requests after accounting for the template filename and title.

## 20. cURL documentation

[Task Category examples](task-category-curl.md) and [tracker examples](action-tracker-curl.md) include the actual project URLs, expected payloads, error codes and Excel requests.

## 21. README

The [V9 section](../README.md) covers access, lifecycle, filters, relationships, deployment, upgrade, downgrade and compatibility.

## 22. Complete file inventory

### New files

- `docs/task-category-curl.md`
- `src/database/migrations/1798329600000-TaskCategoryV9.ts`
- `src/database/migrations/mssql/1798329600000-TaskCategoryV9.ts`
- `src/database/task-category-v9.ts`
- `src/entities/task-category.entity.ts`
- `src/routes/task-category.routes.ts`
- `src/services/task-category.service.ts`
- `src/validators/task-category.validator.ts`
- `tests/task-category-api.js`
- `tests/task-category.test.js`
- `docs/task-category-v9-report.md`

### Modified files

- `README.md`
- `docs/action-tracker-curl.md`
- `postman/collection.json`
- `scripts/test-v7-postgres.js`
- `src/app.ts`
- `src/constants/permissions.ts`
- `src/controllers/action-tracker.controller.ts`
- `src/database/data-source.ts`
- `src/entities/action-tracker.entity.ts`
- `src/entities/project.entity.ts`
- `src/repositories/action-tracker.repository.ts`
- `src/services/action-tracker-excel.service.ts`
- `src/services/action-tracker.service.ts`
- `src/services/approval.service.ts`
- `src/services/dashboard.service.ts`
- `src/services/project-usage.service.ts`
- `src/services/statistics.service.ts`
- `src/utils/action-tracker-excel.ts`
- `src/validators/action-tracker.validator.ts`
- `tests/access.test.js`
- `tests/action-tracker-api.js`
- `tests/action-tracker-db.test.js`
- `tests/action-tracker-excel.test.js`
- `tests/core.test.js`
- `tests/password-migration.test.js`
- `tests/project-api.js`

## 23. Backward compatibility verification

The migration tests retain old references, assignment data, imported and completed rows, existing pending proposal JSON and null categories. Legacy workbook headers and the expanded workbook passed HTTP tests. The tracker suite verifies notes, status changes, reassignments, estimates and approval decisions. The SQL Server lifecycle also exercises account management, project permissions, passwords and calendar behavior. The frontend working tree was clean.

## 24. Known issues and unverified areas

- At tests/v7.test.js:232, a Super Admin without a pre-existing password grant receives HTTP 200 when requesting an OTP. The test expects 403. The untouched backend at d1d354a reproduced the same failure. The existing hasImplicitAccess and requireGrant behavior in src/services/project-password.service.ts creates an implicit grant. No credential policy or OTP test was changed. The remainder of that combined test is not counted as passing. Later tracker and calendar checks ran separately.
- The tracker intentionally now enforces the documented V5 restrictions. Users who previously relied on clients acting as managers will see changed access.
- Excel import takes a new file upload, without a server-side preview session. It resolves current project names again. If an old name is reused for a different category, a workbook containing only the name cannot identify the former UUID. Repeat preview after category changes.
- Postman and cURL were checked against routes and examples. The HTTP tests exercised the API directly. No live Postman collection run or deployment was performed. The tests group scenarios and do not represent 170 independent test results.

## 25. Exact database upgrade commands

Back up and verify the intended profile first. For V8 migration installations run these commands from the backend after dependency installation. Older releases must also follow V6 and V7 prerequisites. Do not switch an existing migration database to local synchronization.

```sh
npm run database -- --preflight
npm run database
npm run seeders
```

## 26. Exact local execution commands

With the local profile configured, use npm ci once, complete the database setup above, then run the following as needed.

```sh
npm run typecheck
npm run lint
npm test
node --test tests/task-category.test.js tests/action-tracker*.test.js
node scripts/test-v7-postgres.js --tracker
npm run build
node scripts/test-v7-sql.js api
node scripts/test-v7-sql.js password-migration
node scripts/test-v7-sql.js sync
npm run dev
```

The PostgreSQL runner needs PG_BIN or the Windows PostgreSQL 18 default. The SQL Server runner requires a local loopback login with permission to create and remove its random test database.

## 27. Exact production build commands

```sh
npm ci
npm run typecheck
npm run lint
npm run build
```

Resolve release test failures, upgrade the intended database under change control, then use `npm start` with the built release and environment configuration. No production command was executed against a live database.

## 28. Frontend integration handoff

Use the active dropdown for new choices. Render an existing inactive assignment from the action response. Read the category management menu and the action permissions independently. Show the approval workflow for canRequestRetask. Send JSON null only on deliberate removal. Responses use the existing success, message, data and optional pagination envelope.

```json
{
  "taskCategoryId": "4360e204-e627-4de5-bf60-b605cd2db161",
  "taskCategory": {
    "id": "4360e204-e627-4de5-bf60-b605cd2db161",
    "name": "Design",
    "isActive": false
  }
}
```

An uncategorized action has two null fields. A removal proposal uses `{"requestReason":"Reclassify","proposedChanges":{"taskCategoryId":null}}`. The summary group has taskCategoryId, categoryName, totalActions, completedActions, pendingActions and overdueActions. The uncategorized group has a null ID. Handle 409 conflicts by refreshing the category, action or request.

## 29. Final implementation status

V9 is implemented and built. Native tracker checks passed on both database engines. The complete repository suite still has the independently reproduced V7 credential-policy failure. Review that policy before release.
