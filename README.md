# Project Management API

Phase 1 covers authentication, Settings Master roles, users, Project Master and project membership. All HTTP routes use `/api/v1`. The [implementation plan](IMPLEMENTATION_PLAN.md) describes the navigation model and HTTP routes.

## 1. Install and run locally

Use Node.js 24 (minimum 22.13), npm and a running SQL Server with TCP enabled. Run from the backend root. Provision an empty database named `Project_Management_System` and a local SQL login permitted to create tables and indexes. Keep credentials private. For a fresh checkout, create the missing files without overwriting existing settings.

```sh
npm ci
node -e "const fs=require('fs');for(const p of ['.env','env/.env.local'])if(!fs.existsSync(p))fs.copyFileSync(p+'.example',p)"
node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"
```

Set `APP_ENV=local` in `.env`. Fill `env/.env.local` using the keys below. Use a fresh random value for JWT_SECRET and a separate password for the first Super Admin. Quote dotenv values containing #. Real environment files are ignored by Git.

```sh
npm run database
npm run seeders
npm run dev
```

Check `GET http://127.0.0.1:5000/api/v1/health`. Stop the dev server before starting the compiled API.

```sh
npm run build
npm start
```

## 2. Configuration

The root selector chooses exactly one file on startup and each CLI invocation. Restart after changes. Missing or invalid profiles fail closed.

| File | Variables and meaning |
|---|---|
| env/.env.local | LOCAL_DB_HOST=localhost, LOCAL_DB_PORT=1433, LOCAL_DB_USERNAME, LOCAL_DB_PASSWORD, LOCAL_DB_NAME=Project_Management_System. Use a fixed TCP port and leave LOCAL_DB_INSTANCE commented. |
| env/.env.local | LOCAL_DB_ENCRYPT=false and LOCAL_DB_TRUST_SERVER_CERTIFICATE=true are for this local development instance. LOCAL_DB_SYNCHRONIZE=true enables explicit local synchronization. Flags must be true or false. |
| env/.env.stage | PostgreSQL DB_HOST, DB_PORT, DB_USERNAME, DB_PASSWORD, DB_NAME and DB_SSL. Use verified TLS for remote hosts. Provide NODE_EXTRA_CA_CERTS if needed. |
| Both | PORT, APP_URL, FRONTEND_URL, JWT_SECRET (at least 32 characters), JWT_EXPIRES_IN (positive integer with s, m, h or d). FRONTEND_URL supplies CORS origin and login and recovery links. |
| Both | ADMIN_EMAIL, ADMIN_NAME and ADMIN_PASSWORD bootstrap the first active Super Admin. New passwords require at least 12 characters and at most 72 UTF-8 bytes. Store the bootstrap password securely and remove it from the profile after initial use. |
| Both | SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASSWORD and EMAIL_FROM. Stage requires mail. Blank local settings skip welcome mail and cause forgot-password to return 503. |

## 3. Schema and seed data

- `npm run database` is the only setup command for the schema. Server startup and build never migrate, synchronize or seed. Local synchronization is limited to loopback. The CLI checks the schema diff before applying it and rejects destructive operations. Back up any populated database first.
- For local migration mode, start with a separate empty database and set LOCAL_DB_SYNCHRONIZE=false. SQL Server migrations live under `src/database/migrations/mssql`. Generate changes against a local migration baseline using `npm run migration:generate -- ChangeName` and review the SQL. Synchronization leaves no migration history. Do not switch an existing synchronized database directly to migration mode.
- Stage runs only the PostgreSQL migrations directly under `src/database/migrations`. Verify each migration and its rollback on an isolated PostgreSQL copy before deployment. Check for duplicate normalized names/emails and oversized historical values. Back up before applying the schema. The upgrade preserves IDs, existing account roles, display names, settings and hashes. It leaves ADMIN as an ordinary role. Choose a **new, unused** bootstrap email before the first upgrade, then explicitly review previous administrators and assign access. Existing ADMIN users do not automatically gain access to every project.
- `npm run seeders` runs a separate locked transaction. It creates Super Admin, Project Manager, Graphic Designer, Developer, Client and the legacy MEMBER role. It also creates eleven menu nodes, fifty actions, Super Admin mappings, the first administrator, Healtheria, Cleopia Fragrances, the three global password categories, APP_NAME and DEFAULT_PAGE_SIZE. Reruns preserve passwords, business role changes and assignments. A conflicting bootstrap email stops the transaction.
- Source checkouts use ts-node. Compiled releases use dist and the same CLI wrapper. Review both drivers when changing a mapped column or SQL expression.

## 4. Authentication and authorization

POST `/auth/login` with email and password. Read `data.token` and send `Authorization: Bearer <token>`. Login returns `data.user` and GET `/auth/me` returns that profile directly in data. Both include role, isSuperAdmin, permissions, menus and projects. PATCH `/auth/me` accepts firstName, lastName and mobileNumber. Only account administrators can change login email.

The server verifies HS256, expiry, identity and token version, then loads the live role, grants and projects. Removing permissions or project membership takes effect on the next request. Inactive or deleted accounts and roles cannot sign in. Role suspension, account status, email and role changes revoke sessions. POST `/auth/logout` revokes all sessions. PATCH `/auth/change-password` verifies currentPassword and sets newPassword. Administrative reset is a separate PATCH to `/settings/users/:id/reset-password` with newPassword. Public forgot-password and reset-password retain hashed, one-use 30-minute recovery tokens. Authentication requests subject to throttling share 20 attempts per IP per 15 minutes.

Each user has one global role. Business roles start with no permissions. Create a role under `/settings/roles`, then PUT its complete permissionKeys array to `/settings/roles/:id/permissions`. Empty arrays revoke all grants. Read `/settings/permissions` for available actions, `/settings/permissions/me` for effective keys and `/settings/permissions/menus` for non-empty branches. Permission checks apply at the route and again during locked writes. Delegates cannot edit their own role, grant unavailable privileges, manage superior accounts or change Super Admin. The last active Super Admin cannot be removed, disabled or demoted.

Super Admin has implicit access to all active projects. Only Super Admin can use GET `/settings/projects/dropdown` or PUT `/settings/users/:id/projects` with the complete projectIds array. Use [] to clear access. A user's projects are separate from role grants. GET `/me/projects` returns only accessible projects. Delegated user administration is limited to ordinary accounts whose memberships are within the caller's scope. New project-specific routes should validate projectId, apply projectAccess and scope database queries to that project.

### Project Master

This global Settings Master menu needs no selected project. **Review existing grants before rollout.** The single menu key `settings.projects.view` grants full administration, including deletion of unused projects. Legacy placeholder actions are ignored. Super Admin receives access through the seeded catalog. Membership only permits selection. Delegated administrators can manage all projects but select only their assigned projects.

