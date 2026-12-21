# Content Calendar V8 HTTP examples

Use Bash. Replace UUIDs and credentials with values for a disposable test project. Select a local file. Run individual examples only. Delete and replacement calls change data.

~~~bash
BASE_URL="http://localhost:3000/api"
TOKEN="<access-token>"
ADMIN_TOKEN="<super-admin-token>"
CLIENT_TOKEN="<client-token>"
PROJECT_ID="<project-uuid>"
COMPANY_ID="<company-uuid>"
CONTENT_ID="<content-uuid>"
PREVIEW_TOKEN="<preview-token>"
REUPLOAD_ID="<batch-uuid>"
FROM_DATE="2026-12-01"
TO_DATE="2027-01-31"
CALENDAR_URL="$BASE_URL/projects/$PROJECT_ID/content-calendar"
~~~

## Content Management

### Create Content


~~~bash
curl --request POST "$CALENDAR_URL" --header "Authorization: Bearer $TOKEN" --header "Content-Type: application/json" --data "{\"publishDate\":\"2027-01-05\",\"publishTime\":\"15:30\",\"timezone\":\"Europe/London\",\"format\":\"CAROUSEL\",\"focus\":\"Full range\",\"headline\":\"Choose your format\",\"status\":\"PLANNED\",\"driveLocation\":\"https://drive.google.com/drive/folders/example?usp=sharing\"}"
~~~

### Get All Content


~~~bash
curl --request GET "$CALENDAR_URL?page=1&limit=10&status=PLANNED&sortBy=publishDate&sortOrder=ASC" --header "Authorization: Bearer $TOKEN"
~~~

### Get Content Details


~~~bash
curl --request GET "$CALENDAR_URL/$CONTENT_ID" --header "Authorization: Bearer $TOKEN"
~~~

### Update Content


~~~bash
curl --request PATCH "$CALENDAR_URL/$CONTENT_ID" --header "Authorization: Bearer $TOKEN" --header "Content-Type: application/json" --data "{\"focus\":\"Campaign\"}"
~~~

### Update Drive Location


~~~bash
curl --request PATCH "$CALENDAR_URL/$CONTENT_ID" --header "Authorization: Bearer $TOKEN" --header "Content-Type: application/json" --data "{\"driveLocation\":\"https://drive.google.com/drive/folders/example?usp=sharing\"}"
~~~

### Update Published Content


~~~bash
curl --request PATCH "$CALENDAR_URL/$CONTENT_ID" --header "Authorization: Bearer $TOKEN" --header "Content-Type: application/json" --data "{\"caption\":\"Updated campaign caption\",\"driveLocation\":\"https://drive.google.com/drive/folders/example?usp=sharing\"}"
~~~

### Change Published Status


~~~bash
curl --request PATCH "$CALENDAR_URL/$CONTENT_ID/status" --header "Authorization: Bearer $TOKEN" --header "Content-Type: application/json" --data "{\"status\":\"PLANNED\"}"
~~~

### Reschedule Published Content


~~~bash
curl --request PATCH "$CALENDAR_URL/$CONTENT_ID/reschedule" --header "Authorization: Bearer $TOKEN" --header "Content-Type: application/json" --data "{\"publishDate\":\"2027-01-05\",\"publishTime\":\"15:30\",\"timezone\":\"Europe/London\"}"
~~~

### Delete Content


~~~bash
curl --request DELETE "$CALENDAR_URL/$CONTENT_ID" --header "Authorization: Bearer $TOKEN"
~~~

### Calendar View


~~~bash
curl --request GET "$CALENDAR_URL/calendar?fromDate=$FROM_DATE&toDate=$TO_DATE" --header "Authorization: Bearer $TOKEN"
~~~

### Content Summary


~~~bash
curl --request GET "$CALENDAR_URL/summary?fromDate=$FROM_DATE&toDate=$TO_DATE" --header "Authorization: Bearer $TOKEN"
~~~

### Dropdown Values


~~~bash
curl --request GET "$CALENDAR_URL/dropdowns" --header "Authorization: Bearer $TOKEN"
~~~

## Excel Import

### Download V8 Template


~~~bash
curl --request GET "$CALENDAR_URL/excel/template" --header "Authorization: Bearer $TOKEN" --output content-calendar-v8-template.xlsx
~~~

### Preview XLSX


~~~bash
curl --request POST "$CALENDAR_URL/excel/preview" --header "Authorization: Bearer $TOKEN" --form "file=@./content-calendar.xlsx" --form "timezone=Europe/London" --form "platform=INSTAGRAM"
~~~

### Preview XLSM


