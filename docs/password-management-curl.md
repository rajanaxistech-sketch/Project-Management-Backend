# Password Management V7

Use Bash with a disposable test workspace. Replace UUIDs with returned IDs and use private test values. Run only the desired operations. Deletion and decisions change data. Use only a disposable credential and test mailbox. Set USER_ID to the signed-in account for self-access. Read the challengeId from the request or resend response. Enter OTP privately. The verify response contains plaintext. Disable terminal logging, avoid shared shells and discard the code and response immediately. Replacement and deletion still require currentPassword.

~~~bash
BASE_URL="http://localhost:5000/api/v1"
TOKEN="<access-token>"
PROJECT_ID="11111111-1111-4111-8111-111111111111"
PASSWORD_CATEGORY_ID="11111111-1111-4111-8111-111111111111"
DUMMY_CREDENTIAL_PASSWORD="<dummy_credential_password>"
USER_ID="11111111-1111-4111-8111-111111111111"
PASSWORD_ID="11111111-1111-4111-8111-111111111111"
CHALLENGE_ID="11111111-1111-4111-8111-111111111111"
OTP="<otp>"
~~~

## Create Credential

~~~bash
curl --request POST "$BASE_URL/projects/$PROJECT_ID/passwords" --header "Authorization: Bearer $TOKEN" --header "Content-Type: application/json" --data '{"categoryId":"'"$PASSWORD_CATEGORY_ID"'","username":"demo@example.org","password":"'"$DUMMY_CREDENTIAL_PASSWORD"'","accessGivenTo":[{"userId":"'"$USER_ID"'"}]}'
~~~

## Get All Credentials With Login Links

~~~bash
curl --request GET "$BASE_URL/projects/$PROJECT_ID/passwords?page=1&limit=10" --header "Authorization: Bearer $TOKEN"
~~~

## Get Credential Details

~~~bash
curl --request GET "$BASE_URL/projects/$PROJECT_ID/passwords/$PASSWORD_ID" --header "Authorization: Bearer $TOKEN"
~~~

## Update Credential

~~~bash
curl --request PATCH "$BASE_URL/projects/$PROJECT_ID/passwords/$PASSWORD_ID" --header "Authorization: Bearer $TOKEN" --header "Content-Type: application/json" --data '{"comments":"Updated"}'
~~~

## Update Access Given To

~~~bash
curl --request PUT "$BASE_URL/projects/$PROJECT_ID/passwords/$PASSWORD_ID/access" --header "Authorization: Bearer $TOKEN" --header "Content-Type: application/json" --data '{"userIds":["'"$USER_ID"'"]}'
~~~

## Get Access Recipients

~~~bash
curl --request GET "$BASE_URL/projects/$PROJECT_ID/passwords/$PASSWORD_ID/access" --header "Authorization: Bearer $TOKEN"
~~~

## Request Reveal OTP

~~~bash
curl --request POST "$BASE_URL/projects/$PROJECT_ID/passwords/$PASSWORD_ID/reveal/request-otp" --header "Authorization: Bearer $TOKEN" --header "Content-Type: application/json" --data '{}'
~~~

## Resend Reveal OTP

~~~bash
curl --request POST "$BASE_URL/projects/$PROJECT_ID/passwords/$PASSWORD_ID/reveal/resend-otp" --header "Authorization: Bearer $TOKEN" --header "Content-Type: application/json" --data '{"challengeId":"'"$CHALLENGE_ID"'"}'
~~~

## Verify OTP and Reveal

~~~bash
curl --request POST "$BASE_URL/projects/$PROJECT_ID/passwords/$PASSWORD_ID/reveal/verify-otp" --header "Authorization: Bearer $TOKEN" --header "Content-Type: application/json" --data '{"challengeId":"'"$CHALLENGE_ID"'","otp":"'"$OTP"'"}'
~~~

## Credential History

~~~bash
curl --request GET "$BASE_URL/projects/$PROJECT_ID/passwords/$PASSWORD_ID/history" --header "Authorization: Bearer $TOKEN"
~~~

## Change Credential Category

~~~bash
curl --request PATCH "$BASE_URL/projects/$PROJECT_ID/passwords/$PASSWORD_ID" --header "Authorization: Bearer $TOKEN" --header "Content-Type: application/json" --data '{"categoryId":"'"$PASSWORD_CATEGORY_ID"'"}'
~~~

## Delete Credential

~~~bash
curl --request DELETE "$BASE_URL/projects/$PROJECT_ID/passwords/$PASSWORD_ID" --header "Authorization: Bearer $TOKEN" --header "Content-Type: application/json" --data '{"currentPassword":"dummy-login-password"}'
~~~

## Update Stored Password

~~~bash
curl --request PATCH "$BASE_URL/projects/$PROJECT_ID/passwords/$PASSWORD_ID/password" --header "Authorization: Bearer $TOKEN" --header "Content-Type: application/json" --data '{"currentPassword":"dummy-login-password","newPassword":"dummy-replacement"}'
~~~

## Change Status

~~~bash
curl --request PATCH "$BASE_URL/projects/$PROJECT_ID/passwords/$PASSWORD_ID/status" --header "Authorization: Bearer $TOKEN" --header "Content-Type: application/json" --data '{"isActive":false}'
~~~

## Project Users Dropdown

~~~bash
curl --request GET "$BASE_URL/projects/$PROJECT_ID/users/dropdown" --header "Authorization: Bearer $TOKEN"
~~~

## Password Audit Logs

~~~bash
curl --request GET "$BASE_URL/projects/$PROJECT_ID/password-audit-logs?page=1&limit=10&sortOrder=DESC&passwordId=$PASSWORD_ID&performedBy=$USER_ID&action=PASSWORD_CHANGED&from=2026-01-01T00:00:00Z&to=2030-01-01T00:00:00Z" --header "Authorization: Bearer $TOKEN"
~~~
