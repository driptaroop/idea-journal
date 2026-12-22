# Research and findings

Start with the question the user needs answered. Check prior evidence and open tasks. Look for counterexamples and explain limitations. Separate observations, calculations and hypotheses. Cite sources you actually inspected or identify them as user-supplied. Keep conflicting evidence in separate findings. Update an existing finding when correcting it, and add a new one for an independent observation.

## Choose the topic that answers the question

`topic` on a finding is **free text**. Reuse an existing spelling when it fits. Otherwise use these exact UI suggestions so the topic filter groups related work. Choose one primary topic per finding. A custom label is allowed, for example `Data residency`. Omit the field for genuinely uncategorized material.

| Area | Finding labels and when to use them |
| --- | --- |
| Validation | `Evidence of demand` for behavior such as signups or purchases, `User feedback` for what people say, `Pain point validation` for frequency, severity or workarounds |
| Market | `Market size` for addressable populations, `Search demand` for keyword interest, `Trends` for change over time, `Timing` for why now |
| Business | `Pitch` for the value proposition, `Pricing` for price points, `Monetization` for who pays and how, `Revenue potential` for modeled income, `Operating costs` for running expenses |
| Execution | `Technical feasibility` for proof or constraints, `Required skills` for expertise, `Estimated effort` for time and work, `Dependencies` for prerequisites |
| Strategy | `Go to market` for the first customers and launch plan, `Distribution` for channels, `Defensibility` for durable advantages |
| Personal | `Motivation` for reasons to build, `Learning opportunities` for growth, `Personal fit` for fit with time, interests and strengths |
| Open source | `Licensing` for license considerations, `Community adoption` for contributors and usage, `Maintenance burden` for ongoing support |

For example, separate a waitlist result under `Evidence of demand` from a conversion scenario under `Revenue potential`. Show the formula and assumptions behind the scenario. A launch experiment belongs under `Go to market`. Put a proposed experiment that still needs doing on the checklist when requested.

## Save and revise evidence

`POST I/findings` requires Markdown `content`. Optional fields are `title`, `topic`, `observedOn`, `assessment`, `pinned`, `metrics`, `sources` and `sectionId`. Use the actual observation date if known. See the [example finding](../assets/finding.json). Never save sample evidence.

- A source needs at least one of `name`, `url` or `quote`. Use exact quotations. A metric needs `label`, numeric `value` and `unit`. Optional fields are `period`, three-letter uppercase `currency`, `asOf` and a single `source`. Compare like units, geographies and periods.
- Use `supports` or `contradicts` relative to the claim being tested, `inconclusive` for insufficient evidence and `neutral` for background. Omit for unassessed. Pin key evidence with `pinned:true` when requested.
- `GET I/findings` filters by `assessment`, `pinned` and `sectionId`. Filter topics locally using `finding.topic` or the linked section's name. `PATCH I/findings/{id}` with the finding revision. Use `null` to clear a title, topic, assessment, observation date or section link.

## Section and template compatibility

For existing section-based material, preserve its association. Only use a `sectionId` from this Idea. Ordinary findings need no section or template. For explicit API work, `I/sections` and `/templates` accept `name`, `topic` and optional `content`. Here use the label lowercased with spaces replaced by underscores (e.g. `go_to_market`) or `custom`. Sections also take `metrics` and an optional `templateId` at creation. `POST I/sections/{id}/apply-template` with `templateId` and `templateRevision` appends matching template content using the section revision. Later template edits do not propagate.
