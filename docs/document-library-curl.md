# Document Library HTTP examples

Use Bash with an access token from login. Replace UUIDs with records in one authorized project. Each example is independent. Use disposable data for deletes. Select actual local files in Postman and use Save Response to File for binary requests.

```bash
BASE_URL="http://localhost:5000/api/v1"
TOKEN="<access-token>"
PROJECT_ID="00000000-0000-4000-8000-000000000001"
FOLDER_ID="00000000-0000-4000-8000-000000000002"
PARENT_FOLDER_ID="00000000-0000-4000-8000-000000000003"
DESTINATION_FOLDER_ID="00000000-0000-4000-8000-000000000004"
FILE_ID="00000000-0000-4000-8000-000000000005"
SECOND_FILE_ID="00000000-0000-4000-8000-000000000006"
USER_ID="00000000-0000-4000-8000-000000000007"
FROM_DATE="2026-12-01"
TO_DATE="2026-12-31"
LIBRARY_URL="$BASE_URL/projects/$PROJECT_ID/document-library"
```

Lists return data and pagination (page, limit, total, totalPages). Use page sizes 1 to 100. Sort by name, fileSize, createdAt or updatedAt with ASC or DESC. Dates include both UTC days. Use type=FILE, FOLDER or ALL in search and trash. Omit folderId on /files for the whole project. The combined list defaults to root. Use JSON null as destinationFolderId to move or restore to root. Omit the destination on restore to keep the original parent. Select only top-level deletions. For media, add `-H "Range: bytes=0-1023"` for a partial response.

## Endpoint index

Paths are relative to `/api/v1/projects/:projectId/document-library`. Use the folder UUID for :id on folder routes and the file UUID on file routes.

| Method | Path |
| --- | --- |
| GET | `/` |
| GET | `/search` |
| GET | `/summary` |
| GET | `/configuration` |
| GET | `/activity` |
| GET | `/folders` |
| POST | `/folders` |
| GET | `/folders/tree` |
| GET | `/folders/:id` |
| GET | `/folders/:id/breadcrumbs` |
| PATCH | `/folders/:id` |
| PATCH | `/folders/:id/move` |
| DELETE | `/folders/:id` |
| GET | `/files` |
| POST | `/files/upload` |
| GET | `/files/:id` |
| PATCH | `/files/:id` |
| PATCH | `/files/:id/move` |
| PUT | `/files/:id/replace` |
| GET | `/files/:id/preview` |
| GET | `/files/:id/download` |
| DELETE | `/files/:id` |
| GET | `/trash` |
| PATCH | `/trash/restore` |
| DELETE | `/trash/permanent` |
| PATCH | `/bulk/move` |
| DELETE | `/bulk/delete` |
| POST | `/bulk/download` |

## Folder Management

### Create Root Folder

Create a folder at project root.

```bash
curl --request POST "$LIBRARY_URL/folders" --header "Authorization: Bearer $TOKEN" --header "Content-Type: application/json" --data "{\"name\":\"Marketing\",\"parentFolderId\":null}"
```

### Create Subfolder

Nest a folder under the captured parent.

```bash
curl --request POST "$LIBRARY_URL/folders" --header "Authorization: Bearer $TOKEN" --header "Content-Type: application/json" --data "{\"parentFolderId\":\"$PARENT_FOLDER_ID\",\"name\":\"Images\"}"
```

### Get Folders

List direct children. Omit parentFolderId for root.

```bash
curl --request GET "$LIBRARY_URL/folders?parentFolderId=$PARENT_FOLDER_ID&page=1&limit=20&sortBy=name&sortOrder=ASC" --header "Authorization: Bearer $TOKEN"
```

### Get Folder Details

Read direct counts and recursive size.

```bash
curl --request GET "$LIBRARY_URL/folders/$FOLDER_ID" --header "Authorization: Bearer $TOKEN"
```

### Update Folder

Rename without moving stored bytes.

```bash
curl --request PATCH "$LIBRARY_URL/folders/$FOLDER_ID" --header "Authorization: Bearer $TOKEN" --header "Content-Type: application/json" --data "{\"name\":\"Assets\",\"description\":\"Campaign assets\"}"
```

### Move Folder

Move the entire subtree within the same project.

```bash
curl --request PATCH "$LIBRARY_URL/folders/$FOLDER_ID/move" --header "Authorization: Bearer $TOKEN" --header "Content-Type: application/json" --data "{\"destinationFolderId\":\"$DESTINATION_FOLDER_ID\"}"
```

### Delete Folder

Recycle active descendants in one batch.