After local setup in section 1, back up any populated database. Run `npm run database` for schema only, then `npm run seeders`. The schema command widens the original SQL Server name column in place on synchronized databases. Migration mode uses the selected engine's migration. Legacy repeated or surrounding spaces are normalized. Resolve collisions before retrying a failed upgrade.

Projects retain their UUID, unique stable key, active status, creation and update audit fields and soft deletion timestamp. The upgrade adds a deleted_by user reference and indexes on active and deleted status. The explicit seeder uses stable keys for Healtheria and Cleopia Fragrances, skips renamed and deleted rows, and attributes new projects to an active Super Admin. Historical creator IDs can remain null.

Use bearer authentication with these paths under `/api/v1`. Administrative routes also accept the `/settings/projects` prefix. The existing assignment dropdown there remains Super Admin only.

| Method | Path | Operation |
| --- | --- | --- |
| POST | /projects | Create an active project with name only |
| GET | /projects | List active and inactive projects |
| GET | /projects/dropdown | Return active assigned IDs and names, or all active for Super Admin |
| GET | /projects/:id | Read audit data and action flags |
| GET | /projects/:id/usage | Count dependencies without exposing linked records |
| PATCH | /projects/:id | Rename while preserving UUID and links |
| PATCH | /projects/:id/status | Set a strict boolean status. Repeats succeed |
| DELETE | /projects/:id | Soft delete an unused project and record the actor |

POST `{"name":"  Studio   North "}` returns HTTP 201. An abbreviated response follows.

```json
{"success":true,"message":"Project created successfully.","data":{"id":"cf3c623d-9106-45e3-a717-7693a959168e","name":"Studio North","isActive":true}}
```

Names preserve case, Unicode letters and punctuation. Validation trims and collapses whitespace, rejects control characters and requires at least two characters. The maximum is 150 UTF-16 units for SQL Server compatibility. A case-insensitive SQL Server unique constraint and PostgreSQL's existing lower-case unique index reserve names even after deactivation or deletion. Both enforce canonical spacing.

Try `GET /api/v1/projects?page=1&limit=10&search=studio&isActive=true&sortBy=createdAt&sortOrder=DESC`. Pagination and sorting default to the values shown. Maximum limit is 100. Sorting also supports name, isActive and updatedAt with ID as a tie breaker. Search ignores case. The response includes pagination.totalRecords and pagination.totalPages.

PATCH the project with `{"name":"Studio UK"}` even when assigned. Send `{"isActive":false}` to its status endpoint to deactivate or true to reactivate. Every retained user_projects row blocks deletion and deactivation, even for Super Admin. A conflict returns HTTP 409 as in this abbreviated example.

```json
{"success":false,"code":"PROJECT_IN_USE","message":"This project cannot be deleted because it is currently in use.","data":{"isInUse":true,"canDelete":false,"dependencies":{"assignedUsers":1,"passwords":0,"contentCalendar":0,"actionTracker":0}}}
```

Deleted projects return 404. Failed dependency checks abort writes with 500. Inactive and deleted projects cannot receive new assignments.

#### Registering future dependencies

1. Add an indexed project_id foreign key with NO ACTION. Validate projectAccess and scope every query by authorized UUID.
2. Before inserting or moving data, call `await lockActiveProjects(manager, [projectId])` from `src/services/project.service.ts` within the write transaction. Keep the lock through commit. A foreign key alone cannot protect soft deletion.
3. Add a grouped reader to `sources` in `src/services/project-usage.service.ts`. Return projectId and count per requested project, selecting 1 per group when detailed is false. Include inactive, archived, completed and recoverable rows using withDeleted() where relevant. Exclude audit-only entries. Propagate query failures.
4. Add database lifecycle and concurrency tests. User assignments, retained project passwords, actions and calendar records block deletion and deactivation. The unit tests in tests/project.test.js use doubles for future modules. The HTTP suite in tests/api.test.js and tests/project-api.js uses the isolated SQL Server profile in section 7.

## 5. Postman workflow

Import [the collection](postman/collection.json) and the local or stage environment. Set baseUrl including /api/v1, email, password, memberEmail and memberPassword privately. Replace the stage placeholder before use. Never export filled secrets. Run individual requests in this order on disposable records.

1. Run Health, Login and Current User. Login saves accessToken and the compatibility token.
2. Run Get Available Permissions and Create Role. Use a unique name. Creation saves roleId. Update Role Permissions sets the complete grant set.
3. Run Get Project Dropdown to save projectId, then Create User to save userId. Assign Projects and Get User By ID verify membership. Run Get All Users after assignment or remove optional filters.
4. Sign in as the new user to check menus and accessible projects. Sign back in as Super Admin before administrative requests. Test password changes, status and deletion last. Delete the user before deleting its role. Soft-deleted names and emails remain reserved.
5. Compatibility contains the six previous Super Admin lookups and edits. Use a valid roleId. Recovery requests require SMTP and the emailed resetToken.

List routes accept page, limit (1–100), search, isActive, sortBy and sortOrder (ASC or DESC). Both accept name, createdAt and updatedAt sorting. Roles also accept userCount. Users add email sorting and roleId/projectId filters. Provide mobile numbers with a leading + and 8–15 digits. Success returns success, message, data and pagination where applicable. Errors return success=false and message, with field errors on validation. Expect 400 for malformed requests, 401 for invalid sessions, 403 for denied actions, 404 for missing records and 409 for conflicts.

## 6. Extending the API

Register new menu keys and actions in `src/constants/permissions.ts`, seed the catalog explicitly and attach a policy to each protected route. Keep Zod schemas in validators, response handling in controllers, rules in services and database queries in repositories. Register entities in the data source. Extend both migration paths, tests and Postman. Keep business roles and project names in seed data. The existing invitation template remains available for future use.

## 7. Verification

Run `npm run typecheck`, `npm run lint`, `npm run build` and `npm test`. The build replaces dist and copies templates. The database lifecycle suite is opt-in and changes records and sessions. Use a dedicated checkout or test profile directory with its own .env and env/.env.local, APP_ENV=local, LOCAL_DB_HOST=127.0.0.1, LOCAL_DB_NAME ending in _test, one freshly seeded Super Admin and test-only credentials. Run the database and seeder commands against that isolated profile before testing. Never point the lifecycle suite at a shared database. The test captures mail in memory.

```powershell
$env:PMS_TEST_DIR = (Get-Location).Path
npm test
Remove-Item Env:PMS_TEST_DIR
```

## 8. Ubuntu VPS deployment

Replace example addresses, repository and domain before running commands.
Use a non-root deployment user with sudo. This example assumes a dedicated
Ubuntu 24.04 server and PostgreSQL on the same host.

### Install prerequisites

