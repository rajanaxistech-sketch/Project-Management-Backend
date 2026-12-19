# Approvals

Use Bash with a disposable test workspace. Replace UUIDs with returned IDs and use private test values. Run only the desired operations. Deletion and decisions change data. 

~~~bash
BASE_URL="http://localhost:5000/api/v1"
TOKEN="<access-token>"
PROJECT_ID="11111111-1111-4111-8111-111111111111"
ACTION_ID="11111111-1111-4111-8111-111111111111"
APPROVAL_ID="11111111-1111-4111-8111-111111111111"
~~~

## Submit Request

~~~bash
curl --request POST "$BASE_URL/approvals" --header "Authorization: Bearer $TOKEN" --header "Content-Type: application/json" --data '{"projectId":"'"$PROJECT_ID"'","module":"ACTION_TRACKER","resourceId":"'"$ACTION_ID"'","requestType":"REVIEW"}'
~~~

## Approval Listing

~~~bash
curl --request GET "$BASE_URL/approvals?status=PENDING" --header "Authorization: Bearer $TOKEN"
~~~

## Approval Details

~~~bash
curl --request GET "$BASE_URL/approvals/$APPROVAL_ID" --header "Authorization: Bearer $TOKEN"
~~~

## approve request

~~~bash
curl --request PATCH "$BASE_URL/approvals/$APPROVAL_ID/approve" --header "Authorization: Bearer $TOKEN" --header "Content-Type: application/json" --data '{"remarks":"approve"}'
~~~

## reject request

~~~bash
curl --request PATCH "$BASE_URL/approvals/$APPROVAL_ID/reject" --header "Authorization: Bearer $TOKEN" --header "Content-Type: application/json" --data '{"remarks":"Please revise"}'
~~~

## withdraw request

~~~bash
curl --request PATCH "$BASE_URL/approvals/$APPROVAL_ID/withdraw" --header "Authorization: Bearer $TOKEN" --header "Content-Type: application/json" --data '{"remarks":"withdraw"}'
~~~

## History

~~~bash
curl --request GET "$BASE_URL/approvals/$APPROVAL_ID/history" --header "Authorization: Bearer $TOKEN"
~~~

## Summary

~~~bash
curl --request GET "$BASE_URL/approvals/summary" --header "Authorization: Bearer $TOKEN"
~~~