```bash
curl --request DELETE "$LIBRARY_URL/folders/$FOLDER_ID" --header "Authorization: Bearer $TOKEN"
```

### Folder Breadcrumbs

Read the path from root.

```bash
curl --request GET "$LIBRARY_URL/folders/$FOLDER_ID/breadcrumbs" --header "Authorization: Bearer $TOKEN"
```

### Folder Tree

Read a nested tree. Optionally pass parentFolderId.

```bash
curl --request GET "$LIBRARY_URL/folders/tree?depth=5" --header "Authorization: Bearer $TOKEN"
```

## File Management

### Upload Single File

Store a private PDF at root.

```bash
curl --request POST "$LIBRARY_URL/files/upload" --header "Authorization: Bearer $TOKEN" --form "files=@./proposal.pdf"
```

### Upload Multiple Files

Repeat files for an atomic upload.

```bash
curl --request POST "$LIBRARY_URL/files/upload" --header "Authorization: Bearer $TOKEN" --form "files=@./proposal.pdf" --form "files=@./photo.jpg" --form "folderId=$FOLDER_ID"
```

### Upload File to Folder

Choose a folder and description.

```bash
curl --request POST "$LIBRARY_URL/files/upload" --header "Authorization: Bearer $TOKEN" --form "files=@./proposal.pdf" --form "folderId=$FOLDER_ID" --form "description=Proposal"
```

### Get All Files

List active files across the project.

```bash
curl --request GET "$LIBRARY_URL/files?page=1&limit=20&sortBy=createdAt&sortOrder=DESC" --header "Authorization: Bearer $TOKEN"
```

### Get File Details

Read business metadata and checksum.

```bash
curl --request GET "$LIBRARY_URL/files/$FILE_ID" --header "Authorization: Bearer $TOKEN"
```

### Rename File

Preserve the validated extension.

```bash
curl --request PATCH "$LIBRARY_URL/files/$FILE_ID" --header "Authorization: Bearer $TOKEN" --header "Content-Type: application/json" --data "{\"name\":\"Updated.pdf\"}"
```

### Update Description

Change only the description.

```bash
curl --request PATCH "$LIBRARY_URL/files/$FILE_ID" --header "Authorization: Bearer $TOKEN" --header "Content-Type: application/json" --data "{\"description\":\"Final draft\"}"
```

### Move File

Change logical folder membership.

```bash
curl --request PATCH "$LIBRARY_URL/files/$FILE_ID/move" --header "Authorization: Bearer $TOKEN" --header "Content-Type: application/json" --data "{\"destinationFolderId\":\"$DESTINATION_FOLDER_ID\"}"
```

### Replace File

Replace bytes using the same extension.

```bash
curl --request PUT "$LIBRARY_URL/files/$FILE_ID/replace" --header "Authorization: Bearer $TOKEN" --form "file=@./updated.pdf"
```

### Preview File

Stream an allowed inline format. Use Save Response to File. The preview and download examples assume a PDF.

```bash
curl --request GET "$LIBRARY_URL/files/$FILE_ID/preview" --header "Authorization: Bearer $TOKEN" --output preview.pdf
```

### Download File

Stream the original attachment. Use Save Response to File. The preview and download examples assume a PDF.

```bash
curl --request GET "$LIBRARY_URL/files/$FILE_ID/download" --header "Authorization: Bearer $TOKEN" --output download.pdf
```

### Delete File

Recycle this file.

```bash
curl --request DELETE "$LIBRARY_URL/files/$FILE_ID" --header "Authorization: Bearer $TOKEN"
```

## Document Library

### Combined Listing

Page through folders first, then files.

```bash
curl --request GET "$LIBRARY_URL?folderId=$FOLDER_ID&page=1&limit=20" --header "Authorization: Bearer $TOKEN"
```

### Search Documents

Search names and descriptions across the project.

```bash
curl --request GET "$LIBRARY_URL/search?search=proposal&type=ALL&page=1&limit=20" --header "Authorization: Bearer $TOKEN"
```

### Storage Summary

Count active items and separate trash bytes.

```bash
curl --request GET "$LIBRARY_URL/summary" --header "Authorization: Bearer $TOKEN"
```

### File Configuration

Read effective byte limits, categories and extensions.

```bash
curl --request GET "$LIBRARY_URL/configuration" --header "Authorization: Bearer $TOKEN"
```

### Activity History

Filter audit events by action, userId, fileId, folderId, fromDate or toDate.

```bash
curl --request GET "$LIBRARY_URL/activity?page=1&limit=20&action=FILE_UPLOADED&userId=$USER_ID" --header "Authorization: Bearer $TOKEN"
```