~~~bash
curl --request POST "$CALENDAR_URL/excel/preview" --header "Authorization: Bearer $TOKEN" --form "file=@./content-calendar.xlsm" --form "timezone=Europe/London" --form "platform=INSTAGRAM"
~~~

### Import All Records


~~~bash
curl --request POST "$CALENDAR_URL/excel/import" --header "Authorization: Bearer $TOKEN" --form "file=@./content-calendar.xlsm" --form "importMode=ALL_OR_NOTHING"
~~~

### Import Valid Records Only


~~~bash
curl --request POST "$CALENDAR_URL/excel/import" --header "Authorization: Bearer $TOKEN" --form "file=@./content-calendar.xlsm" --form "importMode=VALID_ONLY"
~~~

### Export Excel


~~~bash
curl --request GET "$CALENDAR_URL/excel/export" --header "Authorization: Bearer $TOKEN" --output content-calendar-export.xlsx
~~~

## Excel Re-upload

### Preview Replacement
Inspect data.canReupload, errors, duplicates, warnings and counts. Copy data.previewToken into PREVIEW_TOKEN. The token lasts 15 minutes.

~~~bash
curl --request POST "$CALENDAR_URL/excel/reupload/preview" --header "Authorization: Bearer $ADMIN_TOKEN" --form "file=@./content-calendar.xlsm" --form "timezone=Europe/London" --form "platform=INSTAGRAM"
~~~

### Confirm Replacement
**Destructive replacement.** Only run manually for the intended test project after checking counts, warnings and approval impact. Use the identical file and parsing options. Set the local Postman variable allowCalendarReplacement to the selected project UUID for one send. The script clears the local opt-in.

~~~bash
curl --request POST "$CALENDAR_URL/excel/reupload" --header "Authorization: Bearer $ADMIN_TOKEN" --form "file=@./content-calendar.xlsm" --form "previewToken=$PREVIEW_TOKEN" --form "confirmReplacement=true"
~~~

### Replacement History


~~~bash
curl --request GET "$CALENDAR_URL/excel/reupload/history?page=1&limit=10&status=SUCCESS" --header "Authorization: Bearer $ADMIN_TOKEN"
~~~

### Replacement Details


~~~bash
curl --request GET "$CALENDAR_URL/excel/reupload/history/$REUPLOAD_ID" --header "Authorization: Bearer $ADMIN_TOKEN"
~~~

## Bulk Operations

### Bulk Status Update


~~~bash
curl --request PATCH "$CALENDAR_URL/bulk/status" --header "Authorization: Bearer $TOKEN" --header "Content-Type: application/json" --data "{\"ids\":[\"$CONTENT_ID\"],\"status\":\"IN_DESIGN\"}"
~~~

### Bulk Delete


~~~bash
curl --request DELETE "$CALENDAR_URL/bulk/delete" --header "Authorization: Bearer $TOKEN" --header "Content-Type: application/json" --data "{\"ids\":[\"$CONTENT_ID\"]}"
~~~

## Dashboard and approvals

Operational Approved counts are separate from formal decisions.

~~~bash
curl "$BASE_URL/approvals?companyId=$COMPANY_ID&projectId=$PROJECT_ID&module=CONTENT_CALENDAR" --header "Authorization: Bearer $TOKEN"
curl "$BASE_URL/approvals/summary?companyId=$COMPANY_ID&projectId=$PROJECT_ID&module=CONTENT_CALENDAR" --header "Authorization: Bearer $TOKEN"
curl "$BASE_URL/dashboard/overview?companyId=$COMPANY_ID&projectId=$PROJECT_ID" --header "Authorization: Bearer $TOKEN"
curl "$BASE_URL/dashboard/content-calendar?companyId=$COMPANY_ID&projectId=$PROJECT_ID" --header "Authorization: Bearer $TOKEN"
~~~

History also accepts fromDate, toDate (inclusive UTC dates) and performedBy (UUID). A 409 requires a new preview. A 500 replacement failure rolls back all changes. Use a fresh preview to verify state before retrying.

## Negative examples for the test project

A non-admin preview returns 403. Confirmation without the required field returns 400. A modified workbook or intervening change invalidates a previous preview. Never force a transaction error outside an isolated test database.

~~~bash
curl --request POST "$CALENDAR_URL/excel/reupload/preview" --header "Authorization: Bearer $CLIENT_TOKEN" --form "file=@./content-calendar.xlsm"
curl --request POST "$CALENDAR_URL/excel/reupload" --header "Authorization: Bearer $ADMIN_TOKEN" --form "file=@./content-calendar.xlsm" --form "previewToken=$PREVIEW_TOKEN"
~~~
