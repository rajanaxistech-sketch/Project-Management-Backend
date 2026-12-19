# V7 implementation and verification

## Gap analysis before implementation

V6 stores UUID projects with globally unique names and explicit user links. Access is rebuilt for each request. The trusted client classification is role.seedKey. The global access transaction lock already serializes writes. V7 requires a company FK, migration of existing assignments, company-aware project resolution, and protection against an empty restriction list accidentally expanding access.

Registered and external recipients currently track sharing. The existing reveal handler decrypts directly after login password verification. V7 needs new audited grants, a restricted legacy archive, a session-bound challenge and fail-closed delivery. Preserve V6 categories and AES-GCM data. Reuse Nodemailer, Handlebars, the copy step in scripts/build.js and the existing rate limiter.

V5 already tracks estimates, versions, scoped owner/client queries and re-task decisions. Add manual decimal logs and a unified approval read model. No reporting service exists. Use the same visibility predicates before aggregation. Calendar, Excel and local/S3 document flows rely on project authorization. Keep their storage unchanged.

Both migration trees must follow V6. Local SQL synchronization must handle existing tables before diffing. Existing Node tests include PGlite migration/HTTP suites and optional native SQL Server tests. Adapt historical fixtures to avoid running later migrations early. Update the existing v1 collection and docs for UUID contracts.

## Delivered changes