```sh
ssh deploy@203.0.113.10
sudo apt update
sudo apt install -y curl git ca-certificates postgresql nginx certbot python3-certbot-nginx
curl -fsSL https://deb.nodesource.com/setup_24.x -o /tmp/nodesource-24.sh
less /tmp/nodesource-24.sh
sudo bash /tmp/nodesource-24.sh
sudo apt install -y nodejs
sudo npm install -g pm2
node -v
npm -v
sudo systemctl enable --now postgresql nginx
sudo -u postgres psql
```

In psql create the staging database once.

```sql
CREATE ROLE pms_stage LOGIN;
\password pms_stage
CREATE DATABASE project_management_stage OWNER pms_stage;
\q
```

### Install from source

```sh
git clone https://example.com/your-team/backend.git ~/project-management
cd ~/project-management
npm ci
npm run build
```

### Alternative compiled upload

From the local backend root, build and transfer the runtime files. Include
dist (with migrations, seeders and templates), the CLI helper, both package
files and the staging example. Keep the remote folder free of src so the
CLI selects compiled JavaScript.

```sh
npm run build
tar -czf ../pms-release.tgz dist scripts/run.js package.json package-lock.json env/.env.stage.example
scp ../pms-release.tgz deploy@203.0.113.10:~/
```

On the VPS use a fresh release directory.

```sh
mkdir -p ~/project-management
cd ~/project-management
tar -xzf ~/pms-release.tgz
npm ci --omit=dev
```

### Configure and start either release

Provision the real files on the host. Keep the existing stage secret on
subsequent deployments. For the same-host setup use DB_HOST=127.0.0.1,
DB_USERNAME=pms_stage and DB_SSL=false for local loopback only. For a
remote database use its hostname and verified SSL. Set the API and frontend
HTTPS URLs, SMTP credentials, JWT secret and first administrator details.

```sh
cd ~/project-management
umask 077
printf 'APP_ENV=stage\n' > .env
cp -n env/.env.stage.example env/.env.stage
chmod 600 .env env/.env.stage
node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"
nano env/.env.stage
npm run database
npm run seeders  # only for initial setup or missing defaults
pm2 start npm --name project-management -- start
pm2 startup
# Execute the sudo command printed by PM2, then save the process list.
pm2 save
curl -fsS http://127.0.0.1:5000/api/v1/health
```

### Domain and HTTPS

Point the API domain's A record to the VPS public IP. Allow inbound HTTP
and HTTPS and keep SSH available. Keep PostgreSQL and port 5000 private.
Replace api.example.com in the server block and Certbot command.

```sh
sudo tee /etc/nginx/sites-available/project-management >/dev/null <<'NGINX'
server {
    listen 80;
    server_name api.example.com;
    location / {
        proxy_pass http://127.0.0.1:5000;
        proxy_set_header Host $host;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_set_header X-Forwarded-For $remote_addr;
    }
}
NGINX
sudo ln -s /etc/nginx/sites-available/project-management /etc/nginx/sites-enabled/project-management
sudo nginx -t
sudo systemctl reload nginx
sudo certbot --nginx -d api.example.com
sudo certbot renew --dry-run
curl -fsS https://api.example.com/api/v1/health
```

### Update and inspect

Back up the database before applying reviewed migrations. For a source
checkout run the commands below. For compiled uploads replace the Git,
install and build steps with a fresh compiled release and production install.
Preserve the protected configuration. Coordinate downtime if a migration
is incompatible with the old application.

```sh
cd ~/project-management
umask 077
pg_dump -h 127.0.0.1 -U pms_stage -Fc project_management_stage > ~/pms-$(date +%Y%m%d-%H%M%S).dump
git pull --ff-only
npm ci
npm run build
npm run database
pm2 restart project-management
pm2 status
curl -fsS https://api.example.com/api/v1/health
pm2 logs project-management --lines 100
```

Stop on any failed step. Check backups before restoring. Run seeders only
when new defaults are required.

## 9. Troubleshooting

- **Missing settings** — Check the working directory, root selector and
  selected profile. Fill the named keys and restart.
- **Connection refused** — Verify the PostgreSQL service, host and port.
  Test with `psql -h localhost -U pms_local -d project_management_local`.
- **Permission denied** — Verify ownership of the target database and
  schema. Use the role authorized to run migrations.
- **Missing relation** — Confirm the database name and run the migrations.
  Verify the release contains dist/database/migrations.
- **Invalid credentials** — Check active status and the original password.
  Reseeding preserves existing accounts. Use password recovery when needed.
- **No email** — Check SMTP credentials, sender verification, TLS and logs.
  Check that dist/templates/email is present after building.
- **Address in use or 502** — Check PORT, PM2 logs and the local health URL.
  Match the Nginx upstream port and run `sudo nginx -t`.
- **401 or 403** — Log in again and verify the active role. Select the
  correct Postman profile and ensure the Bearer token was saved.

## 10. Password Category Master and Password Management

Categories are global. Each project_passwords row references one project and one password_categories row by UUID. Foreign keys use NO ACTION. The service locks access, the active project and any target category in the write transaction before it creates or reassigns credentials. Category deletion and deactivation check all projects. Project Master checks user assignments and passwords. Both include inactive and recoverable soft-deleted credentials. A dependency returns 409 even for Super Admin. Check failures abort the write. Renames preserve IDs, ciphertext, recipients and ownership. No purge or restore API exists.

### Setup and deployment

1. Follow sections 1–3 to install with `npm install` and select the profile in `.env`. Run `npm run database` for schema only and `npm run seeders` for menu grants and initial categories Gmail, SOP and Cprocket. Stable seed keys preserve deliberate renames and deletions. No account credentials are seeded in this module.
2. Generate a separate 32-byte key for each environment in a private terminal with `node -e "process.stdout.write(require('node:crypto').randomBytes(32).toString('base64'))"`. Deliver it via a secret manager or the protected profile file. Process variables override profile encryption settings. Never put keys in source control, shell history, logs, Postman or the database. Keep them separate from JWT, SMTP, admin and database secrets.
3. Set `PASSWORD_ENCRYPTION_ACTIVE_KEY_VERSION=v1` and populate `PASSWORD_ENCRYPTION_KEY_V1` with the generated standard base64 value. Missing or malformed required key material returns 503 during encryption or decryption. Other modules and masked reads remain available. Login hashing stays on bcrypt.
4. Run `npm run dev` locally. For a VPS use `npm run build` then `npm start`. Follow section 8. Keep the server loopback-only. Terminate HTTPS at the trusted proxy and overwrite X-Forwarded-Proto. Stage requires secure requests on these routes. Disable request and response body capture, database parameter logging, tracing payloads and proxy caching. Keep credentials out of URLs.
5. Run `npm run typecheck`, `npm run lint`, `npm run build` and `npm test`. Section 7 enables the real SQL Server suite. Use a fresh disposable database each run with a test-only v1 key and a test account. The suite changes seed data and temporarily adds audit constraints to simulate write failures. Without PMS_TEST_DIR, the database suite skips. Unit tests use real AES-GCM with mock nonce storage.

