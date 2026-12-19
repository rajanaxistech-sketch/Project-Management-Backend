# Workspace

Use Bash with a disposable test workspace. Replace UUIDs with returned IDs and use private test values. Run only the desired operations. Deletion and decisions change data. 

~~~bash
BASE_URL="http://localhost:5000/api/v1"
TOKEN="<access-token>"
COMPANY_ID="11111111-1111-4111-8111-111111111111"
PROJECT_ID="11111111-1111-4111-8111-111111111111"
~~~

## Authorized Workspaces

~~~bash
curl --request GET "$BASE_URL/workspaces" --header "Authorization: Bearer $TOKEN"
~~~

## Company Projects

~~~bash
curl --request GET "$BASE_URL/workspaces/$COMPANY_ID/projects" --header "Authorization: Bearer $TOKEN"
~~~

## Workspace Context

~~~bash
curl --request GET "$BASE_URL/workspaces/context?companyId=$COMPANY_ID&projectId=$PROJECT_ID" --header "Authorization: Bearer $TOKEN"
~~~
