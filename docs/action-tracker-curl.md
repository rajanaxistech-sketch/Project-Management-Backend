# Action Tracker V5 HTTP examples

Run these Bash commands individually. Replace the placeholders with UUIDs and tokens from login. Set ACTION_ID from a create response and REQUEST_ID after submitting a change. Approve, reject and withdraw are mutually exclusive. Use disposable records for deletion. For uploads, fill in the downloaded workbook first.

```bash
BASE_URL="http://localhost:5000/api/v1"
PROJECT_ID="<project UUID>"
ACTION_ID="<action UUID>"
EMPLOYEE_ID="<employee UUID>"
SECOND_EMPLOYEE_ID="<another employee UUID>"
REQUEST_ID="<request UUID>"
ADMIN_TOKEN="<super admin token>"
CLIENT_TOKEN="<client token>"
EMPLOYEE_TOKEN="<employee token>"
FROM_DATE="2026-01-01"
TO_DATE="2099-12-31"
TRACKER_URL="$BASE_URL/projects/$PROJECT_ID/action-tracker"
```

## Client Actions

### Create Action

```bash
curl --request POST "$TRACKER_URL" --header "Authorization: Bearer $CLIENT_TOKEN" --header 'Content-Type: application/json' --data '{"action": "Build landing page"}'
```

### Create Action with Optional Fields

```bash
curl --request POST "$TRACKER_URL" --header "Authorization: Bearer $CLIENT_TOKEN" --header 'Content-Type: application/json' --data '{"action": "Design banner", "priority": "HIGH", "dueDate": "2099-12-28", "whyItMatters": "Campaign launch", "driveLink": "https://drive.google.com/"}'
```

### Get My Actions

```bash
curl --request GET "$TRACKER_URL?createdByMe=true&page=1&limit=10" --header "Authorization: Bearer $CLIENT_TOKEN"
```

### Get Action Details

```bash
curl --request GET "$TRACKER_URL/$ACTION_ID" --header "Authorization: Bearer $CLIENT_TOKEN"
```

### Update Unassigned Action

```bash
curl --request PATCH "$TRACKER_URL/$ACTION_ID" --header "Authorization: Bearer $CLIENT_TOKEN" --header 'Content-Type: application/json' --data '{"action": "Build responsive landing page"}'
```

### Delete Unassigned Action

```bash
curl --request DELETE "$TRACKER_URL/$ACTION_ID" --header "Authorization: Bearer $CLIENT_TOKEN"
```

### Submit Re-task Request

```bash
curl --request POST "$TRACKER_URL/$ACTION_ID/retask-requests" --header "Authorization: Bearer $CLIENT_TOKEN" --header 'Content-Type: application/json' --data '{"requestReason": "Add enquiry form", "proposedChanges": {"action": "Build landing page with enquiry form"}}'
```

### Withdraw Re-task Request

```bash
curl --request PATCH "$TRACKER_URL/retask-requests/$REQUEST_ID/withdraw" --header "Authorization: Bearer $CLIENT_TOKEN" --header 'Content-Type: application/json' --data '{}'
```

### View Progress Updates

```bash
curl --request GET "$TRACKER_URL/$ACTION_ID/updates" --header "Authorization: Bearer $CLIENT_TOKEN"
```

## Super Admin

### Create Internal Action

```bash
curl --request POST "$TRACKER_URL" --header "Authorization: Bearer $ADMIN_TOKEN" --header 'Content-Type: application/json' --data '{"action": "Review campaign"}'
```

### Get All Actions

```bash
curl --request GET "$TRACKER_URL?page=1&limit=10&sortBy=createdAt&sortOrder=DESC" --header "Authorization: Bearer $ADMIN_TOKEN"
```

### Get Unassigned Actions

```bash
curl --request GET "$TRACKER_URL?isAssigned=false" --header "Authorization: Bearer $ADMIN_TOKEN"
```

### Assign Action

```bash
curl --request PATCH "$TRACKER_URL/$ACTION_ID/assign" --header "Authorization: Bearer $ADMIN_TOKEN" --header 'Content-Type: application/json' --data '{"assignedTo": "'"$EMPLOYEE_ID"'", "priority": "HIGH", "dueDate": "2099-12-28", "estimatedHours": 8.5}'
```

### Reassign Action

```bash
curl --request PATCH "$TRACKER_URL/$ACTION_ID/assign" --header "Authorization: Bearer $ADMIN_TOKEN" --header 'Content-Type: application/json' --data '{"assignedTo": "'"$SECOND_EMPLOYEE_ID"'", "priority": "HIGH", "dueDate": "2099-12-28", "estimatedHours": 8.5}'
```

