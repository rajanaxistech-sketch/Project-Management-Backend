# Menu and route implementation plan

## Navigation

Run the database command and then the seeders before serving the new client.
The catalog in src/constants/permissions.ts defines the order, labels, icons,
paths, data scope and supported actions. Seeding updates menu metadata by
stable key and adds missing Super Admin grants. Existing business roles keep
their grants. Refresh the session profile after changing permissions.

Login, profile and menu responses include only active modules with a view
grant. The permission editor gets the full active catalog with grantable
flags. Each child has a routePath, icon, label, key, dataScope and actions.
The client maps known keys to pages and uses a placeholder for other modules.

| Browser path | Scope | Page |
| --- | --- | --- |
| /project/passwords | PROJECT | Password Management |
| /project/content-calendar | PROJECT | Content Calendar |
| /project/action-tracker | PROJECT | Action Tracker |
| /project/tasks | PROJECT | Task Management |
| /project/documents | PROJECT | Document Library |
| /settings/roles | GLOBAL | Role Management |
| /settings/users | GLOBAL | User Management |
| /settings/projects | GLOBAL | Project Master |
| /settings/password-categories | GLOBAL | Password Category Master |

Only Role Management, User Management and Project Master have business functionality. For future project APIs,
validate the project ID, enforce the action permission and projectAccess,
and include the project ID in every record query and write.

## Relationships

```mermaid
erDiagram
  roles ||--o{ users : assigns
  roles ||--o{ role_permissions : grants
  permissions ||--o{ role_permissions : references
  modules ||--o{ permissions : defines
  modules o|--o{ modules : groups
  users ||--o{ user_projects : joins
  projects ||--o{ user_projects : includes
```

## HTTP API

Paths are relative to /api/v1. The last six endpoints support legacy clients.

| Method | Path | Purpose |
| --- | --- | --- |
| GET | /health | Check service health |
| POST | /auth/login | Start session |
| GET | /auth/me | Read profile and menu tree |
| PATCH | /auth/me | Update profile |
| POST | /auth/logout | End sessions |
| PATCH | /auth/change-password | Change password |
| POST | /auth/forgot-password | Request reset |
| POST | /auth/reset-password | Complete reset |
| GET | /settings/roles | List roles |
| POST | /settings/roles | Create role |
| GET | /settings/roles/dropdown | List role options |
| GET | /settings/roles/:id | Read role |
| PATCH | /settings/roles/:id | Edit role |
| DELETE | /settings/roles/:id | Delete role |
| PATCH | /settings/roles/:id/status | Change role status |
| GET | /settings/roles/:id/permissions | Read grants |
| PUT | /settings/roles/:id/permissions | Replace grants |
| GET | /settings/users | List users |
| POST | /settings/users | Create user |
| GET | /settings/users/dropdown | List user options |
| GET | /settings/users/:id | Read user |
| PATCH | /settings/users/:id | Edit user |
| DELETE | /settings/users/:id | Delete user |
| PATCH | /settings/users/:id/status | Change user status |
| PATCH | /settings/users/:id/reset-password | Reset user password |
| PUT | /settings/users/:id/role | Assign role |
| PUT | /settings/users/:id/projects | Replace project assignments |
| GET | /settings/permissions | Read permission matrix |
| GET | /settings/permissions/me | Read effective permissions |
| GET | /settings/permissions/menus | Read visible menu tree |
| GET | /me/projects | List accessible projects |
| GET | /settings/projects/dropdown | List project options |
| GET | /projects/dropdown | List project options |
| GET | /projects | List projects |
| POST | /projects | Create project |
| GET | /projects/:id | Read project |
| GET | /projects/:id/usage | Read project usage |
| PATCH | /projects/:id | Edit project |
| PATCH | /projects/:id/status | Change project status |
| DELETE | /projects/:id | Delete project |
| GET | /roles | List roles |
| GET | /users | List users |
| POST | /users | Create user |
| GET | /users/:id | Read user |
| PATCH | /users/:id | Edit user |
| PATCH | /users/:id/status | Change user status |


patch
