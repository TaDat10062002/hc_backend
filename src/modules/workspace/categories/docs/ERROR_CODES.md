# Category error codes

| Code | HTTP | Meaning |
|---|---|---|
| `CATEGORY_INVALID_PAGINATION` | 400 | `page` or `items_per_page` is out of range |
| `CATEGORY_NOT_FOUND` | 404 | Unknown ID, another tenant's ID, or a deleted category where a live one is required |
| `CATEGORY_STATUS_NOT_ALLOWED` | 409 | Updating a category that is in the trash |
| `CATEGORY_NAME_ALREADY_EXISTS` | 409 | A live category of the tenant has this name (case-insensitive) |
| `CATEGORY_SLUG_ALREADY_EXISTS` | 409 | A live category of the tenant has this slug |
| `CATEGORY_NAME_OR_SLUG_ALREADY_EXISTS` | 409 | A unique index rejected a concurrent write |

Invalid bodies and queries return the common `Validation failed` response.