### Update Estimated Hours

```bash
curl --request PATCH "$TRACKER_URL/$ACTION_ID/estimation" --header "Authorization: Bearer $ADMIN_TOKEN" --header 'Content-Type: application/json' --data '{"estimatedHours": 12.5, "reason": "More layouts"}'
```

### Update Due Date

```bash
curl --request PATCH "$TRACKER_URL/$ACTION_ID/due-date" --header "Authorization: Bearer $ADMIN_TOKEN" --header 'Content-Type: application/json' --data '{"dueDate": "2099-12-28", "reason": "Review time"}'
```

### Update Action

```bash
curl --request PATCH "$TRACKER_URL/$ACTION_ID" --header "Authorization: Bearer $ADMIN_TOKEN" --header 'Content-Type: application/json' --data '{"priority": "HIGH"}'
```

### Delete Action

```bash
curl --request DELETE "$TRACKER_URL/$ACTION_ID" --header "Authorization: Bearer $ADMIN_TOKEN"
```

### Reopen Action

```bash
curl --request PATCH "$TRACKER_URL/$ACTION_ID/reopen" --header "Authorization: Bearer $ADMIN_TOKEN" --header 'Content-Type: application/json' --data '{"reason": "Approved corrections", "status": "IN_PROGRESS"}'
```

### Get Tracker Settings

```bash
curl --request GET "$TRACKER_URL/settings" --header "Authorization: Bearer $ADMIN_TOKEN"
```

### Update Tracker Settings

```bash
curl --request PUT "$TRACKER_URL/settings" --header "Authorization: Bearer $ADMIN_TOKEN" --header 'Content-Type: application/json' --data '{"trackerOwnerId": "'"$EMPLOYEE_ID"'", "trackerName": "Project follow-ups"}'
```

## Employee

### Get Assigned Actions

```bash
curl --request GET "$TRACKER_URL?assignedToMe=true" --header "Authorization: Bearer $EMPLOYEE_TOKEN"
```

### Update Status

```bash
curl --request PATCH "$TRACKER_URL/$ACTION_ID/status" --header "Authorization: Bearer $EMPLOYEE_TOKEN" --header 'Content-Type: application/json' --data '{"status": "IN_PROGRESS"}'
```

### Add Internal Note

```bash
curl --request POST "$TRACKER_URL/$ACTION_ID/updates" --header "Authorization: Bearer $EMPLOYEE_TOKEN" --header 'Content-Type: application/json' --data '{"notes": "Check estimates", "visibility": "INTERNAL"}'
```

### Add Client-visible Note

```bash
curl --request POST "$TRACKER_URL/$ACTION_ID/updates" --header "Authorization: Bearer $EMPLOYEE_TOKEN" --header 'Content-Type: application/json' --data '{"notes": "Draft complete", "visibility": "CLIENT_VISIBLE"}'
```

### View Updates

```bash
curl --request GET "$TRACKER_URL/$ACTION_ID/updates" --header "Authorization: Bearer $EMPLOYEE_TOKEN"
```

### Complete Action

```bash
curl --request PATCH "$TRACKER_URL/$ACTION_ID/status" --header "Authorization: Bearer $EMPLOYEE_TOKEN" --header 'Content-Type: application/json' --data '{"status": "COMPLETED"}'
```

## Re-task Approval

### Create Request

```bash
curl --request POST "$TRACKER_URL/$ACTION_ID/retask-requests" --header "Authorization: Bearer $CLIENT_TOKEN" --header 'Content-Type: application/json' --data '{"requestReason": "Add enquiry form", "proposedChanges": {"action": "Build landing page with enquiry form"}}'
```

### Pending Requests

```bash
curl --request GET "$TRACKER_URL/retask-requests?status=PENDING" --header "Authorization: Bearer $ADMIN_TOKEN"
```

### Request Details

```bash
curl --request GET "$TRACKER_URL/retask-requests/$REQUEST_ID" --header "Authorization: Bearer $ADMIN_TOKEN"
```

### Approve Request

```bash
curl --request PATCH "$TRACKER_URL/retask-requests/$REQUEST_ID/approve" --header "Authorization: Bearer $ADMIN_TOKEN" --header 'Content-Type: application/json' --data '{"estimatedHours": 12, "reviewRemarks": "Approved", "reopen": false}'
```

### Reject Request

```bash
curl --request PATCH "$TRACKER_URL/retask-requests/$REQUEST_ID/reject" --header "Authorization: Bearer $ADMIN_TOKEN" --header 'Content-Type: application/json' --data '{"reviewRemarks": "Outside project scope"}'
```

### Withdraw Request