### Encryption and recovery

AES-256-GCM uses a random 12-byte IV, a 16-byte authentication tag and authenticated project and credential UUIDs. Only reveal selects encrypted fields. Normal responses use eight asterisks. The password_nonces table reserves each IV by SHA-256 key fingerprint, including after replacement. Writes stop at one million committed encryptions per key. Monitor counts grouped by fingerprint, rotate ahead of the limit and never share keys across databases. Preserve this table with the database.

For rotation, provision a fresh PASSWORD_ENCRYPTION_KEY_V2 on every server while retaining V1. Set the active version to v2 and restart all instances. New and replaced passwords use v2. Inventory versions with `SELECT key_version, COUNT(*) FROM project_passwords GROUP BY key_version`. To re-encrypt an active record, an authorized operator can reveal it and immediately submit the unchanged value through the stored-password endpoint using a trusted client with logging disabled. This updates passwordUpdatedAt and audits both operations. There is no bulk export or background re-encryption. Retain old keys for inactive and deleted rows and every backup that requires them. Back keys up separately with restricted, audited access and test restoration in isolation. After restoring an older database snapshot, provision a fresh active version before accepting writes. Lost keys cannot be recovered from ciphertext.

### Authorization and usage

The existing permission catalog supplies settings.password_categories and project.passwords. Each needs view plus the applicable create, edit, delete, change_status or reveal action. Stored-password replacement requires edit. Only Super Admin gets the global category counts and project-wide audit feed. Project Master administrators see aggregate project dependencies. Password Management users may read the category dropdown. Other credential operations require an active project in the live assignment list or Super Admin access. Recipient tracking grants no permissions and sends no messages.

Send a bearer token to the following paths under `/api/v1`. Each reveal, stored-password replacement and credential deletion requires the caller's own application login password in currentPassword, including for Super Admin. Verification applies only to that request. No reusable verification window or separate endpoint exists. Pass the JSON body through the proxy even for DELETE. Each process limits these operations collectively to 20 attempts per user per five minutes and reveals to 10 per credential per five minutes. Use a shared limiter before scaling across workers. Reveal returns data.password only after authentication, tag verification and audit commit. Responses prohibit caching. Replacement changes only the stored value.

| Method | Path | Operation | Body fields |
| --- | --- | --- | --- |
| POST | `/password-categories` | Create Category | `name` |
| GET | `/password-categories` | Get All Categories | — |
| GET | `/password-categories/:id` | Get Category Details | — |
| PATCH | `/password-categories/:id` | Update Category | `name` |
| DELETE | `/password-categories/:id` | Delete Category | — |
| PATCH | `/password-categories/:id/status` | Change Category Status | `isActive` |
| GET | `/password-categories/dropdown` | Category Dropdown | — |
| GET | `/password-categories/:id/usage` | Check Category Usage | — |
| POST | `/projects/:projectId/passwords` | Create Credential | `categoryId`, `username`, `password`, `comments`, `twoFactorStatus`, `accessAs`, `accessGivenTo`, `forwardedTo` |
| GET | `/projects/:projectId/passwords` | Get All Credentials | — |
| GET | `/projects/:projectId/passwords/:id` | Get Credential Details | — |
| PATCH | `/projects/:projectId/passwords/:id` | Update Credential | `categoryId`, `username`, `comments`, `twoFactorStatus`, `accessAs`, `accessGivenTo`, `forwardedTo` |
| DELETE | `/projects/:projectId/passwords/:id` | Delete Credential | `currentPassword` |
| POST | `/projects/:projectId/passwords/:id/reveal` | Reveal Password | `currentPassword` |
| PATCH | `/projects/:projectId/passwords/:id/password` | Change Stored Password | `currentPassword`, `newPassword` |
| PATCH | `/projects/:projectId/passwords/:id/status` | Change Credential Status | `isActive` |
| GET | `/projects/:projectId/passwords/:id/history` | Credential History | — |
| GET | `/projects/:projectId/users/dropdown` | Project Users Dropdown | — |
| GET | `/projects/:projectId/password-audit-logs` | Password Audit Logs | — |

Create requires categoryId, username and password. Other metadata is optional. Usernames are trimmed, case-sensitive and unique within each project and category for non-deleted rows. Passwords retain whitespace and Unicode, with 1–1024 code points. Category names use normalized spacing and case-insensitive uniqueness, including inactive and deleted names. Status requires a JSON boolean. Metadata edits preserve omitted fields. Send null to clear accessAs or comments. Keep passwords, OTPs, seeds and recovery codes out of all metadata. Two-factor status is ENABLED, DISABLED or UNKNOWN.

Access and forwarding arrays each accept up to 100 distinct objects containing either an active project userId or an externalName up to 150 characters. Send [] to clear one group. The same person can appear in both groups. password_recipients tracks the current groups. Append-only password_audit_logs records actors, events, field names, timestamps and recipient counts. Denied sensitive operations omit project and credential references. Individual history remains accessible after soft deletion to authorized project users.

Lists accept page, limit (1–100), sortOrder, search and isActive. Categories sort by name, isActive, createdAt or updatedAt. Credentials add categoryId, twoFactorStatus and accessAs filters, search usernames and category names, and support sorting by username, category, accessAs, twoFactorStatus, isActive, passwordUpdatedAt, createdAt or updatedAt. Audit queries accept pagination and sortOrder. Project audit also filters by action, performedBy, passwordId and inclusive ISO datetime bounds from and to.

In [Postman](postman/collection.json), sign in on a disposable profile, set projectId and userId for the same project and supply private dummyCredentialPassword and newDummyCredentialPassword values. Create Category and Create Credential capture passwordCategoryId and passwordId. Test reveal before deactivation or deletion. Never save live responses or export filled environments. The reveal script stores no secrets.

## 11. Content Calendar

Use Project Management ? Content Calendar to plan posts, track publication and check seven-day reviews. The API does not publish to Instagram, contact linked sites, collect metrics or run scheduled jobs.

### Setup and access

Run `npm install` with Node 22.13 or newer. Select the existing environment in `.env` and configure its database, JWT and application settings as described in sections 1?3. There are no calendar secrets or additional environment variables. Run `npm run database` on the intended database after backup. Local SQL Server uses the guarded loopback synchronizer or migrations according to `LOCAL_DB_SYNCHRONIZE`. PostgreSQL uses migrations. The new migration is `1797724800000-ContentCalendar` on each driver. Run `npm run seeders` explicitly to reconcile menus and Super Admin mappings. Schema setup never seeds data. No sample posts are inserted. Use `npm run dev` locally or `npm run build` followed by `npm start`.

