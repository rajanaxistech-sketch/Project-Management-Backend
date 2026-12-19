# Dashboard

Use Bash with a disposable test workspace. Replace UUIDs with returned IDs and use private test values. Run only the desired operations. Deletion and decisions change data. 

~~~bash
BASE_URL="http://localhost:5000/api/v1"
TOKEN="<access-token>"
COMPANY_ID="11111111-1111-4111-8111-111111111111"
FROM_DATE="2025-01-01"
TO_DATE="2025-01-31"
~~~

## Dashboard configuration

~~~bash
curl --request GET "$BASE_URL/dashboard/configuration" --header "Authorization: Bearer $TOKEN"
~~~

## Dashboard overview

~~~bash
curl --request GET "$BASE_URL/dashboard/overview?companyId=$COMPANY_ID" --header "Authorization: Bearer $TOKEN"
~~~

## Dashboard companies

~~~bash
curl --request GET "$BASE_URL/dashboard/companies?companyId=$COMPANY_ID" --header "Authorization: Bearer $TOKEN"
~~~

## Dashboard projects

~~~bash
curl --request GET "$BASE_URL/dashboard/projects?companyId=$COMPANY_ID" --header "Authorization: Bearer $TOKEN"
~~~

## Dashboard employees

~~~bash
curl --request GET "$BASE_URL/dashboard/employees?companyId=$COMPANY_ID" --header "Authorization: Bearer $TOKEN"
~~~

## Dashboard work hours

~~~bash
curl --request GET "$BASE_URL/dashboard/work-hours?companyId=$COMPANY_ID" --header "Authorization: Bearer $TOKEN"
~~~

## Dashboard action tracker

~~~bash
curl --request GET "$BASE_URL/dashboard/action-tracker?companyId=$COMPANY_ID" --header "Authorization: Bearer $TOKEN"
~~~

## Dashboard content calendar

~~~bash
curl --request GET "$BASE_URL/dashboard/content-calendar?companyId=$COMPANY_ID" --header "Authorization: Bearer $TOKEN"
~~~

## Dashboard document library

~~~bash
curl --request GET "$BASE_URL/dashboard/document-library?companyId=$COMPANY_ID" --header "Authorization: Bearer $TOKEN"
~~~

## Dashboard password management

~~~bash
curl --request GET "$BASE_URL/dashboard/password-management?companyId=$COMPANY_ID" --header "Authorization: Bearer $TOKEN"
~~~

## Dashboard approvals

~~~bash
curl --request GET "$BASE_URL/dashboard/approvals?companyId=$COMPANY_ID" --header "Authorization: Bearer $TOKEN"
~~~

## Dashboard upcoming deadlines

~~~bash
curl --request GET "$BASE_URL/dashboard/upcoming-deadlines?companyId=$COMPANY_ID" --header "Authorization: Bearer $TOKEN"
~~~

## Dashboard recent activity

~~~bash
curl --request GET "$BASE_URL/dashboard/recent-activity?companyId=$COMPANY_ID" --header "Authorization: Bearer $TOKEN"
~~~

## Dashboard trends

~~~bash
curl --request GET "$BASE_URL/dashboard/trends?groupBy=MONTH&fromDate=$FROM_DATE&toDate=$TO_DATE" --header "Authorization: Bearer $TOKEN"
~~~
