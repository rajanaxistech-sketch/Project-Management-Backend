# User Management

Use Bash with a disposable test workspace. Replace UUIDs with returned IDs and use private test values. Run only the desired operations. Deletion and decisions change data. Set ROLE_ID to the trusted client role UUID. A company change clears old assignments and revokes grants.

~~~bash
BASE_URL="http://localhost:5000/api/v1"
TOKEN="<access-token>"
MEMBER_EMAIL="<member_email>"
ROLE_ID="11111111-1111-4111-8111-111111111111"
COMPANY_ID="11111111-1111-4111-8111-111111111111"
MEMBER_PASSWORD="<member_password>"
USER_ID="11111111-1111-4111-8111-111111111111"
~~~

## Create Client with Company

~~~bash
curl --request POST "$BASE_URL/settings/users" --header "Authorization: Bearer $TOKEN" --header "Content-Type: application/json" --data '{"firstName":"Client","email":"'"$MEMBER_EMAIL"'","roleId":"'"$ROLE_ID"'","companyId":"'"$COMPANY_ID"'","password":"'"$MEMBER_PASSWORD"'"}'
~~~

## Update Client

~~~bash
curl --request PATCH "$BASE_URL/settings/users/$USER_ID" --header "Authorization: Bearer $TOKEN" --header "Content-Type: application/json" --data '{"firstName":"Example"}'
~~~

## Clients by Company

~~~bash
curl --request GET "$BASE_URL/settings/users?companyId=$COMPANY_ID" --header "Authorization: Bearer $TOKEN"
~~~

## Assign or Change Client Company

~~~bash
curl --request PATCH "$BASE_URL/settings/users/$USER_ID/company" --header "Authorization: Bearer $TOKEN" --header "Content-Type: application/json" --data '{"companyId":"'"$COMPANY_ID"'"}'
~~~

## Effective Access

~~~bash
curl --request GET "$BASE_URL/settings/users/$USER_ID/access" --header "Authorization: Bearer $TOKEN"
~~~