Send a bearer token to `/api/v1/projects/:projectId/content-calendar`. The same endpoints are mounted at `/api/projects/:projectId/content-calendar`. Use UUIDs for both project and content IDs. Every request requires the existing `project.content_calendar.view` grant and an active project in the caller's scope. Super Admin has all active projects. Other accounts need assignment. The table shows extra grants under the same menu. Writes recheck access inside the existing access transaction and lock the project. No new role mappings or permission model are needed.

| Method | Path relative to base | Extra grant | Result |
|---|---|---|---|
| POST | / | create | Create a manual record (201) |
| GET | / | ? | Filtered page and pagination metadata |
| GET | /:id | ? | Record, review and action flags |
| PATCH | /:id | edit | Change descriptive fields only |
| DELETE | /:id | delete | Soft delete with actor |
| PATCH | /:id/status | change_status | Change status and record publication |
| PATCH | /:id/reschedule | edit | Change local date and time, optionally timezone |
| GET | /calendar | ? | Chronological groups by local date, inclusive fromDate and toDate required, at most 93 days |
| GET | /summary | ? | Counts by status and format, overdue, upcoming and due for review |
| GET | /dropdowns | ? | Values, labels and default timezone |
| GET | /excel/template | ? | Blank formatted workbook |
| POST | /excel/preview | create | Read-only validation and duplicate report |
| POST | /excel/import | create | Transactional import |
| GET | /excel/export | ? | Chronological workbook of filtered records |
| PATCH | /bulk/status | change_status | Update a set of records atomically |
| DELETE | /bulk/delete | delete | Soft delete a set atomically |

### Scheduling and storage

A minimal POST body is shown below.

```json
{
  "publishDate": "2026-12-15",
  "publishTime": "12:30",
  "format": "STATIC",
  "focus": "Full range",
  "headline": "What's your type?"
}
```

The `content_calendars` table extends the managed base with a UUID, audit timestamps and creator/updater references. It stores the restricted project foreign key, DATE and TIME, timezone, UTC scheduled and actual publication instants, platform, source, the fields below, a headline hash, and soft deletion time and actor. Project, schedule, local date/time, status, format and deletion indexes support filtering. Project Master reports `dependencies.contentCalendar` alongside passwords and assigned users. Even cancelled, historical and recoverable deleted content blocks deletion and deactivation. Renaming preserves the project ID.

The server derives `projectId` from the route and audit actors from the session. Manual and Excel inputs use the same strict schema. The only platform is `INSTAGRAM`. Source is `MANUAL` or `EXCEL`. A filtered unique index covers project, platform, UTC instant and the SHA-256 hash of the trimmed, whitespace-collapsed, lowercase headline for non-deleted rows. Display text is preserved. Different headlines may share a time. Create, update and reschedule conflicts return 409 with `CONTENT_ALREADY_EXISTS`.

Use an IANA zone, default `Europe/London`. Local schedules handle GMT and British Summer Time independently of the server timezone. A missing spring clock time fails validation. A repeated autumn time uses the earlier instant. Rescheduling without timezone retains the existing zone. Historical records are permitted.

Working statuses are `CHECK_BRIEF`, `PLANNED` (default), `IN_PROGRESS` and `READY`. Use a status body such as `{"status":"PUBLISHED","publishedAt":"2026-01-09T10:30:00Z"}`. Publication defaults to now and forbids future actual timestamps. It preserves the schedule and locks both the status and actual timestamp. Descriptive edits remain available. `CANCELLED` retains the row. A past schedule is overdue only while working. Publication never happens automatically. The review date is seven calendar days after the actual local publication date. Review becomes due at the start of that date. The API computes `reviewDate`, `isReviewDue` and `isOverdue` at read time.

Filter by `format`, `source`, `status`, `platform`, `isOverdue`, `fromDate`, `toDate` or `search` (focus, headline, business goal, caption and hashtags). Page numbers start at 1. The default limit is 10 and maximum is 100. Sort by publishDate, publishTime, scheduledAt, createdAt, updatedAt, status, format, focus or headline using ASC or DESC. Default order is date, time, UUID. Bulk bodies take `ids` with 1?100 UUIDs and, for status changes, the same publication fields as the individual endpoint. IDs are deduplicated. Missing, deleted or foreign records fail the entire request.

### Excel and Postman

Import `postman/collection.json` and the matching local or stage environment. Log in, set `projectId`, `fromDate` and `toDate`, then open Project Management ? Content Calendar. Create Content captures `contentId`. For Excel Management use Send and Download for the template. Fill the **Content Calendar** sheet starting at row 7. Keep all eleven headers, even if optional fields are blank.

| Column | Header | Field | Input |
|---|---|---|---|
| B | Publish date | publishDate | Required, API YYYY-MM-DD |
| C | UK time | publishTime | Required, API HH:mm |
| D | Format | format | STATIC, REEL or CAROUSEL |
| E | Focus | focus | Required, trimmed, 255 characters |
| F | Headline or opening line | headline | Required, 1000 characters |
| G | Business goal | businessGoal | Optional, 2000 characters |
| H | Measure after 7 days | measureAfter7Days | Optional criteria, 1000 characters |
| I | Status | status | Blank defaults to PLANNED |
| J | Caption | caption | Optional, 10000 characters including line breaks |
| K | Hashtags | hashtags | Optional, 5000 characters |
| L | Link | link | Optional HTTP or HTTPS target, 2048 characters |

1. Select **Preview Excel** ? Body ? form-data ? file ? Select Files. Choose one local XLSX. Supply timezone and platform as text. The parser prefers the visible Content Calendar sheet, otherwise the first visible sheet with matching headers in rows 1?20. The original B6 layout and reordered first-row headers work. Case, line breaks and repeated header spaces are normalized. Duplicate and missing headers fail. Titles and blank rows are ignored.
2. Use Excel dates (1900 or 1904 system), numeric serials, `Tue 15 Dec 26`, `15 Dec 2026`, `15/12/2026` or ISO dates. Weekdays must match. Two-digit years mean 2000?2099. Time cells, day fractions, `07:45` and `6:30 PM` are supported at minute precision. Format and status labels accept spaces or underscores and mixed case. Hyperlinks use their target URLs.
3. Check the actual row numbers, errors, warnings and counts. Each row is VALID, INVALID or DUPLICATE. Preview makes no writes. For a PUBLISHED row the eleven columns lack the actual instant. Only set `confirmScheduledPublication=true` if the scheduled instant is correct and in the past. If the actual time is available, append an optional **Published at** column with ISO 8601 text including Z or an offset. When this column exists all published rows must supply it. Alternatively enter the actual publication manually. Preview warns about this assumption.
4. Select the same file again for import. The API reparses it, rechecks access and compares against both the file and database. Default `ALL_OR_NOTHING` rejects the entire file on any error or duplicate. Explicit `VALID_ONLY` skips those rows and reports counts. Neither overwrites records. Zero eligible rows fail with 422. A database failure rolls back all batches.
5. Export applies listing filters without pagination. Narrow filters if more than 1000 records match. Text is written literally, including formula-like captions. Export preserves local date and wall time. The original columns omit IDs, audit data, source, actual publication, timezone, platform and derived flags. Reimport with the corresponding timezone. Separate mixed-zone rows before reimport. Reimport into the same project reports duplicates.

