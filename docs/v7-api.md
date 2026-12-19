# V7 endpoints

All paths use /api/v1 and bearer authentication. IDs are UUIDs.

| # | Method | Path | Examples |
|---|---|---|---|
| 1 | POST | /companies | [Create Company](company-curl.md) |
| 2 | GET | /companies | [Get Companies](company-curl.md) |
| 3 | GET | /companies/:companyId | [Company Details](company-curl.md) |
| 4 | PATCH | /companies/:companyId | [Update Company](company-curl.md) |
| 5 | DELETE | /companies/:companyId | [Delete Company](company-curl.md) |
| 6 | PATCH | /companies/:companyId/status | [Change Status](company-curl.md) |
| 7 | GET | /companies/dropdown | [Company Dropdown](company-curl.md) |
| 8 | GET | /companies/:companyId/usage | [Company usage](company-curl.md) |
| 9 | GET | /companies/:companyId/projects | [Company projects](company-curl.md) |
| 10 | GET | /companies/:companyId/clients | [Company clients](company-curl.md) |
| 11 | POST | /projects | [Create Project](project-curl.md) |
| 12 | GET | /projects | [Get All Projects](project-curl.md) |
| 13 | GET | /projects/:projectId | [Get Project Details](project-curl.md) |
| 14 | PATCH | /projects/:projectId | [Update Project](project-curl.md) |
| 15 | GET | /projects/dropdown | [Project Dropdown](project-curl.md) |
| 16 | POST | /settings/users | [Create Client with Company](user-curl.md) |
| 17 | PATCH | /settings/users/:userId | [Update Client](user-curl.md) |
| 18 | GET | /settings/users | [Clients by Company](user-curl.md) |
| 19 | PATCH | /settings/users/:userId/company | [Assign or Change Client Company](user-curl.md) |
| 20 | GET | /settings/users/:userId/access | [Effective Access](user-curl.md) |
| 21 | GET | /workspaces | [Authorized Workspaces](workspace-curl.md) |
| 22 | GET | /workspaces/:companyId/projects | [Company Projects](workspace-curl.md) |
| 23 | GET | /workspaces/context | [Workspace Context](workspace-curl.md) |
| 24 | POST | /projects/:projectId/passwords | [Create Credential](password-management-curl.md) |
| 25 | GET | /projects/:projectId/passwords | [Get All Credentials With Login Links](password-management-curl.md) |
| 26 | GET | /projects/:projectId/passwords/:passwordId | [Get Credential Details](password-management-curl.md) |
| 27 | PATCH | /projects/:projectId/passwords/:passwordId | [Update Credential](password-management-curl.md) |
| 28 | PUT | /projects/:projectId/passwords/:passwordId/access | [Update Access Given To](password-management-curl.md) |
| 29 | GET | /projects/:projectId/passwords/:passwordId/access | [Get Access Recipients](password-management-curl.md) |
| 30 | POST | /projects/:projectId/passwords/:passwordId/reveal/request-otp | [Request Reveal OTP](password-management-curl.md) |
| 31 | POST | /projects/:projectId/passwords/:passwordId/reveal/resend-otp | [Resend Reveal OTP](password-management-curl.md) |
| 32 | POST | /projects/:projectId/passwords/:passwordId/reveal/verify-otp | [Verify OTP and Reveal](password-management-curl.md) |
| 33 | GET | /projects/:projectId/passwords/:passwordId/history | [Credential History](password-management-curl.md) |
| 34 | GET | /email-templates | [Templates](email-curl.md) |
| 35 | GET | /email-templates/action-assigned | [Template Preview](email-curl.md) |
| 36 | POST | /email-templates/action-assigned/test | [Test Email](email-curl.md) |
| 37 | GET | /email-logs | [Email Logs](email-curl.md) |
| 38 | POST | /email-logs/:emailLogId/retry | [Retry Eligible Notification](email-curl.md) |
| 39 | POST | /projects/:projectId/action-tracker/:actionId/work-logs | [Add Hours](work-logs-curl.md) |
| 40 | GET | /projects/:projectId/action-tracker/:actionId/work-logs | [Get Hours](work-logs-curl.md) |
| 41 | PATCH | /projects/:projectId/action-tracker/:actionId/work-logs/:workLogId | [Update Hours](work-logs-curl.md) |
| 42 | DELETE | /projects/:projectId/action-tracker/:actionId/work-logs/:workLogId | [Delete Hours](work-logs-curl.md) |
| 43 | GET | /projects/:projectId/action-tracker/work-summary | [Work Summary](work-logs-curl.md) |
| 44 | GET | /projects/:projectId/action-tracker/employee-work-summary | [Employee Work Summary](work-logs-curl.md) |
| 45 | POST | /approvals | [Submit Request](approvals-curl.md) |
| 46 | GET | /approvals | [Approval Listing](approvals-curl.md) |
| 47 | GET | /approvals/:approvalId | [Approval Details](approvals-curl.md) |
| 48 | PATCH | /approvals/:approvalId/approve | [approve request](approvals-curl.md) |
| 49 | PATCH | /approvals/:approvalId/reject | [reject request](approvals-curl.md) |
| 50 | PATCH | /approvals/:approvalId/withdraw | [withdraw request](approvals-curl.md) |
| 51 | GET | /approvals/:approvalId/history | [History](approvals-curl.md) |
| 52 | GET | /approvals/summary | [Summary](approvals-curl.md) |
| 53 | GET | /dashboard/configuration | [Dashboard configuration](dashboard-curl.md) |
| 54 | GET | /dashboard/overview | [Dashboard overview](dashboard-curl.md) |
| 55 | GET | /dashboard/companies | [Dashboard companies](dashboard-curl.md) |
| 56 | GET | /dashboard/projects | [Dashboard projects](dashboard-curl.md) |
| 57 | GET | /dashboard/employees | [Dashboard employees](dashboard-curl.md) |
| 58 | GET | /dashboard/work-hours | [Dashboard work hours](dashboard-curl.md) |
| 59 | GET | /dashboard/action-tracker | [Dashboard action tracker](dashboard-curl.md) |
| 60 | GET | /dashboard/content-calendar | [Dashboard content calendar](dashboard-curl.md) |
| 61 | GET | /dashboard/document-library | [Dashboard document library](dashboard-curl.md) |
| 62 | GET | /dashboard/password-management | [Dashboard password management](dashboard-curl.md) |
| 63 | GET | /dashboard/approvals | [Dashboard approvals](dashboard-curl.md) |
| 64 | GET | /dashboard/upcoming-deadlines | [Dashboard upcoming deadlines](dashboard-curl.md) |
| 65 | GET | /dashboard/recent-activity | [Dashboard recent activity](dashboard-curl.md) |
| 66 | GET | /dashboard/trends | [Dashboard trends](dashboard-curl.md) |
