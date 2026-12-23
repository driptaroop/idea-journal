import { useResume } from "../drafts";
import { useState } from "react";
import { Scale, Plus, Pencil } from "lucide-react";
import { api, result, newKey, type Idea, type Model } from "../api";
import {
  Copy,
  Field,
  Remove,
  Sheet,
  SourceFields,
  Sources,
  params,
  removeParams,
  sources,
  text,
  titleCase,
  type Close,
} from "./shared";

type Entry = Model["CompetitionEntry"];
const fields = ["strengths", "weaknesses", "differentiation", "notes"] as const;
export function EntryForm({
  item,
  idea,
  close,
}: Close & { item?: Entry; idea: Idea }) {
  const resume = useResume();
  // A pre-upgrade draft used its first key for a separate catalog request.
  const [key] = useState(resume?.extra.link ?? resume?.extra.key ?? newKey);
  return (
    <Sheet
      draft={{ kind: "competition", idea, item, extra: { key } }}
      title={item ? "Edit competitor" : "Add competitor"}
      label="Save competitor"
      close={close}
      save={async (f) => {
        const website = text(f, "website");
        const body = {
          name: text(f, "name"),
          description: text(f, "description"),
          pricing: text(f, "pricing"),
          ...Object.fromEntries(fields.map((k) => [k, text(f, k)])),
          sources: sources(f),
        };
        return item
          ? result(
              api.PATCH("/ideas/{ideaId}/competition/{id}", {
                params: params(idea.id, item),
                body: { ...body, website: website || null },
              }),
            )
          : result(
              api.POST("/ideas/{ideaId}/competition", {
                params: { path: { ideaId: idea.id }, header: key },
                body: { ...body, website: website || undefined },
              }),
            );
      }}
    >
      <Field label="Name" name="name" required initial={item?.name} />
      <Field
        label="Website"
        name="website"
        type="url"
        initial={item?.website}
      />
      <label>
        Pricing
        <textarea name="pricing" defaultValue={item?.pricing} />
      </label>
      <label>
        Description
        <textarea name="description" defaultValue={item?.description} />
      </label>
      {fields.map((k) => (
        <label key={k}>
          {titleCase(k)}
          <textarea name={k} defaultValue={item?.[k]} rows={2} />
        </label>
      ))}
      <SourceFields sources={item?.sources} />
    </Sheet>
  );
}

export function Competition({ idea }: { idea: Idea }) {
  const [entry, edit] = useState<Entry | null>();
  return (
    <section>
      <div className="section-head">
        <h2>
          <Scale />
          Competition
        </h2>
        <button className="primary" onClick={() => edit(null)}>
          <Plus />
          Add competitor
        </button>
      </div>
      {!idea.competition.length && (
        <p className="quiet">
          Compare this idea with a competing product, a manual process or a
          workaround people already use.
        </p>
      )}
      {idea.competition.map((v) => (
        <article className="research-item" key={v.id}>
          <h3>{v.name}</h3>
          {v.website && (
            <a href={v.website} target="_blank" rel="noreferrer">
              {v.website}
            </a>
          )}
          <Copy value={v.description} />
          {v.pricing && (
            <>
              <h4>Pricing</h4>
              <Copy value={v.pricing} />
            </>
          )}
          {fields.map(
            (k) =>
              v[k] && (
                <div key={k}>
                  <h4>{titleCase(k)}</h4>
                  <Copy value={v[k]} />
                </div>
              ),
          )}
          <Sources items={v.sources} />
          <div className="actions">
            <button className="subtle" onClick={() => edit(v)}>
              <Pencil />
              Edit competitor
            </button>
            <Remove
              name={v.name}
              remove={() =>
                result(
                  api.DELETE("/ideas/{ideaId}/competition/{id}", {
                    params: removeParams(idea.id, v),
                  }),
                )
              }
            />
          </div>
        </article>
      ))}
      {entry !== undefined && (
        <EntryForm
          idea={idea}
          item={entry ?? undefined}
          close={() => edit(undefined)}
        />
      )}
    </section>
  );
}