The [README](../README.md#v7-upgrade) contains the permission matrix, date dimensions and formulas, ownership rules, environment settings, rollback procedure and production commands. The [API index](v7-api.md) links to each of the nine cURL guides. Import [the existing updated collection](../postman/collection.json) with an empty private test environment.

* New routes cover Company Master, workspace context, assignment and effective access, grant replacement, OTP, email administration, work logs, approvals and dashboards. See contracts 1-10, 19-23, 28-32 and 34-66. The email preview and test examples use action-assigned as the template key.
* Modified routes cover project CRUD and dropdowns, user creation, updates and filtering, credential metadata and history. See 11-18, 24-27 and 33. Login and profile now include company-aware projects. Existing PATCH password replacement and DELETE keep currentPassword. POST .../reveal is retired. Obsolete forwardedTo payloads are rejected.
* Reused JWT authentication, TypeORM project access checks, menu catalog, global transaction lock, category links, credential encryption and audit, Action Tracker re-task mutations, spreadsheet flows, document storage and email layouts. A JWT now has a distinct session ID. No additional service or package is required.
* New tables are companies, company_assignment_history, password_access_grants, password_challenges, email_logs, action_work_logs and approval_requests. Project points to one company. User has nullable company_id and a restriction flag. A challenge points to a grant, a grant to a credential and user, a work log to a project, action and worker, and a generic approval to a project and a validated resource UUID. The existing re-task table is read directly. The tracker date conversion is shared with work logs.
* The existing catalog seeder registers Company Master, Dashboard, Approvals and new capabilities while retaining project.action_tracker.work. Existing assignments and module identifiers remain in place. The project seeder resolves the configured company and honors existing stable keys. No mock business data is seeded.
* Ten new email templates cover password verification, assignment, reassignment, completion, approval requests and decisions, and re-task requests and decisions. Production compilation copied all 16 Handlebars files including existing layouts and partials. The files were compared byte for byte.

## Migration evidence

Only test databases were migrated. Native PostgreSQL and SQL Server both ran the legacy upgrade with generated keys. The fixture passed through V6 before V7. An unassigned client first blocked migration. A second run with verified membership was intentionally rolled back. The committed migration preserved the following totals.

| Fixture data | Before V7 | After V7 |
|---|---:|---:|
| Companies | 0 | 1 |
| Projects | 2 | 2 |
| Users | 1 | 1 |
| Assigned clients | 0 | 1 |
| Project links | 1 | 1 |
| Categories | 3 | 3 |
| Encrypted credentials | 3 | 3 |
| Legacy recipients | 5 | 5 |
| Credential audit rows | 4 | 4 |
| Active explicit grants | 0 | 1 |
| Calendar rows, actions, re-tasks, folders and files in this fixture | 0 each | 0 each |

The test compared project IDs, credential IDs, ciphertext, IV, key version and authentication tag and decrypted the retained values. The sole eligible registered link became a grant. The registered forwarding record and three external rows did not. Separate tests exercise a legacy action and private note, calendar and tracker spreadsheets, and local file storage. No claim is made about operational data volumes or a populated production upgrade.

## Verification

| Check | Passed | Failed | Skipped |
|---|---:|---:|---:|
| Node default suite including PGlite HTTP and migration tests | 171 | 0 | 1 |
| Native PostgreSQL migration and V7 HTTP lifecycle | 2 | 0 | 0 |
| Native SQL Server migration, V7 HTTP and existing API suite | 9 | 0 | 0 |

The one default skip is the opt-in native SQL Server suite, run separately above. The table counts Node test results per run. The native suites repeat some scenarios and include nested tests. They should not be added together as unique coverage. Native races tested one-time OTP consumption, conflicting approval decisions and the daily hour cap. SMTP was replaced by an in-memory transport. Tests include unavailable delivery, challenge expiry and replacement, revocation, resend, attempt exhaustion, duplicate business messages and eligible notification retry.

Type checking, ESLint, production build, Postman JSON and script parsing, 66 contract-to-cURL comparisons and whitespace checks passed. Fresh local SQL Server synchronization applied 195 statements then zero. Repeated seeding created zero additional records. Two pre-existing inconsistencies surfaced in regression tests. The calendar allowed changing a published status despite the documented lock, and assignment accepted zero hours despite the positive estimate contract. Both were corrected. An isolated SQL Server connection timed out under simultaneous test load and passed on retry.

## Deployment decisions and limits

* **Pending business configuration.** Confirm initial ownership and all mapping overrides, SMTP, a dedicated OTP secret, enabled notification categories and role assignments. No real email, VPS deployment, live S3 access or operational migration was performed.
* **Implemented but verification unavailable.** Real mailbox delivery, actual VPS filesystem permissions, production backup restoration and populated tenant reconciliation need deployment-specific verification. Postman and cURL coverage was checked programmatically. Individual examples were not all replayed using the desktop Postman application.
* **Partially implemented.** The existing error middleware is reused. Some denied or invalid requests return generic validation, access or existing V5 codes instead of every suggested V7 alias. The global lock serializes writes. Large tenant counts and distributed rate limiting have not been load tested. Session and IP throttles are process-local. No persistent queue retries mail automatically. Notification triggers cover direct action and approval operations. Bulk spreadsheet imports do not dispatch assignment messages.
* Dashboard data is computed on demand. Project and company selection uses active workspaces. A company with no active projects has no selectable workspace. Calendar figures use the scheduled cohort, approval distributions use the submission cohort, and trend series cover actions and work. Historical event series for every other module are outside this implementation. Individual aggregate and negative paths have representative coverage, not exhaustive permutations.
* No frontend files, Task Management, Meeting Management or dashboard UI were added. Integration clients must send company IDs, use explicit grant arrays and the three-step reveal API, and consume the server permissions and scoped reporting responses.

## Section coverage

| Requirement | Status |
|---|---|
| 1. EXECUTION STRATEGY | Implemented and verified |
| 2. EXISTING BACKEND ANALYSIS | Implemented and verified |
| 3. FINAL V7 APPLICATION STRUCTURE | Implemented and verified |
| 4. INITIAL IMPLEMENTATION DEFAULTS | Pending business configuration |
| 5. COMPANY MASTER IMPLEMENTATION | Implemented and verified |
| 6. PROJECT MASTER V7 CHANGES | Implemented and verified |
| 7. USER MANAGEMENT AND COMPANY ASSIGNMENT | Implemented and verified |
| 8. CENTRALIZED COMPANY AND PROJECT AUTHORIZATION | Implemented and verified |
| 9. WORKSPACE FUNCTIONALITY | Implemented and verified |
| 10. REMOVE FORWARDED TO FUNCTIONALITY | Implemented and verified |
| 11. ACCESS GIVEN TO AUTHORIZATION | Implemented and verified |
| 12. PRESERVE PASSWORD MANAGEMENT V6 | Implemented and verified |
| 13. EMAIL SERVICE IMPLEMENTATION | Partially implemented |
| 14. PASSWORD REVEAL EMAIL OTP | Implemented and verified |
| 15. ACTUAL WORKING HOURS | Implemented and verified |
| 16. CENTRALIZED APPROVAL MANAGEMENT | Implemented and verified |
| 17. DASHBOARD BACKEND ARCHITECTURE | Implemented and verified |
| 18. DASHBOARD FILTERS AND CALCULATIONS | Implemented and verified |
| 19. SUPER ADMIN DASHBOARD | Implemented and verified |
| 20. CLIENT DASHBOARD | Implemented and verified |
| 21. EMPLOYEE DASHBOARD | Implemented and verified |
| 22. MODULE-SPECIFIC DASHBOARDS | Implemented and verified |
| 23. REQUIRED API COLLECTION | Implemented and verified |
| 24. EXAMPLE REQUEST PAYLOADS | Implemented and verified |
| 25. SAFE DATABASE MIGRATION | Implemented and verified |
| 26. DATABASE SEEDERS | Implemented and verified |
| 27. CENTRALIZED ERROR HANDLING | Partially implemented |
| 28. AUTOMATED TESTING REQUIREMENTS | Partially implemented |
| 29. POSTMAN COLLECTION UPDATE | Implemented and verified |
| 30. COMPLETE CURL DOCUMENTATION | Implemented and verified |
| 31. PERFORMANCE AND CODE QUALITY | Partially implemented |
| 32. README AND ENVIRONMENT DOCUMENTATION | Implemented and verified |
| 33. FINAL END-TO-END VERIFICATION | Partially implemented |
| 34. FINAL OUTPUT REQUIRED | Implemented and verified |
| 35. FINAL NON-NEGOTIABLE REQUIREMENTS | Implemented and verified |

## Final requirement checklist

| Requirement | Status |
|---|---|
| 1. Implement Company above Project. | Implemented and verified |
| 2. Support multiple companies dynamically. | Implemented and verified |
| 3. Support multiple projects per company. | Implemented and verified |
| 4. Preserve existing project IDs. | Implemented and verified |
| 5. Preserve existing operational module data. | Implemented and verified |
| 6. Assign clients to a company. | Implemented and verified |
| 7. Enforce company and project authorization. | Implemented and verified |
| 8. Preserve dynamic role permissions. | Implemented and verified |
| 9. Remove Forwarded To functionality. | Implemented and verified |
| 10. Make Access Given To enforce credential access. | Implemented and verified |
| 11. Send email OTP for every password reveal. | Implemented and verified |
| 12. Never expose passwords without successful OTP. | Implemented and verified |
| 13. Preserve existing encryption. | Implemented and verified |
| 14. Create reusable email templates. | Implemented and verified |
| 15. Implement actual working hours. | Implemented and verified |
| 16. Preserve existing estimated hours. | Implemented and verified |
| 17. Implement centralized approval functionality. | Implemented and verified |
| 18. Reuse existing Action Tracker V5 re-task approvals. | Implemented and verified |
| 19. Implement flexible role-based dashboard APIs. | Implemented and verified |
| 20. Implement consolidated Super Admin statistics. | Implemented and verified |
| 21. Implement authorized client work summaries. | Implemented and verified |
| 22. Implement employee work tracking. | Implemented and verified |
| 23. Preserve Password Category V6 functionality. | Implemented and verified |
| 24. Preserve Content Calendar. | Implemented and verified |
| 25. Preserve Document Library. | Implemented and verified |
| 26. Preserve local and VPS file storage. | Implemented but verification unavailable |
| 27. Do not require AWS S3. | Implemented and verified |
| 28. Preserve PostgreSQL and SQL Server compatibility. | Implemented and verified |
| 29. Update Postman collection. | Implemented and verified |
| 30. Update cURL documentation. | Implemented and verified |
| 31. Update seeders. | Implemented and verified |
| 32. Update README. | Implemented and verified |
| 33. Update .env.example. | Implemented and verified |
| 34. Complete automated testing. | Partially implemented |
| 35. Do not implement frontend functionality. | Implemented and verified |
| 36. Do not implement dashboard UI designs. | Implemented and verified |
| 37. Do not recreate Task Management. | Implemented and verified |
| 38. Do not introduce unnecessary infrastructure. | Implemented and verified |
| 39. Do not destroy existing business data. | Implemented and verified |
| 40. Keep the implementation simple and maintainable. | Implemented and verified |

## Created files

~~~text
docs/approvals-curl.md
docs/company-curl.md
docs/dashboard-curl.md
docs/email-curl.md
docs/project-curl.md
docs/user-curl.md
docs/v7-api.md
docs/v7-report.md
docs/work-logs-curl.md
docs/workspace-curl.md
scripts/test-v7-postgres.js
scripts/test-v7-sql.js
src/database/migrations/1798156800000-WorkspaceV7.ts
src/database/migrations/mssql/1798156800000-WorkspaceV7.ts
src/database/v7-upgrade.ts
src/entities/access-grant.entity.ts
src/entities/company.entity.ts
src/entities/work.entity.ts
src/routes/approval.routes.ts
src/routes/company.routes.ts
src/routes/email.routes.ts
src/routes/work.routes.ts
src/services/approval.service.ts
src/services/company.service.ts
src/services/dashboard.service.ts
src/services/notification.service.ts
src/services/reveal.service.ts
src/services/statistics.service.ts
src/templates/email/action-assigned.hbs
src/templates/email/action-completed.hbs
src/templates/email/action-reassigned.hbs
src/templates/email/approval-approved.hbs
src/templates/email/approval-rejected.hbs
src/templates/email/approval-requested.hbs
src/templates/email/password-reveal-otp.hbs
src/templates/email/retask-approved.hbs
src/templates/email/retask-rejected.hbs
src/templates/email/retask-requested.hbs
tests/v7.test.js
~~~

## Modified files

~~~text
.env.example
README.md
docs/password-management-curl.md
env/.env.local.example
env/.env.stage.example
postman/collection.json
src/config/env.ts
src/config/mail.ts
src/constants/permissions.ts
src/controllers/action-tracker.controller.ts
src/controllers/password.controller.ts
src/controllers/project.controller.ts
src/database/data-source.ts
src/database/database.ts
src/database/seeders/project.seeder.ts
src/entities/action-tracker.entity.ts
src/entities/project.entity.ts
src/entities/user.entity.ts
src/interfaces/access.interface.ts
src/interfaces/email.interface.ts
src/middlewares/auth.middleware.ts
src/repositories/action-tracker.repository.ts
src/repositories/password.repository.ts
src/repositories/project.repository.ts
src/repositories/user.repository.ts
src/routes/action-tracker.routes.ts
src/routes/index.ts
src/routes/password.routes.ts
src/routes/project.routes.ts
src/routes/user.routes.ts
src/services/access.service.ts
src/services/content-calendar.service.ts
src/services/email.service.ts
src/services/project-password.service.ts
src/services/project-usage.service.ts
src/services/project.service.ts
src/services/role.service.ts
src/services/user.service.ts
src/utils/jwt.ts
src/utils/profile.ts
src/validators/action-tracker.validator.ts
src/validators/password.validator.ts
src/validators/project.validator.ts
src/validators/user.validator.ts
tests/access.test.js
tests/action-tracker-api.js
tests/action-tracker-db.test.js
tests/api.test.js
tests/content-calendar-api.js
tests/core.test.js
tests/document-api.test.js
tests/password-api.js
tests/password-migration.test.js
tests/project-api.js
~~~
