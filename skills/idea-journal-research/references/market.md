# Demand and competition

- **Measured searches.** `POST I/demand` with `keyword`, `geography`, `observedOn`, nonnegative integer `monthlySearches` and, if available, `yearlyGrowthPercent` and a single `source`. Zero means measured zero. Leave unknown volume unrecorded. `GET I/demand` filters by keyword and geography. Keep dated observations for trends. Correct mistakes via `PATCH I/demand/{id}`.
- **Displayed volume.** When asked to feature a series, `PATCH I` with `{"primaryDemand":{"keyword":"trail notes","geography":"Germany"}}` matching an observation. Only the latest matching observation supplies the library's monthly volume. Appending a measurement alone does not select it. Clear the selection with `null`.

## Competitors

Each Idea owns its competition entries. A product, service, manual process or workaround can be evaluated independently for several Ideas.

- Check `GET I/competition` or the Idea’s `competition` array for a matching name and website. Keep the assessment specific to this Idea and cite verifiable claims.
- Create an entry in one `POST I/competition` with `name` and any relevant `website`, `description`, `pricing`, `strengths`, `weaknesses`, `differentiation`, `notes` and `sources`. Keep the Idea’s own proposed pricing in its findings.
- Edit via `PATCH I/competition/{id}` with the entry’s quoted revision. Use `null` to clear the website, description or pricing. A change here never updates another Idea. Deleting the entry removes its details and assessment from this Idea.
- To compare two Ideas in the same journal, use [relationships and comparison](planning.md).