```bash
curl --request PATCH "$TRACKER_URL/retask-requests/$REQUEST_ID/withdraw" --header "Authorization: Bearer $CLIENT_TOKEN" --header 'Content-Type: application/json' --data '{}'
```

### Request History

```bash
curl --request GET "$TRACKER_URL/$ACTION_ID/retask-requests" --header "Authorization: Bearer $ADMIN_TOKEN"
```

## Dashboard

### Action Summary

```bash
curl --request GET "$TRACKER_URL/summary" --header "Authorization: Bearer $ADMIN_TOKEN"
```

### Dropdowns

```bash
curl --request GET "$TRACKER_URL/dropdowns" --header "Authorization: Bearer $ADMIN_TOKEN"
```

### Eligible Assignees

```bash
curl --request GET "$TRACKER_URL/assignees?search=Alex" --header "Authorization: Bearer $ADMIN_TOKEN"
```

### Activity History

```bash
curl --request GET "$TRACKER_URL/$ACTION_ID/history" --header "Authorization: Bearer $ADMIN_TOKEN"
```

## Common Filters

### Overdue Actions

```bash
curl --request GET "$TRACKER_URL?flag=OVERDUE" --header "Authorization: Bearer $ADMIN_TOKEN"
```

### Due Today

```bash
curl --request GET "$TRACKER_URL?flag=DUE_TODAY" --header "Authorization: Bearer $ADMIN_TOKEN"
```

### Critical Actions

```bash
curl --request GET "$TRACKER_URL?priority=CRITICAL" --header "Authorization: Bearer $ADMIN_TOKEN"
```

### Unassigned Actions

```bash
curl --request GET "$TRACKER_URL?isAssigned=false" --header "Authorization: Bearer $ADMIN_TOKEN"
```

### Assigned to Me

```bash
curl --request GET "$TRACKER_URL?assignedToMe=true" --header "Authorization: Bearer $EMPLOYEE_TOKEN"
```

### Created by Me

```bash
curl --request GET "$TRACKER_URL?createdByMe=true" --header "Authorization: Bearer $ADMIN_TOKEN"
```

### Waiting on Them

```bash
curl --request GET "$TRACKER_URL?status=WAITING_ON_THEM" --header "Authorization: Bearer $ADMIN_TOKEN"
```

### Pending Re-task

```bash
curl --request GET "$TRACKER_URL?hasPendingRetask=true" --header "Authorization: Bearer $ADMIN_TOKEN"
```

## Excel Management

### Download V5 Template

```bash
curl --request GET "$TRACKER_URL/excel/template" --header "Authorization: Bearer $ADMIN_TOKEN" --output action-tracker-v5.xlsx
```

### Preview Excel

```bash
curl --request POST "$TRACKER_URL/excel/preview" --header "Authorization: Bearer $ADMIN_TOKEN" --form "file=@./action-tracker-v5.xlsx"
```

### Import All Records

```bash
curl --request POST "$TRACKER_URL/excel/import" --header "Authorization: Bearer $ADMIN_TOKEN" --form "file=@./action-tracker-v5.xlsx" --form "importMode=ALL_OR_NOTHING"
```

### Import Valid Records

```bash
curl --request POST "$TRACKER_URL/excel/import" --header "Authorization: Bearer $ADMIN_TOKEN" --form "file=@./action-tracker-v5.xlsx" --form "importMode=VALID_ONLY"
```

### Export Excel

```bash
curl --request GET "$TRACKER_URL/excel/export?raisedFrom=$FROM_DATE&raisedTo=$TO_DATE" --header "Authorization: Bearer $ADMIN_TOKEN" --output action-tracker-export.xlsx
```

## Bulk Operations

### Bulk Assign

```bash
curl --request PATCH "$TRACKER_URL/bulk/assign" --header "Authorization: Bearer $ADMIN_TOKEN" --header 'Content-Type: application/json' --data '{"assignments": [{"actionId": "'"$ACTION_ID"'", "assignedTo": "'"$EMPLOYEE_ID"'", "priority": "HIGH", "dueDate": "2099-12-28", "estimatedHours": 8.5}]}'
```

### Bulk Status

```bash
curl --request PATCH "$TRACKER_URL/bulk/status" --header "Authorization: Bearer $ADMIN_TOKEN" --header 'Content-Type: application/json' --data '{"ids": ["'"$ACTION_ID"'"], "status": "COMPLETED"}'
```

### Bulk Delete

```bash
curl --request DELETE "$TRACKER_URL/bulk/delete" --header "Authorization: Bearer $ADMIN_TOKEN" --header 'Content-Type: application/json' --data '{"ids": ["'"$ACTION_ID"'"]}'
```
