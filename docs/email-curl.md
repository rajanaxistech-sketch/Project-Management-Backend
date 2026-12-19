# Email Management

Use Bash with a disposable test workspace. Replace UUIDs with returned IDs and use private test values. Run only the desired operations. Deletion and decisions change data. Local test delivery is restricted to the configured test administrator. OTP messages cannot be replayed.

~~~bash
BASE_URL="http://localhost:5000/api/v1"
TOKEN="<access-token>"
EMAIL_LOG_ID="11111111-1111-4111-8111-111111111111"
~~~

## Templates

~~~bash
curl --request GET "$BASE_URL/email-templates" --header "Authorization: Bearer $TOKEN"
~~~

## Template Preview

~~~bash
curl --request GET "$BASE_URL/email-templates/action-assigned" --header "Authorization: Bearer $TOKEN"
~~~

## Test Email

~~~bash
curl --request POST "$BASE_URL/email-templates/action-assigned/test" --header "Authorization: Bearer $TOKEN" --header "Content-Type: application/json" --data '{}'
~~~

## Email Logs

~~~bash
curl --request GET "$BASE_URL/email-logs?page=1&limit=20" --header "Authorization: Bearer $TOKEN"
~~~

## Retry Eligible Notification

~~~bash
curl --request POST "$BASE_URL/email-logs/$EMAIL_LOG_ID/retry" --header "Authorization: Bearer $TOKEN" --header "Content-Type: application/json" --data '{}'
~~~