## Common Filters

### Images Only

Filter active files by fileType=IMAGE.

```bash
curl --request GET "$LIBRARY_URL/files?fileType=IMAGE" --header "Authorization: Bearer $TOKEN"
```

### PDF Files

Filter active files by fileType=PDF.

```bash
curl --request GET "$LIBRARY_URL/files?fileType=PDF" --header "Authorization: Bearer $TOKEN"
```

### Word Documents

Filter active files by extension=docx.

```bash
curl --request GET "$LIBRARY_URL/files?extension=docx" --header "Authorization: Bearer $TOKEN"
```

### Excel Files

Filter active files by extension=xlsx.

```bash
curl --request GET "$LIBRARY_URL/files?extension=xlsx" --header "Authorization: Bearer $TOKEN"
```

### Videos

Filter active files by fileType=VIDEO.

```bash
curl --request GET "$LIBRARY_URL/files?fileType=VIDEO" --header "Authorization: Bearer $TOKEN"
```

### Uploaded By User

Filter active files by uploadedBy={{userId}}.

```bash
curl --request GET "$LIBRARY_URL/files?uploadedBy=$USER_ID" --header "Authorization: Bearer $TOKEN"
```

### Date Range

Filter active files by fromDate={{fromDate}}&toDate={{toDate}}.

```bash
curl --request GET "$LIBRARY_URL/files?fromDate=$FROM_DATE&toDate=$TO_DATE" --header "Authorization: Bearer $TOKEN"
```

## Recycle Bin

### Get Deleted Records

List deletion roots only.

```bash
curl --request GET "$LIBRARY_URL/trash?page=1&limit=20&type=ALL" --header "Authorization: Bearer $TOKEN"
```

### Restore File

Restore selected deletion roots and matching descendants.

```bash
curl --request PATCH "$LIBRARY_URL/trash/restore" --header "Authorization: Bearer $TOKEN" --header "Content-Type: application/json" --data "{\"fileIds\":[\"$FILE_ID\"]}"
```

### Restore Folder

Restore selected deletion roots and matching descendants.

```bash
curl --request PATCH "$LIBRARY_URL/trash/restore" --header "Authorization: Bearer $TOKEN" --header "Content-Type: application/json" --data "{\"folderIds\":[\"$FOLDER_ID\"]}"
```

### Restore Multiple Records

Restore selected deletion roots and matching descendants.

```bash
curl --request PATCH "$LIBRARY_URL/trash/restore" --header "Authorization: Bearer $TOKEN" --header "Content-Type: application/json" --data "{\"fileIds\":[\"$FILE_ID\"],\"folderIds\":[\"$FOLDER_ID\"],\"destinationFolderId\":\"$DESTINATION_FOLDER_ID\"}"
```

### Permanently Delete File

Super Admin only. Irreversibly purge selected trash.

```bash
curl --request DELETE "$LIBRARY_URL/trash/permanent" --header "Authorization: Bearer $TOKEN" --header "Content-Type: application/json" --data "{\"fileIds\":[\"$FILE_ID\"]}"
```

### Permanently Delete Folder

Super Admin only. Irreversibly purge selected trash.

```bash
curl --request DELETE "$LIBRARY_URL/trash/permanent" --header "Authorization: Bearer $TOKEN" --header "Content-Type: application/json" --data "{\"folderIds\":[\"$FOLDER_ID\"]}"
```

## Bulk Operations

### Bulk Move

Move selected files in a transaction.

```bash
curl --request PATCH "$LIBRARY_URL/bulk/move" --header "Authorization: Bearer $TOKEN" --header "Content-Type: application/json" --data "{\"fileIds\":[\"$FILE_ID\",\"$SECOND_FILE_ID\"],\"destinationFolderId\":\"$DESTINATION_FOLDER_ID\"}"
```

### Bulk Delete

Recycle selected files independently.

```bash
curl --request DELETE "$LIBRARY_URL/bulk/delete" --header "Authorization: Bearer $TOKEN" --header "Content-Type: application/json" --data "{\"fileIds\":[\"$FILE_ID\",\"$SECOND_FILE_ID\"]}"
```

### Download ZIP

Stream a ZIP of selected files. Use Save Response to File. The preview and download examples assume a PDF.

```bash
curl --request POST "$LIBRARY_URL/bulk/download" --header "Authorization: Bearer $TOKEN" --header "Content-Type: application/json" --data "{\"fileIds\":[\"$FILE_ID\",\"$SECOND_FILE_ID\"]}" --output documents.zip
```
