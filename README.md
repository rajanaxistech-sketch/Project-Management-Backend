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
{"success":false,"code":"PROJECT_IN_USE","message":"This project cannot be deleted because it is currently in use.","data":{"isInUse":true,"canDelete":false,"dependencies":{"assignedUsers":1,"passwords":0}}}
```

Deleted projects return 404. Failed dependency checks abort writes with 500. Inactive and deleted projects cannot receive new assignments.

#### Registering future dependencies

1. Add an indexed project_id foreign key with NO ACTION. Validate projectAccess and scope every query by authorized UUID.
2. Before inserting or moving data, call `await lockActiveProjects(manager, [projectId])` from `src/services/project.service.ts` within the write transaction. Keep the lock through commit. A foreign key alone cannot protect soft deletion.
3. Add a grouped reader to `sources` in `src/services/project-usage.service.ts`. Return projectId and count per requested project, selecting 1 per group when detailed is false. Include inactive, archived, completed and recoverable rows using withDeleted() where relevant. Exclude audit-only entries. Propagate query failures.
4. Add database lifecycle and concurrency tests. User assignments and retained project passwords both block deletion and deactivation. The unit tests in tests/project.test.js use doubles for future modules. The HTTP suite in tests/api.test.js and tests/project-api.js uses the isolated SQL Server profile in section 7.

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
