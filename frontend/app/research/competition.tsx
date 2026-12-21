import { useResume } from "../drafts";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Scale, Plus, Pencil, LibraryBig } from "lucide-react";
import { api, result, newKey, revision, type Idea, type Model } from "../api";
import {
  Copy,
  Field,
  Remove,
  Sheet,
  SourceFields,
  Sources,
  allPages,
  params,
  removeParams,
  sources,
  text,
  titleCase,
  type Close,
} from "./shared";

type Alternative = Model["Alternative"];
type Entry = Model["CompetitionEntry"];
const fields = ["strengths", "weaknesses", "differentiation", "notes"] as const;
function SharedFields({ item }: { item?: Alternative }) {
  return (
    <>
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
    </>
  );
}
function SharedEdit({ item, close }: Close & { item: Alternative }) {
  return (
    <Sheet
      title="Edit shared alternative"
      close={close}
      label="Save shared details"
      save={(f) =>
        result(
          api.PATCH("/alternatives/{id}", {
            params: { path: { id: item.id }, header: revision(item.revision) },
            body: {
              name: text(f, "name"),
              website: text(f, "website") || null,
              pricing: text(f, "pricing") || null,
              description: text(f, "description") || null,
            },
          }),
        )
      }
    >
      <p>These details will change for every linked idea.</p>
      <SharedFields item={item} />
    </Sheet>
  );
}
export function EntryForm({
  item,
  idea,
  available,
  close,
}: Close & { item?: Entry; idea: Idea; available: Alternative[] }) {
  const resume = useResume();
  const [id, choose] = useState(resume?.extra.alternative ?? "");
  const [key] = useState(resume?.extra.key ?? newKey);
  const [link] = useState(resume?.extra.link ?? newKey);
  return (
    <Sheet
      draft={{
        kind: "competition",
        idea,
        item,
        extra: { key, alternative: id, link },
      }}
      title={item ? "Edit assessment" : "Link alternative"}
      label={item ? "Save assessment" : "Link to idea"}
      close={close}
      save={async (f) => {
        const notes = {
          ...Object.fromEntries(fields.map((k) => [k, text(f, k)])),
          sources: sources(f),
        };
        if (item)
          return result(
            api.PATCH("/ideas/{ideaId}/competition/{id}", {
              params: params(idea.id, item),
              body: notes,
            }),
          );
        let alternativeId = id;
        if (!alternativeId) {
          const record = await result(
            api.POST("/alternatives", {
              params: { header: key },
              body: {
                name: text(f, "name"),
                website: text(f, "website") || undefined,
                description: text(f, "description"),
                pricing: text(f, "pricing"),
              },
            }),
          );
          alternativeId = record.id;
          choose(record.id);
        }
        return result(
          api.POST("/ideas/{ideaId}/competition", {
            params: { path: { ideaId: idea.id }, header: link },
            body: { ...notes, alternativeId },
          }),
        );
      }}
    >
      {item ? (
        <h3>{item.alternative.name}</h3>
      ) : (
        <>
          <label>
            Shared alternative
            <select value={id} onChange={(e) => choose(e.target.value)}>
              <option value="">Create new</option>
              {available.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name}
                </option>
              ))}
            </select>
          </label>
          {!id && <SharedFields />}
        </>
      )}
      <h3>For this idea only</h3>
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
  const library = useQuery({
    queryKey: ["alternatives"],
    queryFn: () =>
      allPages<Alternative>((page) =>
        result(
          api.GET("/alternatives", { params: { query: { page, size: 100 } } }),
        ),
      ),
  });
  const [entry, edit] = useState<Entry | null>();
  const [shared, set] = useState<Alternative>();
  const available = (library.data ?? []).filter(
    (a) => !idea.competition.some((v) => v.alternative.id === a.id),
  );
  return (
    <div className="research-columns">
      <section>
        <div className="section-head">
          <h2>
            <Scale />
            Competition
          </h2>
          <button className="primary" onClick={() => edit(null)}>
            <Plus />
            Link alternative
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
            <h3>{v.alternative.name}</h3>
            {v.alternative.website && (
              <a href={v.alternative.website} target="_blank" rel="noreferrer">
                {v.alternative.website}
              </a>
            )}
            <Copy value={v.alternative.description} />
            {v.alternative.pricing && (
              <>
                <h4>Shared pricing</h4>
                <Copy value={v.alternative.pricing} />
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
                Edit assessment
              </button>
              <Remove
                name={"link to " + v.alternative.name}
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
      </section>
      <aside>
        <h2>
          <LibraryBig />
          Shared alternatives
        </h2>
        <p>
          Pricing and descriptions are shared. Assessments belong to this idea.
        </p>
        {library.error && <p role="alert">{library.error.message}</p>}
        {library.data?.map((a) => (
          <div className="section-head research-item" key={a.id}>
            <strong>{a.name}</strong>
            <div className="actions">
              <button
                className="icon"
                aria-label={"Edit " + a.name}
                onClick={() => set(a)}
              >
                <Pencil />
              </button>
              <Remove
                name={a.name}
                remove={() =>
                  result(
                    api.DELETE("/alternatives/{id}", {
                      params: {
                        path: { id: a.id },
                        header: revision(a.revision),
                        query: { confirm: "permanent" },
                      },
                    }),
                  )
                }
              />
            </div>
          </div>
        ))}
      </aside>
      {entry !== undefined && (
        <EntryForm
          item={entry ?? undefined}
          available={available}
          idea={idea}
          close={() => edit(undefined)}
        />
      )}
      {shared && <SharedEdit item={shared} close={() => set(undefined)} />}
    </div>
  );
}
