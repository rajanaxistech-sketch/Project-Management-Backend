# Project Management API

V7 adds company workspaces, explicit credential grants, mandatory email verification, work logs, approvals and reporting. Read [the upgrade instructions](#v7-upgrade) before starting. See the [66 API contracts](docs/v7-api.md) and [verification report](docs/v7-report.md).

## 1. Install and run locally

Use Node.js 24 (minimum 22.13), npm and a running SQL Server with TCP enabled. Run from the backend root. Provision an empty database named `Project_Management_System` and a local SQL login permitted to create tables and indexes. Keep credentials private. For a fresh checkout, create the missing files without overwriting existing settings.

```sh
npm ci
node -e "const fs=require('fs');for(const p of ['.env','env/.env.local'])if(!fs.existsSync(p))fs.copyFileSync(p+'.example',p)"
node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"
```

Set `APP_ENV=local` in `.env`. Fill `env/.env.local` using the keys below. Set `INITIAL_COMPANY_NAME` to the verified name. Use a fresh random value for JWT_SECRET and a separate password for the first Super Admin. Quote dotenv values containing #. Real environment files are ignored by Git.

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
- Stage uses the PostgreSQL migration tree by default or the mssql subdirectory for a SQL Server profile. Verify each migration and its rollback on an isolated PostgreSQL copy before deployment. Check for duplicate normalized names/emails and oversized historical values. Back up before applying the schema. The upgrade preserves IDs, existing account roles, display names, settings and hashes. It leaves ADMIN as an ordinary role. Choose a **new, unused** bootstrap email before the first upgrade, then explicitly review previous administrators and assign access. Existing ADMIN users do not automatically gain access to every project.
- `npm run seeders` runs a separate locked transaction. It creates Super Admin, Project Manager, Graphic Designer, Developer, Client and the legacy MEMBER role. It also creates the menu and action catalog, Super Admin mappings, the first administrator, Healtheria, Cleopia Fragrances, APP_NAME and DEFAULT_PAGE_SIZE. Reruns preserve passwords, business role changes and assignments. A conflicting bootstrap email stops the transaction.
- Source checkouts use ts-node. Compiled releases use dist and the same CLI wrapper. Review both drivers when changing a mapped column or SQL expression.

## 4. Authentication and authorization

POST `/auth/login` with email and password. Read `data.token` and send `Authorization: Bearer <token>`. Login returns `data.user` and GET `/auth/me` returns that profile directly in data. Both include role, isSuperAdmin, permissions, menus and projects. PATCH `/auth/me` accepts firstName, lastName and mobileNumber. Only account administrators can change login email.

The server verifies HS256, expiry, identity and token version, then loads the live role, grants and projects. Removing permissions or project membership takes effect on the next request. Inactive or deleted accounts and roles cannot sign in. Role suspension, account status, email and role changes revoke sessions. POST `/auth/logout` revokes all sessions. PATCH `/auth/change-password` verifies currentPassword and sets newPassword. Administrative reset is a separate PATCH to `/settings/users/:id/reset-password` with newPassword. Public forgot-password and reset-password retain hashed, one-use 30-minute recovery tokens. Authentication requests subject to throttling share 20 attempts per IP per 15 minutes.

Each user has one global role. Business roles start with no permissions. Create a role under `/settings/roles`, then PUT its complete permissionKeys array to `/settings/roles/:id/permissions`. Empty arrays revoke all grants. Read `/settings/permissions` for available actions, `/settings/permissions/me` for effective keys and `/settings/permissions/menus` for non-empty branches. Permission checks apply at the route and again during locked writes. Delegates cannot edit their own role, grant unavailable privileges, manage superior accounts or change Super Admin. The last active Super Admin cannot be removed, disabled or demoted.

Super Admin has implicit access to all active projects. Only Super Admin can use GET `/settings/projects/dropdown` or PUT `/settings/users/:id/projects` with the complete projectIds array. Use [] to clear access. A user's projects are separate from role grants. GET `/me/projects` returns only accessible projects. Delegated user administration is limited to ordinary accounts whose memberships are within the caller's scope. New project-specific routes should validate projectId, apply projectAccess and scope database queries to that project.

### Project Master

Super Admin manages all projects. Delegated `settings.projects.view` grants listing, details and renaming for authorized active projects. Create, status, usage and deletion require Super Admin. Project membership remains independent of menu grants.

After local setup in section 1, back up any populated database. Run `npm run database` for schema only, then `npm run seeders`. The schema command widens the original SQL Server name column in place on synchronized databases. Migration mode uses the selected engine's migration. Legacy repeated or surrounding spaces are normalized. Resolve collisions before retrying a failed upgrade.

Projects retain their UUID, unique stable key, active status, creation and update audit fields and soft deletion timestamp. The upgrade adds a deleted_by user reference and indexes on active and deleted status. The explicit seeder uses stable keys for Healtheria and Cleopia Fragrances, skips renamed and deleted rows, and attributes new projects to an active Super Admin. Historical creator IDs can remain null.

Use bearer authentication with these paths under `/api/v1`. Administrative routes also accept the `/settings/projects` prefix. The existing assignment dropdown there remains Super Admin only.

| Method | Path | Operation |
| --- | --- | --- |
| POST | /projects | Create an active project with companyId and name |
| GET | /projects | List active and inactive projects |
| GET | /projects/dropdown | Return active assigned IDs and names, or all active for Super Admin |
| GET | /projects/:id | Read audit data and action flags |
| GET | /projects/:id/usage | Count dependencies without exposing linked records |
| PATCH | /projects/:id | Rename while preserving UUID and links |
| PATCH | /projects/:id/status | Set a strict boolean status. Repeats succeed |
| DELETE | /projects/:id | Soft delete an unused project and record the actor |

POST `{"companyId":"11111111-1111-4111-8111-111111111111","name":"  Studio   North "}` returns HTTP 201. An abbreviated response follows.

```json
{"success":true,"message":"Project created successfully.","data":{"id":"cf3c623d-9106-45e3-a717-7693a959168e","name":"Studio North","isActive":true}}
```

Names preserve case, Unicode letters and punctuation. Validation trims and collapses whitespace, rejects control characters and requires at least two characters. The maximum is 150 UTF-16 units for SQL Server compatibility. Both databases enforce normalized uniqueness within each company, including inactive and deleted names.

Try `GET /api/v1/projects?page=1&limit=10&search=studio&isActive=true&sortBy=createdAt&sortOrder=DESC`. Pagination and sorting default to the values shown. Maximum limit is 100. Sorting also supports name, isActive and updatedAt with ID as a tie breaker. Search ignores case. The response includes pagination.totalRecords and pagination.totalPages.

PATCH the project with `{"name":"Studio UK"}` even when assigned. Send `{"isActive":false}` to its status endpoint to deactivate or true to reactivate. Every retained user_projects row blocks deletion and deactivation, even for Super Admin. A conflict returns HTTP 409 as in this abbreviated example.

```json
{"success":false,"code":"PROJECT_IN_USE","message":"This project cannot be deleted because it is currently in use.","data":{"isInUse":true,"canDelete":false,"dependencies":{"assignedUsers":1,"passwordCategories":0,"passwords":0,"contentCalendar":0,"actionTracker":0}}}
```

Deleted projects return 404. Failed dependency checks abort writes with 500. Inactive and deleted projects cannot receive new assignments.

#### Registering future dependencies

1. Add an indexed project_id foreign key with NO ACTION. Validate projectAccess and scope every query by authorized UUID.
2. Before inserting or moving data, call `await lockActiveProjects(manager, [projectId])` from `src/services/project.service.ts` within the write transaction. Keep the lock through commit. A foreign key alone cannot protect soft deletion.
3. Add a grouped reader to `sources` in `src/services/project-usage.service.ts`. Return projectId and count per requested project, selecting 1 per group when detailed is false. Include inactive, archived, completed and recoverable rows using withDeleted() where relevant. Exclude audit-only entries. Propagate query failures.
4. Add database lifecycle and concurrency tests. User assignments, password categories, retained project passwords, actions and calendar records block deletion and deactivation. The unit tests in tests/project.test.js use doubles for future modules. The HTTP suite in tests/api.test.js and tests/project-api.js uses the isolated SQL Server profile in section 7.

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

### Fix login CORS on an existing deployment

Run these checks in the running backend's working directory. Use `pm2 show
project-management` to find it if you used the PM2 setup above.

```sh
grep '^APP_ENV=' .env
grep -E '^(APP_URL|FRONTEND_URL)=' env/.env.stage
```

For this deployment the root file selects `APP_ENV=stage`. Edit the existing
`env/.env.stage` with `nano env/.env.stage` and preserve all other settings.
Git ignores the real file, so updating the example alone has no effect.

```dotenv
APP_URL=https://projectmanagementapi.anaxistech.com
FRONTEND_URL=https://projectmanagement.anaxistech.com
```

Express reads the frontend origin at startup. Restart the API and check the
public endpoint. Substitute the actual PM2 name if different.

```sh
pm2 restart project-management
origin=https://projectmanagement.anaxistech.com
api=https://projectmanagementapi.anaxistech.com/api/v1
curl -i -H "Origin: $origin" "$api/health"
curl -i -X OPTIONS "$api/auth/login" \
  -H "Origin: $origin" \
  -H "Access-Control-Request-Method: POST" \
  -H "Access-Control-Request-Headers: content-type"
```

Expect health 200 with a connected database and preflight 204 allowing POST
and content-type. Both should return a single
`Access-Control-Allow-Origin: https://projectmanagement.anaxistech.com`.
If the old origin persists, check the process working directory and the
upstream in Nginx. Leave CORS headers to Express.

The frontend build uses `APP_ENV=stage` and
`REACT_APP_API_BASE_URL=https://projectmanagementapi.anaxistech.com/api/v1`
in its stage file. Rebuild and publish the frontend only if its API URL changed.
In browser Network tools, sign in with a test account and confirm the login
POST succeeds and the next authenticated request loads.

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

## 10. Password Category Management and Password Management V6

Previously all projects shared a global category list. Each category now belongs to one project. Both Healtheria and Cleopia Fragrances can have Gmail with independent links and IDs. The API trims names, collapses spaces, preserves display case and accepts 2-150 characters without controls. Inactive and soft-deleted names stay reserved within their project. PostgreSQL indexes project_id and lower(name). SQL Server uses its case-insensitive name collation. The composite foreign key pairs category_id and project_id with the same category and project. Business records use NO ACTION.

### Client changes

The former global `/api/v1/password-categories` endpoints return 404. Use the selected project's UUID in every route below and refresh the dropdown on project changes. The menu moves under Project Management at `/project/password-categories` with PROJECT scope. The seeder updates the existing node by key and preserves dynamic grants. No categories or login links are seeded. Use the [category cURL guide](docs/password-category-curl.md) and [credential and Project Master cURL guide](docs/password-management-curl.md).

Create with `{"name":"Gmail","link":"https://accounts.google.com/"}`. PATCH either field or both. The route supplies ownership. Login links must be absolute HTTPS URLs of at most 2048 characters. Paths and safe query parameters are preserved. Controls, user information and recognized secret or session parameters are rejected. Only use verified public login pages. Syntax checks cannot establish domain ownership or detect arbitrary secrets. The server never contacts the destination. PATCH requests containing link require a token issued within ten minutes of login. Sign in again on REAUTHENTICATION_REQUIRED. Audit entries include project, category, actor, time and old/new hostnames without the path or query.

List and detail responses retain masking and add the current joined category, for example

```json
{"passwordMasked":"********","category":{"id":"22222222-2222-4222-8222-222222222222","name":"Gmail","link":"https://accounts.google.com/","requiresLinkSetup":false}}
```

Display login links for manual navigation only. Never send link in credential bodies. The dropdown returns id, name and link for active, configured categories, sorted by name. Category lists support isInUse and requiresLinkSetup plus search across names and links. A null link means requiresLinkSetup is true. Existing passwords remain available under normal access controls. Creating or reassigning credentials and activating a category require a configured link. Link changes appear on the next read without password updates or caching.

Writes lock access, project and category in order. Any retained credential blocks deletion and deactivation of its category, even for Super Admin. Names and links remain editable. Project usage includes dependencies.passwordCategories alongside other modules. Even unused and recoverable deleted categories block project deletion and deactivation. Renames preserve IDs.

### Safe upgrade from global categories

1. Stop writers and take a full database backup, including nonce reservations, audit logs and migration history. Secure all historical key versions separately and verify restoration. Rehearse on an isolated copy. Never generate replacement keys for existing data. Inventory key versions using the query below.
2. Run `npm install`, `npm run typecheck`, `npm run lint` and `npm run build`. Check the selected profile and database. Keep the existing migration mode. PostgreSQL and SQL Server use migration 1798070400000. Guarded local SQL Server synchronization runs the same upgrade before diffing legacy tables. Never enable synchronization on a migration-managed database.
3. Run `npm run database` once while writes are stopped. This is the migration command. It does not seed. The transaction locks the relevant tables, checks legacy references, validates authenticated decryption before and after mapping and prints aggregate counts before commit. Confirm CLI success. Allow maintenance time for two full credential scans. A missing key, corrupt tag, unknown foreign key or ambiguous mapping stops the upgrade. Resolve the reported conflict on a copy before retrying.
4. Review `password_category_archive` (original snapshot) and `password_category_map` (old_id, project_id, new_id). One project keeps the original ID. Further project IDs get deterministic copies. The migration updates credential category references only. It preserves IDs, project IDs, timestamps, usernames, AES-GCM values, recipients and password history. Global category audit events retain the original ID in legacy_category_id. Project-specific events follow the mapping. Unused categories remain only in the archive. Review them with the query below and recreate only confirmed business needs via the API. Fresh synchronized installations have no legacy archive.
5. Run `npm run seeders` separately, then `npm start`. Verify scoped access, counts and dropdowns. Category managers should filter by `requiresLinkSetup=true` and PATCH verified links. Check all retained rows, including soft-deleted rows, before any later hardening. Only after zero nulls, update entity nullability and apply a reviewed migration using `ALTER TABLE password_categories ALTER COLUMN link SET NOT NULL` on PostgreSQL or `ALTER TABLE password_categories ALTER COLUMN link nvarchar(2048) NOT NULL` on SQL Server. Keep nullable if any historical link is unknown.
6. For rollback before commit, let the transaction abort. After commit, stop writes, preserve a copy of the upgraded database, reconcile any subsequent changes and restore the verified backup with the matching application and key versions. A down migration cannot safely merge divergent categories. Verify decryption and follow the nonce recovery guidance below before reopening writes.

```sql
SELECT a.id, a.name FROM password_category_archive a
WHERE NOT EXISTS (SELECT 1 FROM password_category_map m WHERE m.old_id=a.id);
SELECT COUNT(*) AS missing_links FROM password_categories WHERE link IS NULL;
SELECT COUNT(*) AS mismatches FROM project_passwords p
LEFT JOIN password_categories c ON c.id=p.category_id AND c.project_id=p.project_id
WHERE c.id IS NULL;
```

Run `node --test tests/password-migration.test.js` for an isolated PGlite migration with real SQL and test-only encryption keys. For native PostgreSQL set PMS_V6_PG_PORT and PMS_V6_PG_SECRET for an empty loopback pms_v6_test database owned by test. For SQL Server set PMS_V6_TEST_DIR to a separate local profile directory with an empty loopback database named pms_<hex>_test and disposable administrator settings. Run one engine at a time. Both native modes populate the disposable database. Use a different fresh profile for the HTTP suite in section 7.

### Fresh setup and deployment

1. Install with `npm install` and select the profile as described in sections 1-3. Run `npm run database` and then `npm run seeders`. New projects start with no categories.
2. Generate a separate 32-byte key for each environment in a private terminal with `node -e "process.stdout.write(require('node:crypto').randomBytes(32).toString('base64'))"`. Deliver it via a secret manager or the protected profile file. Process variables override profile encryption settings. Never put keys in source control, shell history, logs, Postman or the database. Keep them separate from JWT, SMTP, admin and database secrets.
3. Set `PASSWORD_ENCRYPTION_ACTIVE_KEY_VERSION=v1` and populate `PASSWORD_ENCRYPTION_KEY_V1` with the generated standard base64 value. Missing or malformed required key material returns 503 during encryption or decryption. Other modules and masked reads remain available. Login hashing stays on bcrypt.
4. Run `npm run dev` locally. For a VPS use `npm run build` then `npm start`. Follow section 8. Keep the server loopback-only. Terminate HTTPS at the trusted proxy and overwrite X-Forwarded-Proto. Stage requires secure requests on these routes. Disable request and response body capture, database parameter logging, tracing payloads and proxy caching. Keep credentials out of URLs.
5. Run `npm run typecheck`, `npm run lint`, `npm run build` and `npm test`. Section 7 enables the real SQL Server suite. Use a fresh disposable database each run with a test-only v1 key and a test account. The suite changes seed data and temporarily adds audit constraints to simulate write failures. Without PMS_TEST_DIR, the database suite skips. Unit tests use real AES-GCM with mock nonce storage.

### Encryption and recovery

AES-256-GCM uses a random 12-byte IV, a 16-byte authentication tag and authenticated project and credential UUIDs. Among API operations only reveal selects encrypted fields. Normal responses use eight asterisks. The password_nonces table reserves each IV by SHA-256 key fingerprint, including after replacement. Writes stop at one million committed encryptions per key. Monitor counts grouped by fingerprint, rotate ahead of the limit and never share keys across databases. Preserve this table with the database.

For rotation, provision a fresh PASSWORD_ENCRYPTION_KEY_V2 on every server while retaining V1. Set the active version to v2 and restart all instances. New and replaced passwords use v2. Inventory versions with `SELECT key_version, COUNT(*) FROM project_passwords GROUP BY key_version`. To re-encrypt an active record, an authorized operator can reveal it and immediately submit the unchanged value through the stored-password endpoint using a trusted client with logging disabled. This updates passwordUpdatedAt and audits both operations. There is no bulk export or background re-encryption. Retain old keys for inactive and deleted rows and every backup that requires them. Back keys up separately with restricted, audited access and test restoration in isolation. After restoring an older database snapshot, provision a fresh active version before accepting writes. Lost keys cannot be recovered from ciphertext.

### Authorization and usage

The existing permission catalog supplies settings.password_categories and project.passwords. Each needs view plus the applicable create, edit, delete, change_status or reveal action. Stored-password replacement requires edit. Only Super Admin gets the project category counts and project-wide audit feed. Project Master administrators see aggregate project dependencies. Password Management users may read the category dropdown. Other credential operations require an active project in the live assignment list or Super Admin access. Access Given To is enforced. See the V7 policy below.

Use a bearer token under `/api/v1`. Replacement and deletion require currentPassword even for Super Admin. Pass the JSON body through the proxy for DELETE. Reveal requires the single-use email challenge described below.

| Method | Path | Operation | Body fields |
| --- | --- | --- | --- |
| POST | `/projects/:projectId/password-categories` | Create Category | `name`, `link` |
| GET | `/projects/:projectId/password-categories` | Get All Categories | — |
| GET | `/projects/:projectId/password-categories/:id` | Get Category Details | — |
| PATCH | `/projects/:projectId/password-categories/:id` | Update Category | `name` and/or `link` |
| DELETE | `/projects/:projectId/password-categories/:id` | Delete Category | — |
| PATCH | `/projects/:projectId/password-categories/:id/status` | Change Category Status | `isActive` |
| GET | `/projects/:projectId/password-categories/dropdown` | Category Dropdown | — |
| GET | `/projects/:projectId/password-categories/:id/usage` | Check Category Usage | — |
| POST | `/projects/:projectId/passwords` | Create Credential | `categoryId`, `username`, `password`, `comments`, `twoFactorStatus`, `accessAs`, `accessGivenTo` |
| GET | `/projects/:projectId/passwords` | Get All Credentials | — |
| GET | `/projects/:projectId/passwords/:id` | Get Credential Details | — |
| PATCH | `/projects/:projectId/passwords/:id` | Update Credential | `categoryId`, `username`, `comments`, `twoFactorStatus`, `accessAs`, `accessGivenTo` |
| DELETE | `/projects/:projectId/passwords/:id` | Delete Credential | `currentPassword` |
| POST | `/projects/:projectId/passwords/:id/reveal/request-otp` | Start verification | `{}` |
| POST | `/projects/:projectId/passwords/:id/reveal/resend-otp` | Resend | `challengeId` |
| POST | `/projects/:projectId/passwords/:id/reveal/verify-otp` | Reveal once | `challengeId`, `otp` |
| PATCH | `/projects/:projectId/passwords/:id/password` | Change Stored Password | `currentPassword`, `newPassword` |
| PATCH | `/projects/:projectId/passwords/:id/status` | Change Credential Status | `isActive` |
| GET | `/projects/:projectId/passwords/:id/history` | Credential History | — |
| GET | `/projects/:projectId/users/dropdown` | Project Users Dropdown | — |
| GET | `/projects/:projectId/password-audit-logs` | Password Audit Logs | — |

Create requires categoryId, username and password. Other metadata is optional. Usernames are trimmed, case-sensitive and unique within each project and category for non-deleted rows. Passwords retain whitespace and Unicode, with 1–1024 code points. Category names use normalized spacing and case-insensitive uniqueness, including inactive and deleted names. Status requires a JSON boolean. Metadata edits preserve omitted fields. Send null to clear accessAs or comments. Keep passwords, OTPs, seeds and recovery codes out of all metadata. Two-factor status is ENABLED, DISABLED or UNKNOWN.

Send up to 100 distinct registered userId objects in accessGivenTo. An empty array revokes all grants. The audit feed retains actor, timestamp and changed fields. Denied operations omit project and credential references.

Lists accept page, limit (1–100), sortOrder, search and isActive. Categories sort by name, isActive, createdAt or updatedAt. Credentials add categoryId, twoFactorStatus and accessAs filters, search usernames and category names, and support sorting by username, category, accessAs, twoFactorStatus, isActive, passwordUpdatedAt, createdAt or updatedAt. Audit queries accept pagination and sortOrder. Project audit also filters by action, performedBy, passwordId and inclusive ISO datetime bounds from and to.

In [Postman](postman/collection.json), sign in on a disposable profile, set projectId and userId for the same project and supply private dummyCredentialPassword and newDummyCredentialPassword values. Create Category and Create Credential capture passwordCategoryId and passwordId. Test reveal before deactivation or deletion. Never save live responses or export filled environments. The reveal script stores no secrets.

## 11. Content Calendar V8

Use Project Management ? Content Calendar to plan posts, track publication and check seven-day reviews. The API does not publish to Instagram, contact linked sites, collect metrics or run scheduled jobs.

### Setup and access

Run `npm install` with Node 22.13 or newer. Select the existing environment in `.env` and configure its database, JWT and application settings as described in sections 1?3. There are no calendar secrets or additional environment variables. Run `npm run database` on the intended database after backup. Local SQL Server uses the guarded loopback synchronizer or migrations according to `LOCAL_DB_SYNCHRONIZE`. PostgreSQL uses migrations. V8 follows the original 1797724800000 Content Calendar migration. Run `npm run seeders` explicitly to reconcile menus and Super Admin mappings. Schema setup never seeds data. No sample posts are inserted. Use `npm run dev` locally or `npm run build` followed by `npm start`.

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

### Publication and frontend contract

The six primary statuses in order are `PLANNED`, `CHECK_BRIEF`, `IN_DESIGN`, `APPROVED`, `SCHEDULED` and `PUBLISHED`. The API and import still accept `IN_PROGRESS`, `READY` and `CANCELLED` for compatibility. Scheduled now keeps its own status. No legacy value implies a formal decision.

V8 removes the published status and reschedule locks. Use the dedicated status and reschedule endpoints with the same grants as other records. Individual and bulk status updates allow returning to any working status. Manual publication uses the supplied ISO instant or the current time. Future actual times are invalid. Editing, rescheduling or repeating Published preserves the actual time. Leaving Published clears it and records the prior instant in history. Publishing again starts a new review cycle. Review is due at local midnight seven calendar days after known publication. An unknown publication has no review date. Only active, undeleted posts with past schedules outside Published and Cancelled are overdue.

Send `driveLocation` or the legacy `link`. The same trimmed HTTP(S) value is stored in the existing link column and returned under both names. Null clears it. Mismatches and credentials fail validation. The server does not fetch assets.

Read `canEdit`, `canReschedule`, `canChangeStatus` and `canDelete` per record. Show Import Excel and Export Excel according to `canImportExcel` and `canExportExcel` from dropdowns. Download Template requires view. Show Re-upload Excel and its history only with `canReuploadExcel` and `canViewReuploadHistory`. Only Super Admin qualifies. Always use the returned dropdown labels. Refresh list, calendar, summary, approvals and dashboard after writes. The dashboard counts Scheduled by status and exposes future working schedules in `upcomingCount`. V7 approval requests remain explicit and version checked. Material edits cause stale decision conflicts. Operational Approved never creates a formal approval.

Filter by `format`, `source`, `status`, `platform`, `isOverdue`, `fromDate`, `toDate` or `search` (focus, headline, business goal, caption and hashtags). Page numbers start at 1. The default limit is 10 and maximum is 100. Sort by publishDate, publishTime, scheduledAt, createdAt, updatedAt, status, format, focus or headline using ASC or DESC. Default order is date, time, UUID. Bulk bodies take `ids` with 1?100 UUIDs and, for status changes, the same publication fields as the individual endpoint. IDs are deduplicated. Missing, deleted or foreign records fail the entire request.

### Excel and Postman

Use [the existing collection](postman/collection.json) under Project Management → Content Calendar V8 or the [cURL examples](docs/content-calendar-curl.md). Set the base URL including /api, bearer tokens and UUIDs. Choose the file locally. The macro-free `content-calendar-v8-template.xlsx` contains a Calendar sheet with headings on row 6 and entries from row 7.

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
| L | Drive location | driveLocation | Optional HTTP or HTTPS target, 2048 characters |

1. Preview XLSX or XLSM with multipart `file`, optional `timezone` and `platform`. Calendar takes priority by normalized name. If absent, exactly one visible compatible sheet must exist. Copy, Carousels, Reels and Results are excluded. The parser finds all eleven unique headers in the first 20 rows in any order. Link and Drive Link are accepted. Hyperlinks use their target in the asset column.
2. Excel dates support both epochs, UK day/month/year, ISO and named dates such as Thur 17th Dec 26. Weekdays must match. Two-digit years mean 2000–2099. Time cells, fractions, 07:45, 12:30:00 and 6:30 PM are supported at minute precision. Published rows without actual times warn and store null. Set `confirmScheduledPublication=true` only if the past scheduled instant is accurate, or supply an optional Published at column with ISO timestamps including an offset.
3. Ordinary import appends. Default `ALL_OR_NOTHING` rejects any invalid row or duplicate. `VALID_ONLY` skips invalid and duplicate rows. Both check the database and workbook. Neither deletes existing data.
4. Export honors listing filters without pagination. It produces only Calendar with literal text and the same eleven columns. The export omits audit fields, actual publication instants, derived flags, platform and timezone. Reimport using the original timezone and separate mixed-zone rows. An export is unsuitable as a full backup.

The calendar accepts only XLSX and XLSM in memory. VBA and embedded binaries are excluded from the ExcelJS input. No macros, formulas, scripts or remote requests run. Business formulas are invalid. Limits include 5 MiB compressed, 24 MiB expanded, 256 entries, 10 sheets, 64 columns, 1020 physical rows per sheet, 40000 cells and 1000 content rows. Archive parsing checks a 15-second deadline between processing steps.

### Super Admin replacement

| Method | Relative path | Purpose |
|---|---|---|
| POST | /excel/reupload/preview | Validate the whole file and inspect impact |
| POST | /excel/reupload | Confirm complete project replacement |
| GET | /excel/reupload/history | Filter by page, limit, fromDate, toDate, performedBy and status |
| GET | /excel/reupload/history/:id | Read batch counts, actor, filename, checksum and timestamp |

Preview checks incoming duplicates only. Display `existingRecords`, `existingPublishedRecords`, `pendingApprovalsAffected`, `incomingRecords`, status and format summaries, row errors, duplicates, warnings, `replacementWarning` and the first 50 preview rows. Invalid or duplicate rows disable confirmation. Empty or malformed uploads fail before replacement. Obtain explicit consent only when `canReupload` is true. Postman captures the token. Its confirmation request requires a one-use environment variable `allowCalendarReplacement` equal to the intended test project UUID.

Resend the identical file and options with `previewToken` and `confirmReplacement=true`. The 15-minute HMAC binds the administrator, company, project, operation, file checksum, options and calendar revision. Never send VALID_ONLY. The service reparses before entering the existing write transaction, rechecks access, locks the project and compares the revision including approval state and calendar event count. HTTP 409 requires a fresh preview. The batch UUID consumes the token on commit.

**This archives every active post in the selected project**, including published and manual records outside the uploaded date range. Pending approvals are withdrawn with a reason, decisions are retained and new posts receive new IDs. No approval emails are sent. The transaction checks archive, insertion and final counts. A failure rolls back content, approvals and success history together. The server attempts to record FAILED separately after rollback. No workbook is retained. Dashboard and approval queries read current data without a calendar cache.

### Migration and verification

Back up PostgreSQL with pg_dump or SQL Server with a full database backup and verify a restore in isolation. Pause writes and confirm the selected environment. Run `npm run database -- --preflight`, then `npm run database` and `npm run seeders`. Both drivers use migration 1798243200000. Guarded local SQL Server synchronization also supports the new entities. Keep migration-managed databases in migration mode. Preflight checks for partial history tables and duplicate active identities. Compare IDs, counts, links and publication timestamps after migration. Existing string statuses and the filtered unique index need no alteration or backfill. The new tables are `content_calendar_import_batches` and `content_calendar_events`. Events link archived and imported IDs to batches and record publication history without copying captions. No extra permission or status seed is needed.

If rollout fails, stop writers, preserve the failed state for diagnosis and restore the verified backup and matching application version. Reconcile later writes before reopening. The down migration refuses to remove populated history. There is no automatic restore API.

Run `npm install`, `npm run typecheck`, `npm run lint`, `npm run build`, `npm test` and start with `npm start`. Use `node scripts/test-v7-postgres.js`, `node scripts/test-v7-sql.js v7`, `node scripts/test-v7-sql.js api` and `node scripts/test-v7-sql.js sync` for disposable native databases. Set CALENDAR_XLSM to an absolute read-only reference workbook path to run the acceptance scenario against that file. Otherwise it uses a synthetic fixture.

## 12. Action Tracker V5

Action Tracker now handles assignment and follow-up in one project workspace. The existing tracker menu and UUIDs remain in use. The permission seeder deactivates `project.tasks` and its permissions while preserving historical mappings and records. It adds no operational actions. Project Master already checks all tracker rows, including recoverable deletions, alongside passwords, calendar records, documents and user mappings. Renaming a project preserves its UUID and all actions.

### Access and workflow

All routes require authentication, an active project and `project.action_tracker.view`. Additional grants below use that same prefix. Project membership, role and grants are checked again inside the write transaction.

| Perspective | Visible rows | Operations |
| --- | --- | --- |
| Super Admin | All actions in the selected project | Create internal work, edit, assign, estimate, review, cancel, reopen, delete, manage settings, Excel and bulk operations |
| Client | Own client submissions | Create with `create`, edit with `edit` and delete with `delete` before first assignment. Use `edit` to submit or withdraw requests after assignment |
| Internal employee | Current assignments | Add notes with `edit`, change working status with `change_status`, view estimates and history |

Super Admin uses the protected system role. The seeded client role is identified by its stable seed key. Developer, Graphic Designer, Project Manager and MEMBER are internal roles. For a new internal role explicitly grant `project.action_tracker.work` plus the needed menu permissions and project membership. Roles without a recognized classification fail closed. Work alone grants no menu or project access. The seeded client remains a client even with extra permissions. Never grant work to external roles.

Manual creation requires only `action`. Optional inputs are priority, dueDate, whyItMatters and driveLink (HTTP or HTTPS). The server sets project, creator, origin, business date, source, NOT_STARTED and a project-unique reference. The project lock serializes allocation, including imports, and deleted references remain reserved. Clients cannot supply assignment or operational fields. Admins may include a complete assignment when creating internal work.

Assign one active internal project member using their UUID, priority (CRITICAL, HIGH, MEDIUM or LOW), a due date on or after the raised date and positive estimatedHours with up to two decimal places. Estimates are visible planned effort. Reassignment preserves the first assignment and removes the previous employee's access. Deactivation preserves historical references. Project revocation blocks subsequent access.

Clients receive RETASK_APPROVAL_REQUIRED for direct edits and ASSIGNED_ACTION_DELETE_RESTRICTED for deletion after first assignment. Submit a reason and changed requirement fields. One pending request stores the original values, proposal and action version. Work and progress notes can continue. Approval applies the changes to the same action and can revise assignment, priority, date and estimate. Changed requirements or assignment cause HTTP 409 RETASK_REVIEW_CONFLICT. Withdraw or reject and resubmit for a refreshed review. Rejection requires reviewRemarks. Withdrawal is requester-only. Cancellation or deletion rejects outstanding proposals. History remains available on retained actions.

Working states include IN_PROGRESS, WAITING_ON_THEM, WAITING_ON_US, ON_HOLD and COMPLETED. Completion records completedAt. Reopening requires a reason and valid assignment. Approving changes to completed work requires explicit reopen=true and uses the review remarks or request reason. CANCELLED is terminal. Notes append newest first and default to INTERNAL. Only explicitly CLIENT_VISIBLE notes participate in client lists, details, search, counts and history.

### API and client migration

Use Bearer authentication at `/api/v1/projects/:projectId/action-tracker` or `/api/projects/:projectId/action-tracker`. All IDs are UUIDs. Replace old Person, ownerId and Project / BU inputs. Read createdBy and assignedTo as display objects. assignedTo, estimatedHours, priority, dueDate and flag may be null. Use server permissions for controls. The settings endpoints remain admin-only. The old multi-format tracker upload and bulk owner payload are superseded by XLSX and per-item assignments.

| Area | Relative routes |
| --- | --- |
| Actions | POST /, GET /, GET /:id, PATCH /:id, DELETE /:id |
| Work | PATCH /:id/assign, /:id/status, /:id/estimation, /:id/due-date, /:id/reopen |
| Requests | POST and GET /:id/retask-requests, GET /retask-requests, GET /retask-requests/:requestId |
| Decisions | PATCH /retask-requests/:requestId/approve, /reject or /withdraw under the same request |
| Progress | POST and GET /:id/updates, GET /:id/history |
| Dashboard | GET /summary, /dropdowns, /assignees |
| Excel | GET /excel/template, POST /excel/preview, POST /excel/import, GET /excel/export |
| Bulk | PATCH /bulk/assign, PATCH /bulk/status, DELETE /bulk/delete. Up to 100 distinct actions in one transaction |
| Existing configuration | GET and PUT /settings |

See [all cURL examples](docs/action-tracker-curl.md). Import [Postman](postman/collection.json) and the local or stage environment. Use Project Management / Action Tracker V5. Login populates accessToken. Copy each role's login token into clientToken, employeeToken or superAdminToken. Set projectId, employeeId, secondEmployeeId and the export date range. Create and submit requests capture actionId and retaskRequestId. Select a local file for multipart requests. Use Send and Download for Excel.

The list defaults to newest first and 10 results per page (maximum 100). Filter by search, priority, status, flag, assignedTo, createdBy, assignedToMe, createdByMe, isAssigned, hasPendingRetask, dueFrom/To, raisedFrom/To and source. Use sortBy and sortOrder. Summary aggregates the same visible filtered rows in SQL. It counts assignments and states and sums decimal hours across all, completed and open work. Open excludes cancelled and completed. Employees cannot query pending approvals. Flags use BUSINESS_TIMEZONE or the calendar default. Completed takes precedence. Cancelled or undated open items have no flag. Past, today, next three calendar days and later map to OVERDUE, DUE_TODAY, DUE_SOON and ON_TRACK.

### Excel

Download the 14-column template and fill rows from 7. Use a unique employee name, email or UUID. The workspace controls Project. Created By and Flag are server-managed. Blank references use duplicate detection on normalized action, assignee, raised and due dates. Supply ISO dates, DD/MM/YYYY, Excel dates or dates like 20 Nov 2026. Blank Date Raised uses today. Notes become an initial internal update. Old Owner maps to Assigned To. Legacy Person is retained as context. For assigned legacy rows add an Estimated Hours column before import. Conflicting projects, missing estimates, ambiguous users, duplicate references and formulas in business fields produce row errors.

Preview writes nothing. Import revalidates the file under lock. ALL_OR_NOTHING is the default. VALID_ONLY explicitly skips invalid and duplicate rows. XLSX only, up to 5 MiB and 1,000 rows. Macros and oversized expanded archives are rejected. Filter exports to 1,000 rows or fewer. ExcelJS writes user text as literal cells.

### Upgrade and verification

Use Node 22.13+ and the environment setup above. Back up the database, pause writers and rehearse on an isolated copy. Keep the selected profile and migration history consistent. Run `npm install`, `npm run typecheck`, `npm run lint` and `npm run build`. Run `npm run database` once per target, then separately `npm run seeders`. Start with `npm start` or use `npm run dev` locally. No new environment secrets are required. Stage uses PostgreSQL migrations. Local SQL Server supports migrations or guarded loopback synchronization for databases already using LOCAL_DB_SYNCHRONIZE=true. Never enable synchronization on a migration-managed database.

Migration 1797984000000 preserves project, reference, creator, dates, person, business unit and the existing indexed owner_id as assignee. It marks historical assignment evidence without inventing timestamps or hours. Verify client origin inferred from the creator's current seeded role against historical records before reopening access. Review requiresEstimation items and correct ineligible legacy owners. Existing action_tracker_updates become internal. New action_retask_requests and action_activity rows reference action_tracker_items. Requests have a filtered unique pending index. The version tracks reviewed edits independently of progress. To roll back, retain a copy of V5 changes and restore the verified pre-upgrade backup with the matching application version. There is no destructive down migration.

Run `npm test` for unit, workbook, documentation and isolated PGlite migration and Express tests. The SQL Server lifecycle additionally needs a fresh migrated and seeded loopback test profile in PMS_TEST_DIR and a current build. Never point these tests at operational data.

### V5 change inventory

The existing tracker already had reference allocation, project locks, permissions, settings, progress rows, date helpers, a workbook reader and Project Master dependency checks. The upgrade extends those paths. The existing credential audit is specific to passwords, so tracker activity uses a separate narrow event table.

| Files | Change |
| --- | --- |
| New `src/database/tracker-upgrade.ts`, `src/database/migrations/1797984000000-TrackerV5.ts` and `src/database/migrations/mssql/1797984000000-TrackerV5.ts` | Shared, forward-only migration and two database registrations |
| New `tests/action-tracker-db.test.js` and `docs/action-tracker-curl.md` | Isolated populated migration test and complete command examples |
| `src/database/database.ts`, `src/database/seeders/permission.seeder.ts`, `src/constants/permissions.ts` | Safe local upgrade and menu changes |
| `src/entities/action-tracker.entity.ts`, `src/constants/action-tracker.ts`, `src/utils/action-tracker-flag.ts` | Item, update, request and event entities, states and calendar flags |
| `src/routes/action-tracker.routes.ts`, `src/controllers/action-tracker.controller.ts`, `src/validators/action-tracker.validator.ts` | Routes, strict payloads and response handling |
| `src/services/project-access.service.ts`, `src/repositories/action-tracker.repository.ts`, `src/services/action-tracker.service.ts` | Current transactional access, visibility, workflow and statistics |
| `src/services/action-tracker-excel.service.ts`, `src/utils/action-tracker-excel.ts`, `src/utils/content-calendar-archive.ts` | V5 import and export, legacy mapping and rejection of corrupt non-ZIP input before XLSX fallback |
| `postman/collection.json`, `postman/local.environment.json`, `postman/stage.environment.json`, `README.md` | Request examples, variables and operating instructions |
| `tests/access.test.js`, `tests/api.test.js`, `tests/core.test.js`, `tests/action-tracker-api.js`, `tests/action-tracker.test.js`, `tests/action-tracker-excel.test.js` | Roles, SQL Server lifecycle, API coverage, validation and workbook tests |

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

## V7 upgrade

Use [the endpoint index](docs/v7-api.md) for all 66 contracts, [Postman](postman/collection.json) and the linked Bash examples. UUIDs are strings. The existing settings user routes are preferred. The legacy /users aliases remain available to Super Admin. No UI changes are included.

### Safe rollout

1. Stop writes. Back up the database, encryption keys, environment, local storage or bucket references and matching application release. Test restoring the backup in isolation. Keep the V6 key versions available. Review the V6 prerequisites in section 10 if upgrading an older release.
2. Copy the new settings from the example into the selected profile, preserving existing secrets. Set INITIAL_COMPANY_NAME to the verified owner of Healtheria and CleOpia or Cleopia Fragrances. Use PROJECT_COMPANY_MAP for other projects or overrides. Both map variables take JSON objects keyed by lowercase UUID with company display names as values. Include soft-deleted projects. Specify CLIENT_COMPANY_MAP for clients with no assignments. Resolve conflicting links explicitly before migrating. Existing clients keep their explicit project restrictions, including an empty set. Review access before expanding it.
3. Use the existing engine and schema mode. For migration databases, use the PostgreSQL tree or the corresponding SQL Server tree. For synchronized local SQL Server, keep the existing loopback profile. The read-only preflight targets an empty database or a V6 baseline. Earlier versions must first satisfy the V6 schema. Review counts, planned mappings and all ambiguous IDs. The schema command repeats the check as part of the V7 transaction.
4. Run from the backend root after reviewing the profile and backup.

~~~sh
npm install
npm run typecheck
npm run lint
npm test
npm run build
npm run database -- --preflight
npm run database
npm run seeders
npm start
~~~

5. Compare before and after totals, client assignments and migrated grant counts. Check workspace membership, categories, decryption of a disposable credential, files and access denials before restarting normal traffic. Follow section 8 for VPS hosting and HTTPS. Deploy dist/templates together with dist, scripts and the package files. Server startup never changes the schema. If a transaction fails, fix the preflight issue and rerun. For rollback after commit, stop writes and restore the verified database, files, keys and matching release together. Reconcile any post-upgrade activity first. The down migration refuses to discard V7 history. Do not expose the old reveal endpoint.

### Access and integration

| Actor or capability | Effective scope |
|---|---|
| Super Admin | All active workspaces, Company Master, project lifecycle, client assignment and mail administration. Credential metadata administration still requires an explicit grant and OTP to reveal. |
| Trusted client role | One active company. On creation omit projectIds for all active projects. An explicit list limits access, including [] for none. V5 actions remain limited to the client's own submissions. |
| Internal role | Active assigned projects across companies. Employee reports default to self. Grant project.dashboard.employee only to trusted internal team reporters. |
| project.dashboard.view | Enables configuration and overview. Operational widgets additionally require their module view permission. DASHBOARD_DISABLED_WIDGETS accepts comma-separated widget keys. |
| project.passwords.manage_access | Together with view, permits grant management and metadata access. Ordinary users need their own grant. Neither creator nor administrator receives an implicit grant. |
| project.action_tracker.work | With view, allows manual entries for current assignments. Super Admin can correct entries without changing worker attribution. Clients see summaries only. |
| project.approvals.view, submit, review | Module visibility is required. Grant submit or review separately. Super Admin reviews by default. Delegated reviewers cannot decide their own submissions. V5 re-task review remains Super Admin only. |

Company names are normalized and reserved after soft deletion. A company may be renamed while in use. Active dependencies block deactivation. Retained projects and client references block deletion. Projects have a required companyId and a normalized name unique within that company. PATCH cannot transfer ownership. Project creation and client creation now require companyId. Moving a client clears old links, invalidates sessions and challenges, revokes grants and records the previous ownership. The new company initially allows all its active projects. Apply any new project restrictions before allowing the user to sign in again.

Read GET /workspaces, then /workspaces/context with companyId and projectId. Use the returned permissions, moduleKeys and dashboard capabilities. Clients may select a sole workspace locally. Selection is stateless. Existing dropdowns include company data. Authentication resolves live scope on every request. No permission or dashboard cache requires manual invalidation.

### Credential access and email

Forwarded To has been retired. The original password_recipients table remains a historical archive with no API for reading old recipient rows. Restrict direct database access. Only eligible registered ACCESS_GIVEN_TO user links migrate. Review excluded recipients and explicitly grant any approved exceptions. Use PUT /projects/:projectId/passwords/:id/access with a complete userIds list. Empty lists revoke all. Active grants are unique. The old POST .../reveal route is removed.

1. Generate a separate random PASSWORD_OTP_SECRET of at least 32 characters. Never reuse JWT, database, SMTP or encryption secrets. Configure SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASSWORD and MAIL_FROM_ADDRESS or EMAIL_FROM in the selected profile. SMTP_SECURE defaults to implicit TLS on 465 and STARTTLS elsewhere. MAIL_FROM_NAME, APP_NAME and APP_WEB_URL provide branding and a trusted application link.
2. POST .../reveal/request-otp with {} using an authorized login and project.passwords.reveal. The server emails the registered address only. Keep the same bearer token. POST .../reveal/resend-otp with challengeId after the cooldown and replace the old ID. POST .../reveal/verify-otp with challengeId and a string otp, retaining leading zeros. Only that response contains data.password. Never persist it or append it to a URL. Every additional reveal requires a new code.
3. Defaults are six digits, 300 seconds, a 60-second cooldown and five attempts across resends. PASSWORD_OTP_WINDOW_LIMIT defaults to ten issuances per user and per credential over five minutes. The session limiter also counts failed issuance requests. PASSWORD_OTP_IP_LIMIT defaults to 50 requests including verification per five minutes. User and credential limits are database backed. Session and IP counters are per process. Use a trusted ingress limit with multiple workers. Missing secrets, missing delivery or failed authentication prevent disclosure.
4. HTML templates in src/templates/email share the existing layout and escaped partials. Text alternatives are built in notification.service. Disabled by default, optional messages require EMAIL_NOTIFICATIONS_ENABLED and the appropriate EMAIL_ACTION_ASSIGNMENT_ENABLED, EMAIL_APPROVAL_NOTIFICATIONS_ENABLED, EMAIL_RETASK_NOTIFICATIONS_ENABLED or EMAIL_ACTION_COMPLETION_ENABLED flag. Delivery follows commit. Review masked logs and retry eligible failed business messages up to three total attempts. OTP delivery is independent and cannot be replayed. Test mail requires local mode and EMAIL_TEST_RECIPIENT matching the authenticated administrator. Previews use synthetic data.

### Hours, approvals and reporting

Log positive decimal hours with up to two fractional digits on a nonfuture workDate. The shared transaction lock protects the 24-hour employee limit across projects. PATCH and DELETE correct or soft-delete eligible entries. No estimates are converted to work logs. Current owners receive estimates and original workers retain logged hours after reassignment.

Explicit approval requests use ACTION_TRACKER, DOCUMENT_LIBRARY (file UUID), CONTENT_CALENDAR or ACTION_RETASK. Re-task submissions include the existing requestReason and proposedChanges. The queue reads the existing V5 rows, preserving their IDs, status and mutation rules. Set the corresponding APPROVAL_<MODULE>_ENABLED flag to false to close new central submissions. No additional publication, completion or visibility gates are imposed. One pending request is allowed per resource and request type. A decision records the actor and time. Rejection requires remarks. Stale resources return 409. Requesters can withdraw and submit a refreshed request. Approval status is independent of operational status.

Use /dashboard/configuration for supported filters. Date bounds are inclusive, paired and at most 366 days. Employee, priority and status filters apply to action metrics. Module and approvalStatus apply to the approval queue. Team reports expose display names and totals only. The following definitions distinguish scoped event counts from current state.

| Metric | Definition |
|---|---|
| Companies and projects | Current nondeleted totals for Super Admin and active selections for operations. Employee and client totals count distinct accounts. |
| Actions | Filter by dateRaised. Exclude deleted and cancelled actions. Completed divided by eligible actions times 100 gives progress, or null if empty. Open means incomplete. Overdue requires a due date earlier than the business day. Deadlines use due date. |
| Hours | Sum valid entries by workDate. Sum known estimates once per action and count missing estimates separately. Remaining for open estimated actions is max(estimate minus lifetime actual, 0). Completed work has no remainder. Overrun is max(lifetime actual minus estimate, 0) for each estimated action. |
| Trends and activity | DAY, Monday-based WEEK or MONTH group raised, completed and logged events separately. Default trends cover 30 days. Recent activity uses event creation time. |
| Content | Schedule cohort by publishDate with current publication state. Upcoming and overdue use scheduledAt. Review is due seven local calendar days after publishedAt. |
| Documents | File and folder creation dates, active storage bytes and type breakdown. Downloads and recent activity use activity time. |
| Credentials | Explicit personal grants only. Update cohort uses updatedAt. Recent means seven days. OTP and access events use creation time. No usernames or secret values. |
| Approvals | Submission cohort by requestedAt with current decision distribution. History supplies review time and previous state. |

### Verification commands

Run npm test for unit tests and temporary PGlite integrations. Run node scripts/test-v7-postgres.js with PostgreSQL tools in PG_BIN for disposable native clusters. The Windows default is PostgreSQL 18. For local SQL Server use node scripts/test-v7-sql.js with v7, password-migration, sync or api as its argument after building. The runner needs a loopback SQL login able to create and drop its own random test database. It writes a temporary test profile and cleans up after execution. The test suites use generated keys and mock SMTP. Never point optional integration environment variables at operational databases.

## V9 · Project task categories

Each active company contains projects. In Project Management, **Task Category** appears between Content Calendar and Action Tracker. These categories classify actions only. Password categories remain independent. The retired Tasks module stays disabled.

### Default Task Category Seeders & Project Initialization

`npm run seeders` (`src/database/seeders/task-category.seeder.ts`) and Project Master project creation (`POST /projects`) automatically initialize eight approved default Task Categories independently per eligible project:

1. Website Content Writing
2. Graphic Designing
3. Website Development
4. Social Media Marketing
5. Video Editing
6. SEO
7. Meta Advertising
8. Website Maintenance

- **One-time project initialization tracking:** Migration `1798416000000-TaskCategoryDefaultSeeder` adds `projects.task_categories_seeded_at`. Once a project is initialized, subsequent `npm run seeders` runs skip it.
- **Preservation of admin changes:** Renamed default categories remain renamed, deactivated defaults remain inactive, intentionally deleted defaults are not recreated, and existing custom or normalized-matching categories are preserved.

### Access and behavior

The catalog seeder grants Super Admin the five `project.task_category` actions. Grant other roles `.view` and the individual write permissions they need. Existing custom grants remain intact. An authenticated tracker viewer can select active options without a category management grant. Every route resolves company and project access from the session and project UUID. Only Super Admin sees category actor IDs and dependency counts.

Use `/api/v1/projects/:projectId/task-categories` or its `/api/projects/:projectId/task-categories` alias. Management writes also require view.

| Method | Suffix | Permission | Request or result |
|---|---|---|---|
| POST | / | create | Send only name. Returns 201 with active category |
| GET | / | view | page, limit, search, isActive, sortBy and sortOrder |
| GET | /dropdown | view or project.action_tracker.view | Active id and name pairs, optional search |
| GET | /:categoryId | view | Current details and usage flags |
| PATCH | /:categoryId | edit | Send only name |
| PATCH | /:categoryId/status | change_status | Send boolean isActive |
| GET | /:categoryId/usage | view | isInUse and permission-aware canDelete |
| DELETE | /:categoryId | delete | Soft-delete unused category, returns 200 with id |

Names are Unicode NFC, trimmed and space-normalized. They must contain 1–100 characters and no control characters. A filtered unique index enforces one live normalized lowercase name per project, including inactive categories. Sort by name, createdAt, updatedAt or isActive using ASC or DESC. Renaming updates the displayed relationship on all linked actions. Deactivation preserves history and prevents new selections. Reactivation restores selection. Deletion checks retained actions including soft-deleted ones and pending re-task proposals under the existing project write transaction. A dependency returns 409 TASK_CATEGORY_IN_USE. Project usage includes historical task categories.

### Tracker integration

Under the same project prefix use `action-tracker`. POST creation, PATCH /:id, PATCH /:id/assign and each entry in PATCH /bulk/assign accept optional `taskCategoryId`. An omitted field preserves the current association, a UUID selects an active category from this project, and explicit null clears it. On creation omission means uncategorized. Resending the same inactive ID is safe. Assignment and reassignment still require assignedTo, estimatedHours, priority and dueDate. Bulk status, work logs and notes need no category.

GET list and detail return `taskCategoryId` and `taskCategory` (id, name, isActive), both null for unclassified actions. Filter list, /summary, /excel/export, /work-summary, /employee-work-summary and action data in GET /api/v1/dashboard/:widget with taskCategoryId or uncategorized=true. Combining both returns 400. The tracker summary adds categorySummary with ID, categoryName and totalActions, completedActions, pendingActions and overdueActions. Pending uses the existing open condition, excluding completed and cancelled actions. Counts respect tracker visibility.

Clients edit their own submissions before assignment. After assignment use POST /:id/retask-requests with requestReason and proposedChanges.taskCategoryId (UUID or null). GET /retask-requests/:requestId includes currentTaskCategory and, when requested, proposedTaskCategory. Existing PATCH approve, reject and withdraw routes apply the same version checks. The approvals API also supports ACTION_RETASK. Approval rechecks availability before committing. An invalid new association returns 409 and leaves the request pending. Rejection and withdrawal leave the action unchanged. Existing history and mail flows remain in use.

GET /excel/template adds optional **Task Category** after Action, with an active-name dropdown when available. POST /excel/preview and /excel/import accept V9, V5 and legacy workbooks. Blank or missing categories are allowed. Import repeats the project name lookup under the write lock and reports unknown or inactive names by row. No category is created on import. Preview is stateless, so repeat it after master data changes, especially if a name was reused. GET /excel/export writes display names as text and leaves unclassified cells blank.

### Upgrade from V8

1. Stop writes and test restoring a database backup. Retain the current database profile and secrets. Older installations must follow V6–V8 prerequisites, including V7 company mappings. Use the repository's existing migration mode on PostgreSQL and SQL Server. Keep guarded local sync restricted to databases already using that mode.
2. In the backend directory use Node 22.13+ and run the following on the intended deployment host after testing in isolation.

```sh
npm ci
npm run typecheck
npm run lint
npm test
npm run build
npm run database -- --preflight
npm run database
npm run seeders
npm start
```

3. Check menu order, custom permissions, a legacy action with null category, dropdown isolation and one assigned action before enabling traffic. For local development use `npm run dev` after schema setup. Startup never runs migrations.
4. Migration 1798329600000 creates task_categories and task_category_events, and adds nullable action_tracker_items.task_category_id with a restrictive composite foreign key against category ID and project ID. Existing action and re-task rows need no backfill. V5 JSON preserves omitted versus null proposals. The down migration drops the relationship, category records and category audit events. It does not rewind seed data or JSON history. Resolve pending V9 requests before downgrading. For a complete rollback restore the verified backup with the matching release.

Run `node scripts/test-v7-postgres.js --tracker` with PG_BIN pointing to PostgreSQL binaries, or `node scripts/test-v7-sql.js api` after building with a loopback SQL Server login permitted to create disposable databases. The regular suite uses PGlite and skips the standalone SQL Server fixture.

See [Task Category cURL](docs/task-category-curl.md), [Action Tracker cURL](docs/action-tracker-curl.md), [Postman collection](postman/collection.json) and [V9 verification report](docs/task-category-v9-report.md).
