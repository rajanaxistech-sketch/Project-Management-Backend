# Project Management API

This Express 5 service handles authentication, user administration, role
lookups and health checks. Projects, tasks and invitations are future modules.
The invitation email template is ready for use.

## 1. Local setup

Use Node.js 24, npm and PostgreSQL 14 or later. Run npm commands from the
backend root. Ensure PostgreSQL is running. On Windows, add your installed
PostgreSQL bin directory to PATH for this PowerShell session if needed.

```powershell
$env:Path += ";C:\Program Files\PostgreSQL\18\bin"
psql -U postgres -d postgres
```

On Ubuntu, use `sudo -u postgres psql`. For a new local installation,
create a dedicated role and database in psql. The password prompt keeps
credentials out of SQL history.

```sql
CREATE ROLE pms_local LOGIN;
\password pms_local
CREATE DATABASE project_management_local OWNER pms_local;
\q
```

Install dependencies. This workspace already has the configuration files.
After a fresh clone, create only the missing files using these commands.

```sh
npm install
node -e "const f=require('fs');for(const p of ['.env','env/.env.local'])if(!f.existsSync(p))f.copyFileSync(p+'.example',p)"
node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"
```

1. Set `APP_ENV=local` in the root `.env`.
2. Edit `env/.env.local`. Set `DB_USERNAME=pms_local` and the database
   password you just chose. Use the generated random value for JWT_SECRET.
3. Choose ADMIN_EMAIL and ADMIN_PASSWORD for the first login. Passwords
   require at least 12 characters and at most 72 UTF-8 bytes. Quote values
   containing # in dotenv files. Use separate credentials for each purpose.
4. Configure SMTP for email or leave all local mail credentials blank.
5. Run the following commands in order. After the initial seed, remove
   ADMIN_PASSWORD from the file and store it in a password manager.

```sh
npm run database
npm run seeders
npm run dev
```

Open http://127.0.0.1:5000/api/v1/health and expect HTTP 200 and a
connected database. Login uses the seeded email and password.

## 2. Configuration

The root file contains just one selector. Switch it and restart the API.
The database and seeder commands read it on every run.

```text
APP_ENV=local    -> env/.env.local
APP_ENV=stage    -> env/.env.stage
```

The loader reads the selected file directly. Unknown or missing selectors
and missing files stop execution. A staging error never selects local
credentials. Copy the relevant example when provisioning a new environment.
Only example files with empty secrets belong in Git.

- PORT sets the loopback listener. APP_URL is the public API origin.
  FRONTEND_URL controls CORS and the login and reset link origins.
- DB_HOST, DB_PORT, DB_USERNAME, DB_PASSWORD and DB_NAME identify the
  PostgreSQL target. DB_SSL=true verifies the certificate and hostname.
  Set NODE_EXTRA_CA_CERTS to a trusted CA file if your provider requires it.
- JWT_SECRET needs at least 32 characters. JWT_EXPIRES_IN accepts an integer
  with s, m, h or d. The default is 1d. Rotating the secret ends sessions.
- SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASSWORD and EMAIL_FROM configure
  Nodemailer. Use implicit TLS on 465 or STARTTLS on 587. Stage requires
  mail settings to start. With local mail disabled, welcome mail is skipped
  and forgot-password returns 503.
- ADMIN_NAME, ADMIN_EMAIL and ADMIN_PASSWORD are used to create the first
  active administrator. Database migration needs only database settings.

## 3. Commands

```text
npm install                        Install dependencies
npm ci                             Reproduce the lockfile
npm run dev                        Watch TypeScript and templates with Nodemon
npm run typecheck                  Check strict TypeScript without emitting
npm run lint                       Check source, scripts and tests
npm run format                     Format source, scripts and tests
npm test                           Run Node tests (integration is opt-in)
npm run build                      Clean dist, compile and copy templates
npm start                          Run dist/server.js
npm run database                   Apply pending migrations
npm run seeders                    Insert missing defaults
npm run migration:generate -- Name Generate a local migration for review
```

## 4. Database changes

TypeORM uses UUID primary keys, time-zone-aware creation and update
timestamps, unique emails and foreign keys. Each user has one role and
may have multiple reset requests. Settings use unique keys.

Startup and builds never synchronize, migrate or seed. The database command
runs pending migration files in a transaction and reports applied names.
It never generates SQL from entity differences. Both CLI tasks disconnect
when done. Source checkouts use ts-node. Compiled releases use dist.

1. Apply existing migrations to an isolated local database.
2. Change the entity and register it in src/database/data-source.ts.
3. Run `npm run migration:generate -- AddProjectTable` locally. Generation
   is blocked on stage. TypeORM reports no changes if the schema matches.
4. Inspect up and down. Replace unintended drops with explicit renames,
   backfills or staged changes. Review indexes and foreign keys. A migration
   is executable code. Only ship reviewed files.
5. Run `npm run database` twice locally. Check records and verify the second
   run applies zero migrations. Commit the entity and migration together.
6. Confirm the stage target and take a backup. Apply the same files on
   stage. Restore the backup or prepare a corrective migration if necessary.
   The initial down migration removes tables and is destructive.

