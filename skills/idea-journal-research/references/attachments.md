# Evidence files, links and mockups

Save a finding first to obtain its ID. `POST I/attachments` as multipart with one `file` (up to 32 MiB), optional `caption` and a distinct key per upload. Set `findingId` and `mockup=false` for finding evidence. Omit the ID for general files. For an external link use JSON `POST I/attachments/links` with `url` and optional `caption` and `findingId`.

For the gallery, upload a PNG, JPEG, GIF, WebP or AVIF with `mockup=true` and no finding ID. To feature it, `PATCH I` with `coverAttachmentId` set to that mockup's UUID, or `null` to clear. `PATCH I/attachments/{id}` can change `caption` and `mockup`. Demoting the cover clears it. List via `GET I/attachments`, optionally with `findingId`. Only uploaded files have `GET I/attachments/{id}/content`. If an upload fails after the finding saved, retry only the failed step.