Uploads are memory-only. Limits are 5 MiB compressed, 24 MiB expanded, 256 archive entries, 10 sheets, 64 columns, 1020 physical rows per sheet, 40000 cells across sheets and 1000 data rows. Use a plain workbook without passwords, macros, embedded binaries or formula cells. Unsupported uploads return 415, oversized uploads 413, malformed workbooks 400 and rejected data imports 422. No external resources are fetched.

### Verification

Run `npm run typecheck`, `npm run lint`, `npm run build` and `npm test`. The calendar unit and Excel suites generate workbooks in memory. The live lifecycle test uses the dedicated fresh SQL Server profile from section 7 with `PMS_TEST_DIR` set. It exercises all routes, live grants, project dependencies, concurrency and rollback using a temporary check constraint. The integration suite skips when the test profile is absent. Never point it at a shared database.

## 12. Action Tracker

Use **Project Management ? Action Tracker** for project follow-ups. The Person is the supplier, customer or other contact being followed up with. The action owner is the internal user responsible for that follow-up. The tracker owner coordinates the whole tracker. None of these fields grants access.

### Setup and access

Use the existing Node version and environment profiles described above. Run the following from the backend root, with the intended database selected and backed up.

```sh
npm install
npm run database
npm run seeders
npm run dev
```

The schema command uses the guarded local SQL Server synchronizer or reviewed migrations. Migration **1797811200000-ActionTracker** exists for SQL Server and PostgreSQL. Startup never seeds records. The catalog already contains `project.action_tracker`. The permission seeder reconciles the menu, five action keys and Super Admin grants idempotently. It preserves other roles and creates no examples. Give ordinary roles **view** plus the required actions, and assign users to the active project. Super Admin has access to all active projects. An eligible owner has an active account and role and either project membership or system Super Admin access. Inactive owners remain on historical actions and can be replaced. Changes use the existing access transaction, recheck permissions and lock the active project.

### Routes

Both `/api/projects/:projectId/action-tracker` and `/api/v1/projects/:projectId/action-tracker` accept a Bearer token. IDs are UUIDs. Paths below are relative to this base. All operations require view. The final column lists any additional grant.

| Method | Path | Purpose or input | Extra grant |
|---|---|---|---|
| GET | /settings | Saved tracker or suggested name and null owner | ? |
| PUT | /settings | trackerName (2?255 characters), trackerOwnerId | edit |
| POST | / | Create action and optional initial notes (201) | create |
| GET | / | Filtered actions with pagination, latest update and calculated flags | ? |
| GET | /:id | Details, project, owner, update count and audit metadata | ? |
| PATCH | /:id | action, businessUnit, person, priority, whyItMatters, dateRaised | edit |
| DELETE | /:id | Soft-delete the action | delete |
| PATCH | /:id/status | status and optional notes | change_status |
| PATCH | /:id/assign | ownerId | edit |
| PATCH | /:id/due-date | dueDate and optional notes | edit |
| POST | /:id/updates | Append notes, refresh action metadata and return action (201) | edit |
| GET | /:id/updates | Newest first, with author, timestamp, page and limit | ? |
| GET | /summary | Filtered aggregate counts | ? |
| GET | /dropdowns | Priority, status, flag, eligible owners, persons and business units | ? |
| GET | /excel/template | Blank XLSX with tracker metadata and dropdowns | ? |
| POST | /excel/preview | Validate multipart file without writes | create |
| POST | /excel/import | Revalidate multipart file and apply importMode | create |
| GET | /excel/export | Download all filtered actions up to 1,000 | ? |
| PATCH | /bulk/status | ids, status | change_status |
| PATCH | /bulk/assign | ids, ownerId | edit |
| DELETE | /bulk/delete | ids | delete |

Bulk requests accept 1?100 IDs, deduplicate them and verify every record before writing. A missing, deleted or foreign action fails the entire transaction. Status updates count actual transitions. Assignment and deletion count affected actions.

### Storage and business rules

- `action_tracker_settings` has a unique project foreign key and a user foreign key for the tracker owner. GET suggests ?{project name} Action Tracker? without writing. Actions can be created before configuration. Only PUT changes settings.
- `action_tracker_items` belongs to one project and references users for ownership and audit metadata. A unique project/reference index includes deleted rows. References are trimmed, uppercased and immutable (maximum 50 characters). Under the transaction's project lock, automatic numbering starts after the historical row count and skips existing and incoming custom references. Gaps are possible. Two projects may both use ACT-0001.
- `action_tracker_updates` references an action and author. Notes append transactionally, including during creation, status or due date changes and Excel import. A latest-note lookup orders by creation time and ID. Deletion stores the actor and time while retaining updates. No separate general audit log exists. Project Master includes all historical actions in `dependencies.actionTracker`, blocking deletion and deactivation even after soft deletion. Settings alone are excluded. Renames preserve links.
- POST requires action (1?5,000), person (1?255), ownerId, dueDate and priority. Optional fields are referenceNo, businessUnit (255), whyItMatters (3,000), status, dateRaised and notes (1?5,000). Blank business units display the current project name. The route determines the project. System fields and unknown fields are rejected. Manual creation defaults to MANUAL, NOT_STARTED and today's business date. Use ISO YYYY-MM-DD dates. Historical dates are allowed, dateRaised cannot be future, and dueDate must be at least dateRaised.
- Priority order is CRITICAL, HIGH, MEDIUM, LOW. Open statuses are NOT_STARTED, IN_PROGRESS, WAITING_ON_THEM, WAITING_ON_US and ON_HOLD. COMPLETED sets completedAt for manual transitions. Reopening clears it. CANCELLED also clears it. Neither closed status is overdue.
- The project model has no timezone. Set the process environment variable `BUSINESS_TIMEZONE` to an IANA zone or use the calendar default Europe/London. Each request compares calendar days. Closed actions take their status as flag. Open actions before today are OVERDUE, today DUE_TODAY, the next three days DUE_SOON and later dates ON_TRACK. daysRemaining is signed. overdueDays is positive only for overdue actions. Flags are computed on read, including SQL filtering and aggregation before pagination.

### Queries and summaries

