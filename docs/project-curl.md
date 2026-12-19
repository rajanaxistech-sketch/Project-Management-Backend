# Project Master

Use Bash with a disposable test workspace. Replace UUIDs with returned IDs and use private test values. Run only the desired operations. Deletion and decisions change data. 

~~~bash
BASE_URL="http://localhost:5000/api/v1"
TOKEN="<access-token>"
COMPANY_ID="11111111-1111-4111-8111-111111111111"
PROJECT_ID="11111111-1111-4111-8111-111111111111"
~~~

## Create Project

~~~bash
curl --request POST "$BASE_URL/projects" --header "Authorization: Bearer $TOKEN" --header "Content-Type: application/json" --data '{"name":"Studio North","companyId":"'"$COMPANY_ID"'"}'
~~~

## Get All Projects

~~~bash
curl --request GET "$BASE_URL/projects?companyId=$COMPANY_ID" --header "Authorization: Bearer $TOKEN"
~~~

## Get Project Details

~~~bash
curl --request GET "$BASE_URL/projects/$PROJECT_ID" --header "Authorization: Bearer $TOKEN"
~~~

## Update Project

~~~bash
curl --request PATCH "$BASE_URL/projects/$PROJECT_ID" --header "Authorization: Bearer $TOKEN" --header "Content-Type: application/json" --data '{"name":"Studio West"}'
~~~

## Project Dropdown

~~~bash
curl --request GET "$BASE_URL/projects/dropdown?companyId=$COMPANY_ID" --header "Authorization: Bearer $TOKEN"
~~~
