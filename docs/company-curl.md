# Company Master

Use Bash with a disposable test workspace. Replace UUIDs with returned IDs and use private test values. Run only the desired operations. Deletion and decisions change data. 

~~~bash
BASE_URL="http://localhost:5000/api/v1"
TOKEN="<access-token>"
COMPANY_ID="11111111-1111-4111-8111-111111111111"
~~~

## Create Company

~~~bash
curl --request POST "$BASE_URL/companies" --header "Authorization: Bearer $TOKEN" --header "Content-Type: application/json" --data '{"name":"Example Company","email":"contact@example.org"}'
~~~

## Get Companies

~~~bash
curl --request GET "$BASE_URL/companies?page=1&limit=20" --header "Authorization: Bearer $TOKEN"
~~~

## Company Details

~~~bash
curl --request GET "$BASE_URL/companies/$COMPANY_ID" --header "Authorization: Bearer $TOKEN"
~~~

## Update Company

~~~bash
curl --request PATCH "$BASE_URL/companies/$COMPANY_ID" --header "Authorization: Bearer $TOKEN" --header "Content-Type: application/json" --data '{"name":"Updated Company"}'
~~~

## Delete Company

~~~bash
curl --request DELETE "$BASE_URL/companies/$COMPANY_ID" --header "Authorization: Bearer $TOKEN"
~~~

## Change Status

~~~bash
curl --request PATCH "$BASE_URL/companies/$COMPANY_ID/status" --header "Authorization: Bearer $TOKEN" --header "Content-Type: application/json" --data '{"isActive":false}'
~~~

## Company Dropdown

~~~bash
curl --request GET "$BASE_URL/companies/dropdown" --header "Authorization: Bearer $TOKEN"
~~~

## Company usage

~~~bash
curl --request GET "$BASE_URL/companies/$COMPANY_ID/usage" --header "Authorization: Bearer $TOKEN"
~~~

## Company projects

~~~bash
curl --request GET "$BASE_URL/companies/$COMPANY_ID/projects" --header "Authorization: Bearer $TOKEN"
~~~

## Company clients

~~~bash
curl --request GET "$BASE_URL/companies/$COMPANY_ID/clients" --header "Authorization: Bearer $TOKEN"
~~~