Default order is open first by ascending due date, higher priority on ties, then closed actions, with ID as a stable tie-breaker. Use page (default 1), limit (default 10, maximum 100), sortOrder (ASC or DESC), and sortBy (referenceNo, action, person, owner, businessUnit, dueDate, dateRaised, priority, status, createdAt or updatedAt).

Search matches reference, action, business unit, person, owner display name, justification and latest notes. Combine `search`, `person`, `ownerId`, `priority`, `status`, `flag`, `businessUnit`, `assignedToMe=true`, `source=MANUAL` or `EXCEL`, inclusive `dueFrom`, `dueTo`, `raisedFrom` and `raisedTo`. For example, use `?status=WAITING_ON_THEM&flag=OVERDUE`. Summary and export use the same filters without pagination. Summary returns totalActions, openActions, completed, cancelled, overdue, dueToday, dueSoon, waitingOnThem, waitingOnUs, assignedToMe and counts by priority.

### Excel workflow

Download the template. Rows 1?5 show the title, tracker details and instructions. Enter actions from row 7. The first visible sheet with matching headers within rows 1?20 is used. First-row headers and reordered columns work. Case, repeated whitespace, line breaks and slash spacing are normalized. Duplicate headers fail.

| Column | Destination and rules |
|---|---|
| Flag | Ignored on input, recalculated on export |
| Ref | referenceNo, generated at import when omitted |
| Action | Required action |
| Project / BU | Descriptive businessUnit only |
| Person | Required contact text |
| Owner | Required ownerId resolved by exact normalized email, display name or full name. Use email for ambiguous names |
| Due Date | Required dueDate |
| Priority | Required priority label or code |
| Status | Status label or code, defaults to Not Started |
| Why it matters | whyItMatters |
| Date Raised | Required dateRaised |
| Notes / Update | First follow-up on import, latest on export |

1. Submit one multipart `file` (.xlsx only, up to 5 MiB). The in-memory parser bounds expanded content to 24 MiB, 10 sheets, 1,020 worksheet rows, 64 columns, 40,000 cells and 1,000 actionable rows. It rejects encrypted, macro-enabled and corrupt files. Business formulas produce row errors. Flag formulas are ignored. It never fetches linked resources or saves uploads.
2. Date cells, numeric serials (1900/1904), 20 Nov 2026, DD/MM/YYYY and YYYY-MM-DD work. Text labels such as ?Waiting on them? are normalized. Blank rows and rows with both Ref EXAMPLE and Notes DELETE THIS ROW are skipped. The preview reports real row numbers, VALID, INVALID or DUPLICATE, counts, errors, duplicate matches and warnings. Completed imports keep completedAt null. Tracker name mismatches warn without changing settings.
3. Re-upload the file for import. Default `ALL_OR_NOTHING` rejects any errors or duplicates. Explicit `VALID_ONLY` skips them. Zero valid actions returns 422. References are checked against the file and project history. Blank references use an indexed hash of normalized action, person, owner, date raised and due date scoped to the project. Manual creation allows similar descriptions. Import rechecks ownership and duplicates under lock, inserts EXCEL actions and notes in batches and rolls back failures.
4. Export uses the same layout, literal string cells, calculated flags, dates, owner names or disambiguating emails, dropdown labels and latest notes. Narrow filters if more than 1,000 actions match. Reimport never overwrites history.

### Postman, tests and build

Import `postman/collection.json` and the appropriate local or stage environment. Log in to populate accessToken. In **Project Management ? Action Tracker** set projectId, use Dropdown Values to choose ownerId, and set fromDate and toDate. Create Action captures actionId. Choose the workbook manually in each multipart request. Use Send and Download for XLSX responses. Run deletion requests last against disposable data.

```sh
npm run typecheck
npm run lint
npm run build
npm test
npm start
```

Unit and workbook tests in `tests/action-tracker*.test.js` generate data in memory. For the live HTTP lifecycle in `tests/action-tracker-api.js`, follow section 7 and set PMS_TEST_DIR to a fresh isolated, migrated, seeded loopback SQL Server test profile before running npm test. This suite tests all routes, permission revocation, mixed-project rejection, reference and import concurrency, injected rollback failures, history, Excel round trips and project usage. It skips without that profile. Build before running integration tests because the HTTP harness loads dist.

## 13. Document Library

Each project has a private tree of folders and files, including images. Use `/api/v1/projects/:projectId/document-library` or the compatible `/api/projects/:projectId/document-library` prefix. IDs are UUIDs. See [all 28 endpoints and 42 cURL examples](docs/document-library-curl.md).

### Setup and access

1. Run `npm install`. Select the local or stage profile as described in sections 1?3. Set the options below in that profile or in the process environment. Process settings take precedence for this module.
2. Back up the target database and storage. Run `npm run database` explicitly. PostgreSQL and migration-mode SQL Server use migration 1797897600000. Guarded local SQL Server sync also supports these entities. Schema setup does not seed.
3. Run `npm run seeders` to reconcile the existing Project Management ? Document Library menu (`project.documents`) and Super Admin mappings. This creates no documents or folders. Grant other roles only the required actions and assign projects.
4. Run `npm run dev` locally. For a compiled release run `npm run build` then `npm start`. Keep the working directory stable if using relative paths.

Every operation requires view permission and an active accessible project. Super Admin has access to all active projects. Create grants folder creation. Upload grants new file uploads. Edit grants metadata changes, moves and restore. Replacement requires edit and upload. Download covers previews, downloads and ZIPs. Delete covers recycling. Only Super Admin with delete may purge. The API resolves live permissions and rechecks them in locked writes.

### Files and folders

| Category | Extensions |
| --- | --- |
| Image | jpg jpeg png webp gif bmp tif tiff heic avif svg |
| PDF | pdf |
| Document | doc docx odt rtf |
| Spreadsheet | xls xlsx ods csv |
| Presentation | ppt pptx odp |
| Text | txt md log |
| Video | mp4 mov avi mkv webm |
| Audio | mp3 wav aac m4a ogg |
| Archive | zip rar 7z |
| Design | psd ai eps fig |
| Data | json xml |

Send one or more multipart `files` fields to POST `/files/upload` with optional folderId and description. Omitting folderId stores files at root. Upload batches commit together. Replace via PUT `/files/:id/replace` with one `file` of the same extension and optional description. The ID, display name, uploader and folder survive replacement. The new bytes receive a fresh key and SHA-256 checksum. Identical content is allowed.

Set parentFolderId when creating a folder. A null parent means root. Names are trimmed and normalized. Each active folder name and each active filename must be unique ignoring case within its parent, including root. Duplicate names return 409. Use destinationFolderId for moves. Cycles, cross-project references, deleted destinations and moves exceeding the depth limit anywhere in the active subtree are rejected. Renaming and moving preserve storage keys. Files retain their extension.

