# Task Category V9

Use Bash with a disposable project. Set CATEGORY_ID from creation. Run examples individually. Duplicate validation assumes Graphic Design exists. For the dependency test use a category linked to an action. Delete only an unused fixture.

~~~bash
BASE_URL="http://localhost:5000/api/v1"
PROJECT_ID="<project UUID>"
CATEGORY_ID="<task category UUID>"
TOKEN="<bearer token>"
~~~

Management requires project.task_category.view and the matching write permission. Tracker viewers can access the dropdown. Only Super Admin receives actor IDs and counts. Successful requests return HTTP 200 except creation (201). Example response excerpts follow.

~~~json
{"success":true,"data":{"id":"<category UUID>","name":"Graphic Design","isActive":true}}
{"success":true,"data":{"isInUse":true,"canDelete":false,"actionCount":1,"pendingRequestCount":0}}
~~~

| HTTP | Example failure |
|---|---|
|400| {"success":false,"code":"TASK_CATEGORY_NAME_INVALID"} |
|401| {"success":false,"code":"UNAUTHORIZED"} |
|403| {"success":false,"code":"ACCESS_DENIED"} |
|404| {"success":false,"code":"TASK_CATEGORY_NOT_FOUND"} |
|409| {"success":false,"code":"TASK_CATEGORY_ALREADY_EXISTS"} |
|409| {"success":false,"code":"TASK_CATEGORY_IN_USE"} |


### Create Task Category

~~~bash
curl -X POST "$BASE_URL/projects/$PROJECT_ID/task-categories" -H "Authorization: Bearer $TOKEN" -H "Content-Type: application/json" --data "{\"name\":\"Graphic Design\"}"
~~~

### Get Task Categories

~~~bash
curl -X GET "$BASE_URL/projects/$PROJECT_ID/task-categories?page=1&limit=20&sortBy=name&sortOrder=ASC" -H "Authorization: Bearer $TOKEN"
~~~

### Search Task Categories

~~~bash
curl -X GET "$BASE_URL/projects/$PROJECT_ID/task-categories?search=design" -H "Authorization: Bearer $TOKEN"
~~~

### Filter Active Categories

~~~bash
curl -X GET "$BASE_URL/projects/$PROJECT_ID/task-categories?isActive=true" -H "Authorization: Bearer $TOKEN"
~~~

### Filter Inactive Categories

~~~bash
curl -X GET "$BASE_URL/projects/$PROJECT_ID/task-categories?isActive=false" -H "Authorization: Bearer $TOKEN"
~~~

### Get Category Dropdown

~~~bash
curl -X GET "$BASE_URL/projects/$PROJECT_ID/task-categories/dropdown?search=graphic" -H "Authorization: Bearer $TOKEN"
~~~

### Get Category Details

~~~bash
curl -X GET "$BASE_URL/projects/$PROJECT_ID/task-categories/$CATEGORY_ID" -H "Authorization: Bearer $TOKEN"
~~~

### Update Category

~~~bash
curl -X PATCH "$BASE_URL/projects/$PROJECT_ID/task-categories/$CATEGORY_ID" -H "Authorization: Bearer $TOKEN" -H "Content-Type: application/json" --data "{\"name\":\"Visual Design\"}"
~~~

### Activate Category

~~~bash
curl -X PATCH "$BASE_URL/projects/$PROJECT_ID/task-categories/$CATEGORY_ID/status" -H "Authorization: Bearer $TOKEN" -H "Content-Type: application/json" --data "{\"isActive\":true}"
~~~

### Deactivate Category

~~~bash
curl -X PATCH "$BASE_URL/projects/$PROJECT_ID/task-categories/$CATEGORY_ID/status" -H "Authorization: Bearer $TOKEN" -H "Content-Type: application/json" --data "{\"isActive\":false}"
~~~

### Check Category Usage

~~~bash
curl -X GET "$BASE_URL/projects/$PROJECT_ID/task-categories/$CATEGORY_ID/usage" -H "Authorization: Bearer $TOKEN"
~~~

### Delete Category

~~~bash
curl -X DELETE "$BASE_URL/projects/$PROJECT_ID/task-categories/$CATEGORY_ID" -H "Authorization: Bearer $TOKEN"
~~~

### Duplicate Category Validation

~~~bash
curl -X POST "$BASE_URL/projects/$PROJECT_ID/task-categories" -H "Authorization: Bearer $TOKEN" -H "Content-Type: application/json" --data "{\"name\":\"graphic   design\"}"
~~~

### Used Category Delete Validation

~~~bash
curl -X DELETE "$BASE_URL/projects/$PROJECT_ID/task-categories/$CATEGORY_ID" -H "Authorization: Bearer $TOKEN"
~~~
