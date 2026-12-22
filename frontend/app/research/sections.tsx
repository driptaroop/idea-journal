import { useResume } from "../drafts";
import { useState } from "react";
import { Plus, Pencil, X } from "lucide-react";
import { randomUUID } from "../../shared/uuid";
import {
  api,
  result,
  newKey,
  type Idea,
  type Model,
  type Source,
} from "../api";
import {
  Citation,
  Copy,
  Field,
  Remove,
  Rich,
  Sheet,
  params,
  removeParams,
  titleCase,
  text,
  type Close,
} from "./shared";

const groups = {
  Validation: ["evidence_of_demand", "user_feedback", "pain_point_validation"],
  Market: ["market_size", "search_demand", "trends", "timing"],
  Business: [
    "pitch",
    "pricing",
    "monetization",
    "revenue_potential",
    "operating_costs",
  ],
  Execution: [
    "technical_feasibility",
    "required_skills",
    "estimated_effort",
    "dependencies",
  ],
  Strategy: ["go_to_market", "distribution", "defensibility"],
  Personal: ["motivation", "learning_opportunities", "personal_fit"],
  "Open source": ["licensing", "community_adoption", "maintenance_burden"],
  Other: ["custom"],
} satisfies Record<string, Model["Topic"][]>;
type Section = Model["Section"];

export const topics = Object.values(groups)
  .flat()
  .filter((t) => t !== "custom")
  .map(titleCase);
type Metric = Model["Metric"];
const blank = () => ({
  id: randomUUID(),
  metric: undefined as Metric | undefined,
});

export function useMetrics(item?: { metrics?: Metric[] }) {
  const resume = useResume();
  const [rows, set] = useState<ReturnType<typeof blank>[]>(
    () =>
      resume?.extra.metrics ??
      item?.metrics?.map((metric) => ({ ...blank(), metric })) ??
      [],
  );

  function read(f: FormData) {
    return rows.map(({ id, metric }) => {
      const get = (k: string) => text(f, id + k) || undefined;
      const url = get("url");
      const citation = metric?.source as Source | undefined;
      return {
        label: text(f, id + "label"),
        value: Number(text(f, id + "value")),
        unit: text(f, id + "unit"),
        period: get("period"),
        asOf: get("date"),
        currency: get("currency")?.toUpperCase(),
        source:
          url || citation?.name || citation?.quote
            ? { ...citation, url }
            : undefined,
      };
    });
  }
  const fields = (
    <div className="finding-metrics">
      {rows.map(({ id, metric }) => (
        <fieldset className="research-fields inset" key={id}>
          <legend>Metric</legend>
          <Field
            label="Label"
            name={id + "label"}
            initial={metric?.label}
            required
          />
          <div className="form-pair">
            <Field
              label="Value"
              name={id + "value"}
              initial={metric?.value}
              required
              type="number"
            />
            <Field
              label="Unit"
              name={id + "unit"}
              initial={metric?.unit}
              required
            />
          </div>
          <div className="form-pair">
            <Field
              label="Period"
              name={id + "period"}
              initial={metric?.period}
            />
            <Field
              label="Currency"
              name={id + "currency"}
              initial={metric?.currency}
              placeholder="USD"
            />
          </div>
          <Field
            label="As of"
            name={id + "date"}
            type="date"
            initial={metric?.asOf}
          />
          <Field
            label="Source URL"
            name={id + "url"}
            type="url"
            initial={(metric?.source as Source)?.url}
          />
          <button
            type="button"
            className="link"
            onClick={() => set(rows.filter((v) => v.id !== id))}
          >
            <X />
            Remove metric
          </button>
        </fieldset>
      ))}
      <button
        type="button"
        className="subtle"
        onClick={() => set([...rows, blank()])}
      >
        <Plus />
        Add metric
      </button>
    </div>
  );
  return { rows, read, fields };
}

export function Metrics({ metrics }: { metrics?: Metric[] }) {
  return (
    <>
      {metrics?.map((m, j) => (
        <div className="metric" key={j}>
          <strong>
            {m.label} · {m.value.toLocaleString()} {m.currency} {m.unit}
          </strong>
          <small>{[m.period, m.asOf].filter(Boolean).join(" · ")}</small>
          {!!m.source && <Citation source={m.source as Source} />}
        </div>
      ))}
    </>
  );
}

// Older records can own text and measurements as well as links to other findings.
// Edit them in place so their IDs, revisions and linked evidence remain intact.
export function SectionForm({
  idea,
  item,
  close,
}: Close & { idea: Idea; item?: Section }) {
  const resume = useResume();
  const [key] = useState(resume?.extra.key ?? newKey);
  const topic = resume?.extra.topic ?? item?.topic ?? "custom";
  const metrics = useMetrics(item);
  return (
    <Sheet
      title={item ? "Edit finding" : "New finding"}
      label="Save finding"
      close={close}
      draft={{
        kind: "sections",
        idea,
        item,
        extra: { key, topic, metrics: metrics.rows },
      }}
      save={async (form) => {
        const body = {
          name: text(form, "name") || titleCase(topic),
          content: text(form, "content"),
          metrics: metrics.read(form),
        };
        if (item)
          return result(
            api.PATCH("/ideas/{ideaId}/sections/{id}", {
              params: params(idea.id, item),
              body,
            }),
          );
        return result(
          api.POST("/ideas/{ideaId}/sections", {
            params: { path: { ideaId: idea.id }, header: key },
            body: { ...body, topic },
          }),
        );
      }}
    >
      <Field
        label="Title"
        name="name"
        initial={item?.name}
        placeholder={titleCase(topic)}
        required={topic === "custom"}
      />
      <Rich value={item?.content} label="Finding" />
      {metrics.fields}
    </Sheet>
  );
}
export function ExistingNote({ item, idea }: { item: Section; idea: Idea }) {
  const [editing, edit] = useState(false);
  const linked = idea.findings.filter((f) => f.sectionId === item.id).length;
  return (
    <article className="evidence neutral" id={"finding-" + item.id}>
      <div className="actions">
        <span className="assessment Neutral">{titleCase(item.topic)}</span>
      </div>
      <h3>{item.name}</h3>
      <Copy value={item.content} />
      <Metrics metrics={item.metrics} />
      <div className="section-head">
        <small>
          {linked
            ? linked + " linked " + (linked === 1 ? "finding" : "findings")
            : ""}
        </small>
        <div className="actions">
          <button className="subtle" onClick={() => edit(true)}>
            <Pencil />
            Edit finding
          </button>
          {!linked && (
            <Remove
              name={item.name}
              remove={() =>
                result(
                  api.DELETE("/ideas/{ideaId}/sections/{id}", {
                    params: removeParams(idea.id, item),
                  }),
                )
              }
            />
          )}
        </div>
      </div>
      {editing && (
        <SectionForm item={item} idea={idea} close={() => edit(false)} />
      )}
    </article>
  );
}
