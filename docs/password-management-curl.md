# Password Management and Project Master

Use Bash with a disposable workspace. Replace UUIDs with IDs returned by the API. Set TOKEN privately. Run individual examples in lifecycle order, leaving deactivation and deletion until last. Sign in again before editing a link if the token is over ten minutes old.

~~~bash
BASE_URL="http://localhost:3000/api/v1"
TOKEN="<access-token>"
PROJECT_ID="11111111-1111-4111-8111-111111111111"
CATEGORY_ID="22222222-2222-4222-8222-222222222222"
PASSWORD_ID="33333333-3333-4333-8333-333333333333"
USER_ID="44444444-4444-4444-8444-444444444444"
CATEGORY_URL="$BASE_URL/projects/$PROJECT_ID/password-categories"
PASSWORD_URL="$BASE_URL/projects/$PROJECT_ID/passwords"
~~~

Use the caller's disposable login password for currentPassword. Set USER_ID to an active assigned member. To reassign, set CATEGORY_ID to the destination and keep PASSWORD_ID unchanged. Reveal prints a secret to the terminal. Never log responses.

## Create Credential

~~~bash
curl --request POST "$PASSWORD_URL" --header "Authorization: Bearer $TOKEN" --header "Content-Type: application/json" --data '{"categoryId":"'"$CATEGORY_ID"'","username":"demo@example.invalid","password":"dummy-credential","comments":"Disposable test","twoFactorStatus":"UNKNOWN","accessAs":"Editor","accessGivenTo":[{"userId":"'"$USER_ID"'"}],"forwardedTo":[{"externalName":"Agency"}]}'
~~~

## Get All Credentials With Login Links

~~~bash
curl --request GET "$PASSWORD_URL?page=1&limit=10&sortOrder=DESC&categoryId=$CATEGORY_ID&isActive=true&twoFactorStatus=UNKNOWN&search=demo&accessAs=Editor&sortBy=username" --header "Authorization: Bearer $TOKEN"
~~~

## Get Credential Details

~~~bash
curl --request GET "$PASSWORD_URL/$PASSWORD_ID" --header "Authorization: Bearer $TOKEN"
~~~

## Update Credential

~~~bash
curl --request PATCH "$PASSWORD_URL/$PASSWORD_ID" --header "Authorization: Bearer $TOKEN" --header "Content-Type: application/json" --data '{"comments":"Updated","forwardedTo":[]}'
~~~

## Change Credential Category

~~~bash
curl --request PATCH "$PASSWORD_URL/$PASSWORD_ID" --header "Authorization: Bearer $TOKEN" --header "Content-Type: application/json" --data '{"categoryId":"'"$CATEGORY_ID"'"}'
~~~

## Delete Credential

~~~bash
curl --request DELETE "$PASSWORD_URL/$PASSWORD_ID" --header "Authorization: Bearer $TOKEN" --header "Content-Type: application/json" --data '{"currentPassword":"dummy-login-password"}'
~~~

## Reveal Password

~~~bash
curl --request POST "$PASSWORD_URL/$PASSWORD_ID/reveal" --header "Authorization: Bearer $TOKEN" --header "Content-Type: application/json" --data '{"currentPassword":"dummy-login-password"}'
~~~

## Update Stored Password

~~~bash
curl --request PATCH "$PASSWORD_URL/$PASSWORD_ID/password" --header "Authorization: Bearer $TOKEN" --header "Content-Type: application/json" --data '{"currentPassword":"dummy-login-password","newPassword":"dummy-replacement"}'
~~~

## Change Status

~~~bash
curl --request PATCH "$PASSWORD_URL/$PASSWORD_ID/status" --header "Authorization: Bearer $TOKEN" --header "Content-Type: application/json" --data '{"isActive":false}'
~~~

## Credential History

~~~bash
curl --request GET "$PASSWORD_URL/$PASSWORD_ID/history?page=1&limit=10&sortOrder=DESC" --header "Authorization: Bearer $TOKEN"
~~~

## Project Users Dropdown

~~~bash
curl --request GET "$BASE_URL/projects/$PROJECT_ID/users/dropdown" --header "Authorization: Bearer $TOKEN"
~~~

## Password Audit Logs

~~~bash
curl --request GET "$BASE_URL/projects/$PROJECT_ID/password-audit-logs?page=1&limit=10&sortOrder=DESC&passwordId=$PASSWORD_ID&performedBy=$USER_ID&action=PASSWORD_CHANGED&from=2026-01-01T00:00:00Z&to=2030-01-01T00:00:00Z" --header "Authorization: Bearer $TOKEN"
~~~

## Project Usage Check

~~~bash
curl --request GET "$BASE_URL/projects/$PROJECT_ID/usage" --header "Authorization: Bearer $TOKEN"
~~~

## Change Project Status

~~~bash
curl --request PATCH "$BASE_URL/projects/$PROJECT_ID/status" --header "Authorization: Bearer $TOKEN" --header "Content-Type: application/json" --data '{"isActive":false}'
~~~

## Delete Project

~~~bash
curl --request DELETE "$BASE_URL/projects/$PROJECT_ID" --header "Authorization: Bearer $TOKEN"
~~~

