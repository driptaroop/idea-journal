# Idea Journal API

[openapi.yaml](openapi.yaml) is the authoritative OpenAPI 3.1.0 document. Paths are relative to `/api/v1`. Change this contract before implementing an API change. Keep request examples in [examples](examples/), route definitions in [paths](paths/), models in [schemas](schemas/) and shared query parameters and headers in [parameters](parameters/).

## Browse the API

Run `npm run prototype` from the repository root after installing the npm dependencies. Open [Swagger UI](http://127.0.0.1:5173/api/) or go directly to [Capture an Idea](http://127.0.0.1:5173/api/#/ideas/createIdea). Filter by tag or path, expand an operation and select a request example. The [bundled JSON document](http://127.0.0.1:5173/api/openapi.json) is also available for download.

The viewer loads local assets and disables the external validator and request execution. Refresh to see changes to the YAML files during development. The static build includes the same viewer and a snapshot of the bundled document in `build/prototype/api/`.

## M0 checks

Use Go 1.27, Node.js 24 or newer and uv. Run `npm ci` once from a fresh checkout. From the repository root, run the following checks.

```sh
uv run api-spec/check.py
npm run contract:types
npm run contract:go
```

- The first check validates the split document, resolves the JSON request examples against their schemas and loads every operation with Schemathesis. uv manages Python dependencies for this check only.
- The second generates and type-checks TypeScript declarations in `build/contract/client.d.ts`.
- The third uses the viewer's bundler and the `oapi-codegen` tool pinned in [go.mod](../backend/go.mod). It generates Go models, Chi routes and strict server interfaces, compares the registered method and path pairs with the contract, and sends PATCH requests through Chi to check review date handling. A Go-only name override distinguishes a search match from the `If-Match` header.

Run `npm run contract:go` before the first `go test ./...` in `backend/` and after any contract change. The bundled generator input in `build/contract/` and generated `backend/internal/api/contract.gen.go` are disposable. Edit the split contract or [generator configuration](../backend/oapi-codegen.yaml) and regenerate them.

## Live checks

After `npm run build`, run `npm run contract:live` from the repository root. [The live check](check_live.py) starts the built executable on an ephemeral loopback port with a temporary database. Schemathesis validates successful responses and selected error cases against the split source contract. The [transfer checks](check_transfer.py) move data between independent installations and verify links and file contents. The complete `npm test` command also runs the Go and browser tests.

The [local API reference](http://127.0.0.1:8080/api/) describes all 78 operations. The live checks exercise all 78 in M6, including [research and file workflows](check_research.py), [evaluation and discovery](check_evaluation.py), [agent workflows](check_agents.py) and [resilience and transfers](check_resilience.py).

| Area | Implemented operations |
| --- | --- |
| Owner | `getSetup`, `createOwner`, `login`, `getSession`, `logout` |
| Ideas | `listIdeas`, `createIdea`, `getIdea`, `editIdea`, `moveIdea`, `changeStatus`, `listDecisions` |
| Trash | `trashIdea`, `restoreIdea`, `purgeIdea` |
| Bulk actions | `bulkEdit`, `bulkTrash`, `bulkRestore` |
| Portability | `exportData`, `previewImport`, `commitImport` |
| Tags | `listTags`, `createTag`, `getTag`, `updateTag`, `mergeTags`, `deleteTag` |
| Discovery | `randomIdea`, `compareIdeas` |
| Saved views | `listViews`, `createView`, `getView`, `updateView`, `deleteView` |
| Relationships | `listRelationships`, `createRelationship`, `getRelationship`, `deleteRelationship` |
| Agent access | `listTokens`, `issueToken`, `revokeToken` |
| History and catch-up | `listActivity`, `getActivitySummary`, `listUpdates`, `acknowledgeUpdates` |
| Templates | `listTemplates`, `createTemplate`, `getTemplate`, `updateTemplate`, `deleteTemplate` |
| Sections | `listSections`, `createSection`, `getSection`, `updateSection`, `deleteSection`, `applyTemplate` |
| Findings | `listFindings`, `createFinding`, `getFinding`, `updateFinding`, `deleteFinding` |
| Search demand | `listObservations`, `createObservation`, `getObservation`, `updateObservation`, `deleteObservation` |
| Competition | `listCompetition`, `createCompetitionEntry`, `getCompetitionEntry`, `updateCompetitionEntry`, `deleteCompetitionEntry` |
| Files and links | `listAttachments`, `uploadAttachment`, `addLink`, `getAttachment`, `editAttachment`, `removeAttachment`, `downloadFile` |

## Agent access and history

Owners use a browser session with CSRF protection. Agents send `Authorization: Bearer <secret>`. The server enforces each operation’s `x-agent-permissions-any-of` list. Operations without agent grants are owner-only. Read, append and write are independent. See the [companion API reference](../skills/idea-journal-research/references/api.md) for request conventions.

Only issuance reveals a token secret. A lost secret requires revocation and replacement. Revocation uses the token’s quoted revision in `If-Match`. Last use does not advance this revision.

Use `GET /updates` for the owner’s grouped unread edits or `GET /ideas?unseen=true` to apply Library filters. Only acknowledge the opened Idea through its displayed `latestActivityId`. This preserves later edits without changing the Idea revision. Use `GET /activity?ideaId=...` for a single Idea’s history or omit the filter for the full log. The summary accepts 7 or 14 days and an IANA time zone.

## Resilience and portability

- Use `POST /ideas/bulk/edit`, `/ideas/bulk/trash` or `/ideas/bulk/restore` with an idempotency key and up to 100 distinct targets. Each target carries its own ID and revision. The response follows input order and returns either a new revision or a problem for each target. Successful writes survive another target’s stale revision.
- Use `POST /exports` with `format` set to `zip`, `json`, `csv` or `markdown`. ZIP always covers the entire installation's library. Markdown requires exactly one ID in `ideaIds`. Selected JSON exports keep only relevant shared records and links between selected Ideas.
- A version 2 [portable library](schemas/transfer.yaml) contains ordered Ideas with their own competitors, tags, templates, views and activity history with decisions. Version 1 JSON and ZIP imports use the competitor details embedded in each Idea. Unlinked catalog entries have no destination. ZIP stores this as `library.json` alongside `files/{attachmentId}`. JSON omits file bytes. Rows referencing missing uploads are flagged. Use ZIP to transfer those rows.
- CSV requires a `title` header. Optional columns are `id`, `summary`, `status`, `priority` and `favorite`. An omitted ID creates a new Idea. Updates preserve fields absent from the file. Quote fields containing commas or newlines using standard CSV quoting.
- Send one multipart `file` and a `format` of `json`, `csv` or `zip` to `POST /imports`. Imports accept up to 128 MiB, expanded ZIP content up to 256 MiB and individual uploads up to 32 MiB. A preview is bound to the owner or issuing agent token for 30 minutes. Creating another preview clears expired payloads. A successful commit removes its staged file.
- Review each preview row. Invalid, missing-reference and unchanged rows are skipped. Send `POST /imports/{id}/commit` with `resolutions` containing a `key` and one `action` of `skip`, `update` or `copy` per conflict. Supply an empty list if there are no conflicts. Use a distinct idempotency key for preview and commit. A changed destination or expired preview requires a fresh preview.
- Agent permissions for deletion, permanent deletion, export and import are independent. See [the operation declarations](paths/transfer.yaml) for exact grants.

## Competition

Create a competitor with one `POST /ideas/{ideaId}/competition`. Include `name` and optional `website`, `pricing`, `description`, `strengths`, `weaknesses`, `differentiation`, `notes` and `sources`. These fields are returned directly on each entry. PATCH or delete using the entry ID and its own revision. Changes affect only this Idea.

This replaces the shared catalog and the two-step linking flow. Clients using `/alternatives` or `alternativeId` must switch to the Idea-specific endpoints. The separate `alternative_to` relationship still connects two Ideas.

## Evaluation and discovery

- Send `{"scores":{"interest":5,"effort":null}}` to `editIdea` with the Idea revision. This sets interest, removes effort and preserves the other four scores. Missing scores sort last in either direction and never match numeric bounds.
- Save the list query without pagination in `filters` and row density in `display.compact`. Use the latest saved view revision for edits and deletion. A tag merge updates the relevant IDs. Tag deletion removes that filter value.
- Both endpoints of a relationship expose the same record. Its `ideaId` remains the original source. Remove it from either Idea with the relationship revision and explicit confirmation.
- Use `reviewDue=true&timeZone=Asia%2FKolkata` to apply the local calendar. Without a zone the server uses UTC. For the memory widget use `hasReviewDate=false`, `untouchedDays` and the three eligible statuses.

## Workflow review

| Prototype exercise | Operations | What to preserve |
| --- | --- | --- |
| Catch up | `listUpdates`, `getIdea`, `acknowledgeUpdates` | `total` counts Ideas and `totalEdits` counts edits. A preview is read-only. On opening, send the displayed snapshot's `latestActivityId` as `through`. An edit arriving later stays unseen. |
| Capture and rename | `createIdea`, `editIdea` | Derive the title locally. Keep the original URL or quotation in `sources`. A title-only PATCH leaves sources intact. |
| Idea icons | `createIdea`, `editIdea`, `getIdea`, `listIdeas`, `listUpdates` | Use an optional `icon` from `IdeaIcon`. Send `document` to reset. An icon-only edit leaves the last work date unchanged. |
| Research checklist | `getIdea`, `editIdea` | Send the ordered `researchTasks` array with the current Idea revision in `If-Match`. Preserve task IDs across edits. On a stale revision, reconcile the local edit with the latest list before saving. |
| Implementation | `createIdea`, `getIdea`, `editIdea` | Send `implementation` as one object. Omit it to preserve the plan on an unrelated edit. Send an empty object to clear it. |
| Trash | `trashIdea`, `listIdeas`, `restoreIdea`, `purgeIdea` | List only trashed Ideas with `GET /ideas?trashed=true`. Restore preserves the ID. Permanent deletion requires the Idea to be in Trash, `confirm=permanent` and the current revision. |
| Home charts | `getActivitySummary` | Request `GET /activity/summary?days=14&timeZone=Asia%2FKolkata`. Count a deletion on moving to Trash. Keep the event through restore or purge, and omit trashed Ideas from the current status distribution. |
| Account | `getSession`, `logout` | Display the session username. Log out with `DELETE /session` and the session’s CSRF token. |
| Tag suggestions | `listTags`, `createTag` | Use `GET /tags?q=rust&size=5`. Filter before pagination, prioritize exact matches and prefixes, and omit already selected tags in the editor. Reuse an existing tag’s ID when the casing differs. |
| Search and filter | `listIdeas`, `listTags` | Match excerpts identify fields. Repeat `tag` for selected UUIDs, set `tagMatch` to `all` or `any` and repeat `excludeTag` for exclusions. |
| Home | `listIdeas`, `listUpdates` | Read unseen changes and reviews due separately. Sort recent work by `lastWorkedAt` and activity by `edits30d`, both descending. Filter older Ideas by `untouchedDays`. |
| Reorder the Library | `listIdeas`, `moveIdea` | Read the Library with `sort=manual&order=asc`. Use the page’s quoted `orderRevision` in `If-Match` and submit the adjacent Idea ID and placement. On a stale move, reload the order. |
| Attach evidence to a finding | `createFinding`, `uploadAttachment`, `listAttachments`, `editAttachment`, `downloadFile`, `removeAttachment` | For a new finding, save it first. POST each file to `/ideas/{ideaId}/attachments` as multipart data with `file`, `findingId`, an optional `caption` and `mockup=false`. Give each upload a distinct idempotency key and reuse it for retries. GET the same path with `?findingId={findingId}` to list that finding’s files. |
| Manage mockups | `uploadAttachment`, `downloadFile`, `removeAttachment` | Send one multipart upload per image with `mockup=true`. After explicit confirmation, delete the chosen attachment with `confirm=permanent` and its revision in `If-Match`. |
| Revise evidence | `createFinding`, `getFinding`, `updateFinding` | Keep draft text locally. On a stale revision, retrieve the current finding before reconciling. Saving a separate finding preserves both versions. |
| Compare | `compareIdeas`, `updateFinding` | Repeat `ids` for two to four distinct Ideas in display order. Use pinned findings or the latest finding independently for each side. Missing monthly searches and 0 are distinct. |
| Schedule a review | `editIdea`, `listIdeas`, `changeStatus` | Send a calendar date in `reviewDate` for any status, omit it to preserve the date or send `null` to clear it. Use `reviewDue=true` to include today and overdue reviews. |
| Review a decision | `changeStatus`, `listDecisions`, `listActivity` | Status changes retain their notes. Acknowledging an update leaves status and review dates alone. |

## Request conventions

Owner sessions use the `idea_journal_session` cookie and a CSRF token for authenticated writes. A named agent uses a bearer token. Each agent operation lists its accepted permissions under `x-agent-permissions-any-of`. An explicit session-only security requirement excludes agents. The `delete` permission moves Ideas to Trash. Irreversible removals require `permanent_delete` and explicit confirmation.

Reuse the same `Idempotency-Key` after a timeout for the same creation request. A new capture gets a new key even when the title matches. Send the quoted current revision in `If-Match` where required. Responses with status 412 identify stale writes. Retain the draft until the server confirms the save.