Run `npm run seeders` separately after migrations when defaults are needed.
A transaction creates ADMIN, MANAGER and MEMBER, an administrator if none
is active, APP_NAME and DEFAULT_PAGE_SIZE (10). Existing settings and
passwords are preserved. A conflicting administrator email stops the seed.
Seeders never create tables.

## 5. API and Postman

Import postman/collection.json and either environment JSON file. Select the
environment, confirm baseUrl (including /api/v1), and set email and password
privately. Replace the staging placeholder URL. Run Health, Login and My
profile. Login saves token. Protected requests inherit Bearer authentication.

Run List roles to capture the MEMBER roleId. Set memberEmail and
memberPassword, then Create user to capture userId. Test updates on a
disposable member. Password changes, resets and logout revoke all sessions.
Use newPassword and the emailed resetToken for recovery. Run these requests
individually. Never export populated credentials or access tokens.

```text
Method  Path                     Access
GET     /health                  Public
POST    /auth/login              Public
POST    /auth/forgot-password    Public
POST    /auth/reset-password     Public
GET     /auth/me                 Signed in
PATCH   /auth/change-password    Signed in
POST    /auth/logout             Signed in
GET     /roles                   ADMIN
GET     /users                   ADMIN
POST    /users                   ADMIN
GET     /users/:id               ADMIN
PATCH   /users/:id               ADMIN
PATCH   /users/:id/status        ADMIN
```

Admins create accounts. Deactivate with `{"isActive":false}`. The last
active admin cannot be demoted or disabled. Role, email and status changes
invalidate sessions. Every protected request checks current account state.

Example list request and response structure

```http
GET /api/v1/users?page=1&limit=10&role=MEMBER&isActive=true
Authorization: Bearer {{token}}
```

```json
{
  "success": true,
  "message": "Users",
  "data": [],
  "pagination": {"page": 1, "limit": 10, "total": 0, "totalPages": 0}
}
```

Use search for name or email. Limit is 1–100. Sort by name, email,
createdAt or updatedAt with sortBy and sortOrder (ASC or DESC).
Errors include success=false and message. Validation adds an errors array
with field and message. Authentication routes share a per-process limit
of 20 attempts per IP per 15 minutes.

## 6. Architecture and extensions

```text
src/
  app.ts, server.ts      Express composition and connection lifecycle
  config/                dotenv, Zod and SMTP settings
  routes/                Endpoints under /api/v1
  middlewares/           Authentication, roles, limits and errors
  validators/            Strict body, path and query schemas
  controllers/           Validated input and response formatting
  services/              Business rules and mail
  repositories/          TypeORM queries and transactions
  entities/              PostgreSQL mappings
  database/              Data source, migrations and seeders
  interfaces/, enums/    Shared types and role names
  constants/, utils/     Messages, pagination, JWT and bcrypt
  templates/email/       Handlebars layout, partials and messages
env/                     Profile files and examples
postman/                 Requests and environments
scripts/                 Build and CLI entry points
tests/                   Node test suites
dist/                    Generated JavaScript and email assets
```

A request flows through a route, middleware, controller, service and
repository to TypeORM and PostgreSQL. For a future project list endpoint,
use the users module as a working example.

1. Extend Base in entities/project.entity.ts and register Project with the
   data source. Generate and review a migration as described above.
2. In repositories/project.repository.ts use
   `source.getRepository(Project)` and bind query parameters.
3. Define a strict Zod query schema. Apply membership rules in the service.
4. Read res.locals.query in the controller and call the shared ok helper.
   Throw ApiError for an expected failure.
5. Register GET /projects with auth and validate(schema, 'query'). Mount
   the router in routes/index.ts. Add Postman examples and access tests.

### Email example

```ts
await sendEmail({
  to: user.email,
  subject: 'Project invitation',
  template: 'project-invitation',
  context: { inviter, projectName, invitationUrl },
  attachments: [{ filename: 'overview.txt', content: Buffer.from(summary) }]
})
```

Use trusted application URLs and buffer attachments. The layout wraps
escaped template fields with shared header and footer partials. Include
new names in interfaces/email.interface.ts. The frontend handles /login
and /reset-password?token=... and submits token and newPassword to the API.
Reset links expire after 30 minutes. Only token hashes are stored.
Mail runs in process. Delivery errors are logged and there is no retry queue.

## 7. Tests and build

Run `npm run typecheck`, `npm run lint`, `npm run build` and `npm test`.
The build replaces dist and copies the full template tree. Start from the
backend root so the selector and profiles resolve correctly.

For the optional PostgreSQL integration test use a disposable checkout.
Set APP_ENV=local and point its local profile to a fresh database on
127.0.0.1 with a name ending in _test. Set test-only credentials including
the administrator password. Use exactly one active administrator. Run
database, seeders and build first. The test creates a temporary member,
revokes admin sessions and captures mail in memory.

```powershell
$env:PMS_TEST_DIR = (Get-Location).Path
npm test
Remove-Item Env:PMS_TEST_DIR
```

On Linux use `PMS_TEST_DIR="$PWD" npm test`. Without the variable the
integration test is skipped. Never use a shared database for this test.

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
