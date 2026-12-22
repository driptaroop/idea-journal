# Demand and competition

- **Measured searches.** `POST I/demand` with `keyword`, `geography`, `observedOn`, nonnegative integer `monthlySearches` and, if available, `yearlyGrowthPercent` and a single `source`. Zero means measured zero. Leave unknown volume unrecorded. `GET I/demand` filters by keyword and geography. Keep dated observations for trends. Correct mistakes via `PATCH I/demand/{id}`.
- **Displayed volume.** When asked to feature a series, `PATCH I` with `{"primaryDemand":{"keyword":"trail notes","geography":"Germany"}}` matching an observation. Only the latest matching observation supplies the library's monthly volume. Appending a measurement alone does not select it. Clear the selection with `null`.

## Shared alternatives and Idea-specific judgments

- **Shared alternatives.** Search `GET /alternatives?q=...` by name and check the website. Reuse the right ID or `POST /alternatives` with `name` and optional `website`, `description`, `pricing`. Editing shared facts via `PATCH /alternatives/{id}` affects all linked Ideas.
- **Local assessment.** `POST I/competition` with `alternativeId` plus relevant `strengths`, `weaknesses`, `differentiation`, `notes` and `sources`. Update an existing link via `PATCH I/competition/{id}` using its entry ID. Keep the Idea's own proposed pricing in its findings.