Requests for `/files/:id/preview` stream PDF, JPEG, PNG, WebP, GIF, plain text, MP4, MOV, WebM, MP3, WAV, AAC, OGG and M4A with sandbox and nosniff headers. Playback depends on browser codecs. Media accepts a single byte range (206 or 416). Other formats, including SVG, Markdown and XML, are attachment-only through `/files/:id/download`. ZIP downloads validate selected files and total input bytes first, then stream flat entries with numbered names for collisions. The summary reports active counts by category, folder count and logical active, trash and total bytes. It excludes storage-provider versions and pending cleanup.

### Storage and deployment

| Setting | Default and meaning |
| --- | --- |
| STORAGE_DRIVER | local or s3, default local |
| LOCAL_STORAGE_PATH | ./storage, private persistent root |
| DOCUMENT_MAX_FILE_SIZE_MB | 50 MiB per ordinary file |
| DOCUMENT_MAX_VIDEO_SIZE_MB | 200 MiB per video |
| DOCUMENT_MAX_UPLOAD_SIZE_MB | 250 MiB combined file data |
| DOCUMENT_MAX_FILES | 10 files per request |
| DOCUMENT_MAX_FOLDER_DEPTH | 5 levels below project root |
| DOCUMENT_BULK_LIMIT | 100 selected records |
| DOCUMENT_MAX_ZIP_SIZE_MB | 500 MiB of uncompressed inputs |
| DOCUMENT_SCANNER_PATH | Empty disables malware scanning |
| AWS_REGION, AWS_S3_BUCKET | Region and private bucket for S3 |
| AWS_ACCESS_KEY_ID, AWS_SECRET_ACCESS_KEY, AWS_SESSION_TOKEN | Optional credentials. Prefer the SDK credential chain and IAM roles. |

No AWS configuration is needed for local-only use. Keep the bucket private with public access blocked. Limit the service identity to object get, put and delete on the documents prefix. No public ACLs, signed links or static storage routes are used. S3 versioning may retain noncurrent versions after DeleteObject. Apply the organization's approved lifecycle policy. The provider on each document determines how it is read, replaced or purged. Keep any previously used local volume and bucket configured after switching drivers.

On a VPS use a persistent private directory outside the release and web roots, accessible only by the service user. In Docker mount a persistent volume at LOCAL_STORAGE_PATH. Use a shared volume or S3 for multiple instances. Back up the database and objects together. Do not publish storage via Nginx. Allow multipart overhead at the reverse proxy (for example `client_max_body_size 260m` for default limits). Size upstream timeouts and temporary disk for concurrent uploads and scans. Multer writes to per-request OS temporary directories with private permissions and removes them on completion or failure. After a crash, review stale pms-doc-* directories with uploads stopped.

The allowlist in `src/constants/document-types.ts` maps MIME types, preview behavior, signatures and limits. GET `/configuration` exposes effective limits in bytes. Unknown formats, executables and macro-enabled Office extensions are blocked. Validation checks declared types, signatures, UTF-8, JSON, XML without DTDs and bounded Office container markers. Legacy Office and JSON validation can use memory up to the file limit plus parsing overhead. Header checks cannot guarantee decodability or absence of malware. No scanner is bundled. To require scanning, set DOCUMENT_SCANNER_PATH to a trusted executable that accepts one local filename. Exit 0 accepts, 1 rejects and any other failure or 60-second timeout returns 503. Files stay in temporary storage until all pass. Rejected bytes are discarded. Never configure a scanner that rewrites inputs.

### Trash, history and recovery

`document_files` and `document_folders` reference projects and users with composite folder references for project isolation. Active and trashed records block project deletion and deactivation. Project rename is safe. `document_activities` retains immutable identifiers after purge and does not block project deletion.

Recycle operations preserve bytes. Folder deletion marks active descendants with a shared batch ID. Trash lists deletion roots. Restore the root to recover just that batch. A missing or deleted original parent requires an explicit available destination or null for root. Resolve name conflicts before retrying. Independently deleted children must be resolved before purging their parent. No automatic retention job runs.

Permanent deletion marks the batch as purging before storage removal. It stays unavailable for restore on failure. Fix storage or permission issues and retry the same Super Admin request until metadata finalizes. A missing object is safe to delete again. The `document_cleanup` table records pending upload and replacement keys. If cleanup fails or the process crashes, stop uploads and replacements, back up metadata and inspect the outstanding rows. Verify that no active or trashed file references the exact key. Only for confirmed orphans, remove that key from its recorded provider, then clear its cleanup row after verifying removal. Never remove a referenced key.

### Verification and API change rule

Import `postman/collection.json` and the local or stage environment. Login captures accessToken. Set projectId and a separate destinationFolderId. Folder creation captures folderId and root creation also sets parentFolderId. Upload captures fileId and optional secondFileId. Choose local files in multipart requests. Use Save Response to File for binary responses. Examples are independent and include destructive operations, so use disposable records.

Run `npm run typecheck`, `npm run lint`, `npm run build` and `npm test`. The document suite runs Express and TypeORM migrations against in-memory PostgreSQL via PGlite, uses a temporary filesystem, and mocks the AWS SDK. Section 7 covers the separate SQL Server integration suite. The route test checks method and path coverage in both Postman and cURL.

For every backend API addition, removal, rename or change to authentication, query, body or response, update the existing Postman collection, matching cURL commands, API descriptions, request and response examples, and applicable automated tests in the same change.

### Implementation files

| Area | Files |
| --- | --- |
| New HTTP handlers | `src/routes/document-library.routes.ts`, `src/controllers/document-library.controller.ts`, `src/validators/document-library.validator.ts`, `src/middlewares/document-upload.middleware.ts` |
| New metadata and storage code | `src/entities/document.entity.ts`, `src/repositories/document-library.repository.ts`, `src/services/document-library.service.ts`, `src/services/document-download.service.ts`, `src/services/document-storage.service.ts` |
| New format policy | `src/constants/document-types.ts`, `src/utils/document-validation.ts` |
| New migrations | `src/database/migrations/1797897600000-DocumentLibrary.ts` and `src/database/migrations/mssql/1797897600000-DocumentLibrary.ts` |
| New verification and examples | `tests/document-api.test.js`, `tests/document-library.test.js`, `docs/document-library-curl.md` |
| Updated application integration | `src/app.ts`, `src/database/data-source.ts`, `src/services/project-usage.service.ts`, `src/constants/permissions.ts`, `src/config/env.ts` |
| Updated configuration | `.env.example`, `env/.env.local.example`, `env/.env.stage.example`, `.gitignore`, `package.json`, `package-lock.json` |
| Updated tests and documentation | `tests/core.test.js`, `tests/project-api.js`, `README.md`, `postman/collection.json`, `postman/local.environment.json`, `postman/stage.environment.json` |
