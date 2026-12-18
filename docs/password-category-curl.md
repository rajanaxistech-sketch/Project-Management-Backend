# Password Category Management V6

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

## Create Category

~~~bash
curl --request POST "$CATEGORY_URL" --header "Authorization: Bearer $TOKEN" --header "Content-Type: application/json" --data '{"name":"Gmail","link":"https://accounts.google.com/"}'
~~~

## Get All Categories

~~~bash
curl --request GET "$CATEGORY_URL?page=1&limit=10&sortBy=createdAt&sortOrder=DESC" --header "Authorization: Bearer $TOKEN"
~~~

## Get Category Details

~~~bash
curl --request GET "$CATEGORY_URL/$CATEGORY_ID" --header "Authorization: Bearer $TOKEN"
~~~

## Update Category Name

~~~bash
curl --request PATCH "$CATEGORY_URL/$CATEGORY_ID" --header "Authorization: Bearer $TOKEN" --header "Content-Type: application/json" --data '{"name":"Google Workspace"}'
~~~

## Update Category Login Link

~~~bash
curl --request PATCH "$CATEGORY_URL/$CATEGORY_ID" --header "Authorization: Bearer $TOKEN" --header "Content-Type: application/json" --data '{"link":"https://accounts.google.com/?hl=en"}'
~~~

## Update Name and Link

~~~bash
curl --request PATCH "$CATEGORY_URL/$CATEGORY_ID" --header "Authorization: Bearer $TOKEN" --header "Content-Type: application/json" --data '{"name":"Gmail","link":"https://accounts.google.com/"}'
~~~

## Delete Category

~~~bash
curl --request DELETE "$CATEGORY_URL/$CATEGORY_ID" --header "Authorization: Bearer $TOKEN"
~~~

## Change Category Status

~~~bash
curl --request PATCH "$CATEGORY_URL/$CATEGORY_ID/status" --header "Authorization: Bearer $TOKEN" --header "Content-Type: application/json" --data '{"isActive":false}'
~~~

## Category Dropdown

~~~bash
curl --request GET "$CATEGORY_URL/dropdown?search=Gmail" --header "Authorization: Bearer $TOKEN"
~~~

## Category Usage

~~~bash
curl --request GET "$CATEGORY_URL/$CATEGORY_ID/usage" --header "Authorization: Bearer $TOKEN"
~~~

## Search Categories

~~~bash
curl --request GET "$CATEGORY_URL?page=1&limit=10&sortBy=createdAt&sortOrder=DESC&search=Gmail&isInUse=false&isActive=true" --header "Authorization: Bearer $TOKEN"
~~~

## Categories Requiring Links

~~~bash
curl --request GET "$CATEGORY_URL?page=1&limit=10&sortBy=createdAt&sortOrder=DESC&requiresLinkSetup=true" --header "Authorization: Bearer $TOKEN"
~~~

## Duplicate Category Validation

~~~bash
curl --request POST "$CATEGORY_URL" --header "Authorization: Bearer $TOKEN" --header "Content-Type: application/json" --data '{"name":" gmail ","link":"https://accounts.google.com/"}'
~~~

An invalid link such as http://example.com returns 400. A duplicate name or a dependency returns 409. Incomplete legacy categories return a null link and requiresLinkSetup=true. Only configured active categories appear in the dropdown.
