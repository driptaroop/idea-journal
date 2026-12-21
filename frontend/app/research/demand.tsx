import { useResume } from "../drafts";
import { useState } from "react";
import { ChartNoAxesColumn, Plus, Pencil } from "lucide-react";
import {
  api,
  newKey,
  result,
  type Model,
  type Idea,
  type Source,
} from "../api";
import {
  Action,
  Citation,
  Field,
  Remove,
  Sheet,
  editIdea,
  params,
  removeParams,
  text,
  type Close,
} from "./shared";

type Observation = Model["Observation"];
export function Measurement({
  idea,
  item,
  close,
}: Close & { idea: Idea; item?: Observation }) {
  const resume = useResume();
  const [key] = useState(resume?.extra.key ?? newKey);
  const [primary, set] = useState(
    resume?.extra.primary ?? (!item && !idea.primaryDemand),
  );
  const [record, setRecord] = useState(item);
  const source = item?.source as Source | undefined;
  return (
    <Sheet
      draft={{ kind: "observations", idea, item, extra: { key, primary } }}
      title={item ? "Edit observation" : "New observation"}
      close={close}
      label="Save observation"
      save={async (f) => {
        const url = text(f, "url");
        const body = {
          keyword: text(f, "keyword"),
          geography: text(f, "geography"),
          observedOn: text(f, "observedOn"),
          monthlySearches: Number(f.get("monthlySearches")),
          yearlyGrowthPercent: text(f, "growth")
            ? Number(f.get("growth"))
            : undefined,
          source: url ? { ...source, url } : undefined,
        };
        const updated = record
          ? await result(
              api.PATCH("/ideas/{ideaId}/demand/{id}", {
                params: params(idea.id, record),
                body,
              }),
            )
          : await result(
              api.POST("/ideas/{ideaId}/demand", {
                params: { path: { ideaId: idea.id }, header: key },
                body,
              }),
            );
        setRecord(updated);
        if (primary) {
          const fresh = await result(
            api.GET("/ideas/{ideaId}", {
              params: { path: { ideaId: idea.id } },
            }),
          );
          if (
            JSON.stringify(fresh.primaryDemand) !==
            JSON.stringify(idea.primaryDemand)
          )
            throw Error(
              "Observation saved. The primary keyword changed. Check it before choosing a new one.",
            );
          await editIdea(fresh, {
            primaryDemand: { keyword: body.keyword, geography: body.geography },
          });
        }
      }}
    >
      <Field
        label="Keyword"
        name="keyword"
        required
        initial={item?.keyword ?? idea.primaryDemand?.keyword}
      />
      <Field
        label="Geography"
        name="geography"
        required
        initial={item?.geography ?? idea.primaryDemand?.geography}
      />
      <Field
        label="Observation date"
        name="observedOn"
        type="date"
        required
        initial={item?.observedOn}
      />
      <label>
        Monthly searches
        <input
          name="monthlySearches"
          type="number"
          required
          min={0}
          step={1}
          defaultValue={item?.monthlySearches}
        />
      </label>
      <Field
        label="Yearly growth (%)"
        name="growth"
        type="number"
        initial={item?.yearlyGrowthPercent}
        required={item?.yearlyGrowthPercent !== undefined}
      />
      <Field
        label="Source URL"
        name="url"
        type="url"
        initial={source?.url}
        required={!!source?.url}
      />
      <label>
        <input
          type="checkbox"
          checked={primary}
          onChange={(e) => set(e.target.checked)}
        />
        Use this keyword and geography in the Library
      </label>
    </Sheet>
  );
}

export function Demand({ idea }: { idea: Idea }) {
  const [edit, set] = useState<Observation | null>();
  const pair = idea.primaryDemand;
  return (
    <div className="research-columns">
      <section>
        <div className="section-head">
          <h2>
            <ChartNoAxesColumn />
            Search demand
          </h2>
          <button className="primary" onClick={() => set(null)}>
            <Plus />
            Add observation
          </button>
        </div>
        {!idea.observations.length && (
          <p className="quiet">
            Record monthly search volume for a keyword in one geography. Add
            another observation to track changes over time.
          </p>
        )}
        {idea.observations
          .slice()
          .reverse()
          .sort((a, b) => b.observedOn.localeCompare(a.observedOn))
          .map((o) => {
            const primary =
              pair &&
              pair.keyword.trim().toLowerCase() ===
                o.keyword.trim().toLowerCase() &&
              pair.geography.trim().toLowerCase() ===
                o.geography.trim().toLowerCase();
            return (
              <article className="research-item" key={o.id}>
                <div className="section-head">
                  <h3>
                    {o.keyword} · {o.geography}
                  </h3>
                  <small>{o.observedOn}</small>
                </div>
                <strong>
                  {o.monthlySearches.toLocaleString()} searches/month
                </strong>
                {o.yearlyGrowthPercent !== undefined && (
                  <span> · {o.yearlyGrowthPercent}% yearly growth</span>
                )}
                {!!o.source && <Citation source={o.source as Source} />}
                <div className="actions">
                  {primary ? (
                    <span className="pinned">Primary</span>
                  ) : (
                    <Action
                      run={() =>
                        editIdea(idea, {
                          primaryDemand: {
                            keyword: o.keyword,
                            geography: o.geography,
                          },
                        })
                      }
                    >
                      Make primary
                    </Action>
                  )}
                  <button className="subtle" onClick={() => set(o)}>
                    <Pencil />
                    Edit observation
                  </button>
                  <Remove
                    name={o.keyword + " · " + o.observedOn}
                    remove={() =>
                      result(
                        api.DELETE("/ideas/{ideaId}/demand/{id}", {
                          params: removeParams(idea.id, o),
                        }),
                      )
                    }
                  />
                </div>
              </article>
            );
          })}
      </section>
      <aside>
        <h2>Monthly searches</h2>
        {pair ? (
          <>
            <h3>
              {idea.monthlySearches?.toLocaleString() ?? "No measurement"}
            </h3>
            <p>
              {pair.keyword} · {pair.geography}
            </p>
            <Action run={() => editIdea(idea, { primaryDemand: null })}>
              Clear primary
            </Action>
          </>
        ) : (
          <p>
            The Library shows the latest observation for your primary keyword
            and geography. Other measurements stay here.
          </p>
        )}
      </aside>
      {edit !== undefined && (
        <Measurement
          item={edit ?? undefined}
          idea={idea}
          close={() => set(undefined)}
        />
      )}
    </div>
  );
}
