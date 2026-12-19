# Work Logs

Use Bash with a disposable test workspace. Replace UUIDs with returned IDs and use private test values. Run only the desired operations. Deletion and decisions change data. 

~~~bash
BASE_URL="http://localhost:5000/api/v1"
TOKEN="<access-token>"
PROJECT_ID="11111111-1111-4111-8111-111111111111"
ACTION_ID="11111111-1111-4111-8111-111111111111"
WORK_DATE="2025-01-31"
WORK_LOG_ID="11111111-1111-4111-8111-111111111111"
EMPLOYEE_ID="11111111-1111-4111-8111-111111111111"
~~~

## Add Hours

~~~bash
curl --request POST "$BASE_URL/projects/$PROJECT_ID/action-tracker/$ACTION_ID/work-logs" --header "Authorization: Bearer $TOKEN" --header "Content-Type: application/json" --data '{"workDate":"'"$WORK_DATE"'","hours":2.5,"description":"Implementation"}'
~~~

## Get Hours

~~~bash
curl --request GET "$BASE_URL/projects/$PROJECT_ID/action-tracker/$ACTION_ID/work-logs" --header "Authorization: Bearer $TOKEN"
~~~

## Update Hours

~~~bash
curl --request PATCH "$BASE_URL/projects/$PROJECT_ID/action-tracker/$ACTION_ID/work-logs/$WORK_LOG_ID" --header "Authorization: Bearer $TOKEN" --header "Content-Type: application/json" --data '{"hours":1.25}'
~~~

## Delete Hours

~~~bash
curl --request DELETE "$BASE_URL/projects/$PROJECT_ID/action-tracker/$ACTION_ID/work-logs/$WORK_LOG_ID" --header "Authorization: Bearer $TOKEN"
~~~

## Work Summary

~~~bash
curl --request GET "$BASE_URL/projects/$PROJECT_ID/action-tracker/work-summary" --header "Authorization: Bearer $TOKEN"
~~~

## Employee Work Summary

~~~bash
curl --request GET "$BASE_URL/projects/$PROJECT_ID/action-tracker/employee-work-summary?employeeId=$EMPLOYEE_ID" --header "Authorization: Bearer $TOKEN"
~~~
