# Browse, organize and revisit

## Find the right Idea

- For an Idea link, extract the UUID, then use the configured origin. Otherwise `GET /ideas?q=...&page=1&size=30`. URL-encode parameters, inspect `matches` and page through `items` using `total` (maximum size 100). Duplicate titles are allowed. Resolve ambiguity using sources, tags and dates or ask before writing.
- `GET I` includes the full Idea, tasks, implementation, findings, sections, observations, competition, attachments and relationships. Fetch bytes separately. Check existing work before adding similar records when read access permits.
- For catch-up, use `GET /ideas?unseen=true` and `GET /activity?since=...` with an RFC 3339 timestamp, optionally `ideaId`. Group by Idea, actor and changed fields. Fetch details for context. `GET I/history` shows status decisions and notes. Reading leaves the owner's progress intact. To reconstruct checklist activity, look for events containing `researchTasks` in `changedFields`.

## Filters and sorting

`GET /ideas` combines different filters with AND. Repeat array parameters for OR within a field, except tags. These are also the building blocks for saved views.

| Goal | Query parameters |
| --- | --- |
| Classification | `status`, `priority`, `purpose`, `favorite`, repeated `tag` UUIDs with `tagMatch=all` (default) or `any`. Repeated `excludeTag` UUIDs always win. |
| Content | `hasMockup`, `hasResearch`, `hasCompetition`, `unseen`, `hasReviewDate`, `reviewDue`, `trashed` take booleans. |
| Time | `createdFrom`, `updatedFrom`, `researchedFrom` inclusive and corresponding `createdUntil`, `updatedUntil`, `researchedUntil` exclusive, as RFC 3339 timestamps. `untouchedDays` counts from last work. |
| Numeric ranges | Append `Min` or `Max` to `monthlySearches` or any score, e.g. `impactMin=4&effortMax=2`. Bounds are inclusive and exclude missing values. |
| Order | `sort` by `manual`, `title`, `priority`, `createdAt`, `updatedAt`, `lastWorkedAt`, `edits30d`, `researchedAt`, `monthlySearches` or any score. `order=asc` or `desc`. Default is newest update first, missing values last. |

## Home and activity

- **Home.** For reviews use `reviewDue=true&timeZone=Europe%2FBerlin` with the user's IANA zone (default UTC). Includes today. For “Do you remember?” use `status=initial&status=exploring&status=shortlisted&hasReviewDate=false&untouchedDays=30`, adjusting the threshold as requested. For a surprise use `GET /ideas/random`. Sort descending by `lastWorkedAt` for recent work or `edits30d` for most active.
- **Charts.** `GET /activity/summary?days=14&timeZone=Europe%2FBerlin` accepts 7 or 14 days. Report daily creations, content edits and moves to Trash plus the current active status breakdown. Restores and purges do not erase prior deletion counts.

## Tags, views and ordering

- **Tags.** `GET /tags?q=...` before creating. Reuse case-insensitive matches. `POST /tags` takes `name` and optional `color` like `#347865`. Use the resulting UUIDs in `tagIds`. `PATCH /tags/{id}` changes the shared tag. `POST /tags/{id}/merge?confirm=permanent` uses the source revision plus `destinationId` and `destinationRevision` in the body. Merging collapses duplicates. Deleting a tag removes it everywhere.
- **Views.** List `GET /views`. `POST /views` with e.g. `{"name":"Promising","filters":{"status":["shortlisted"],"impactMin":4,"sort":"effort","order":"asc"}}`. Store repeated fields as arrays. Omit pagination and `timeZone`. Reapply the filters to `GET /ideas`. Preserve optional `display` preferences on `PATCH /views/{id}`.
- **Manual order.** Read `sort=manual&order=asc`. `PUT I/position` with `anchorId` of another active Idea and `placement` of `before` or `after`. Quote the page's `orderRevision` in `If-Match`. This changes library order even from a filtered page.
