# Bulk work, Trash and transfers

Confirm the scope of any ambiguous batch. Only perform specifically authorized removals. Distinguish moving to Trash from irreversible deletion. Check for linked records before proceeding. Never cascade to extra deletions to clear a conflict.

- `POST /ideas/bulk/edit` with `targets` of 1–100 distinct `{id,revision}` pairs and one `action`. For `add_tags` or `remove_tags` send `tagIds`. For `status`, `priority` or `favorite` send the corresponding field, optionally a `note` for status. `POST /ideas/bulk/trash` and `POST /ideas/bulk/restore` take just `targets`. Inspect each result in input order. Report partial successes and retry only unresolved targets.
- `DELETE I` moves an Idea to Trash. `GET /ideas?trashed=true` lists Trash. `POST I/restore` restores the same ID. Only a trashed Idea can be purged via `DELETE I/permanent?confirm=permanent`. Permanent removal of other records uses `DELETE {collection}/{id}?confirm=permanent` with the record's revision. Removing a competitor deletes its entire assessment from that Idea. Removing a relationship deletes just the link.

## Export and import

Version 2 JSON and ZIP exports include competitors inside each Idea. Older version 1 exports are accepted. Only competitors attached to an Idea carry over.

- `POST /exports` with `format` and optional `ideaIds`. Use `markdown` for exactly one Idea, `csv` for tabular data, `json` for portable records without file bytes, `zip` for the **whole library** including files. Never silently widen a selection to a full export. Exports can include Trash and historical actor names. Save privately to an authorized destination.
- `POST /imports` multipart with `file` and `format` of `json`, `csv` or `zip` (128 MiB input, 256 MiB expanded ZIP). CSV needs `title`, optionally `id`, `summary`, `status`, `priority` and `favorite`. An absent ID creates a new Idea. Preview first. Report invalid, missing, existing and conflicting rows. A preview request alone does not authorize commit.
- To commit with the same token within 30 minutes, `POST /imports/{id}/commit` with `resolutions` containing one `{key,action}` per conflict (`skip`, `update` or `copy`), or `[]` if none. Re-preview after expiry or destination changes. Report created, updated and skipped counts.
