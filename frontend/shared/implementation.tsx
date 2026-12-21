import { useState } from "react";
import {
  CalendarDays,
  CodeXml,
  Flag,
  Globe,
  Layers,
  ListChecks,
  Pencil,
  Route,
  Target,
  ArrowUpRight,
} from "lucide-react";
type Implementation = Partial<
  Record<
    | "milestone"
    | "targetDate"
    | "scope"
    | "approach"
    | "dependencies"
    | "acceptance"
    | "repository"
    | "liveUrl",
    string
  >
>;

const fields = [
  {
    key: "scope",
    label: "First release",
    hint: "What will ship, and what can wait?",
    Icon: Target,
  },
  {
    key: "approach",
    label: "Technical approach",
    hint: "Stack, architecture and key decisions",
    Icon: Layers,
  },
  {
    key: "acceptance",
    label: "Success criteria",
    hint: "How will you verify the result?",
    Icon: ListChecks,
  },
  {
    key: "dependencies",
    label: "Dependencies and blockers",
    hint: "What needs to be in place first?",
    Icon: Route,
  },
] as const;
const links = [
  { key: "repository", label: "Repository", Icon: CodeXml },
  { key: "liveUrl", label: "Live project", Icon: Globe },
] as const;

function webAddress(value: string) {
  try {
    const url = new URL(value);
    if (["http:", "https:"].includes(url.protocol)) return url;
  } catch {
    /* The editor explains the URL requirement. */
  }
}

export function ImplementationTab<
  Idea extends { implementation?: Implementation },
>({
  idea,
  save,
}: {
  idea: Idea;
  save: (base: Idea, plan: Implementation) => string | void | Promise<void>;
}) {
  const plan = idea.implementation ?? {};
  const [base, edit] = useState<Idea>();
  const [saving, busy] = useState(false);
  const [error, setError] = useState("");
  const empty = !Object.keys(plan).length;
  if (base)
    return (
      <form
        className="implementation stack"
        onSubmit={async (e) => {
          e.preventDefault();
          const values: Implementation = {};
          for (const [key, value] of new FormData(e.currentTarget)) {
            const text = String(value).trim();
            if (text) values[key as keyof Implementation] = text;
          }
          for (const { key, label } of links) {
            if (values[key] && !webAddress(values[key])) {
              setError(label + " needs an HTTP or HTTPS address.");
              return;
            }
          }
          busy(true);
          try {
            const failure = await save(base, values);
            if (failure) return setError(failure);
            setError("");
            edit(undefined);
          } catch (err) {
            setError(
              err instanceof Error ? err.message : "Could not save your plan.",
            );
          } finally {
            busy(false);
          }
        }}
      >
        <h2>Implementation plan</h2>
        <div className="plan-row">
          <label>
            Next milestone
            <input
              name="milestone"
              maxLength={240}
              placeholder="e.g. Private beta"
              defaultValue={plan.milestone}
            />
          </label>
          <label>
            Target date
            <input
              type="date"
              name="targetDate"
              defaultValue={plan.targetDate}
            />
          </label>
        </div>
        {fields.map(({ key, label, hint }) => (
          <label key={key}>
            {label}
            <textarea
              name={key}
              rows={2}
              placeholder={hint}
              defaultValue={plan[key]}
            />
          </label>
        ))}
        <div className="plan-row">
          {links.map(({ key, label }) => (
            <label key={key}>
              {label}
              <input
                type="url"
                name={key}
                placeholder="https://"
                defaultValue={plan[key]}
              />
            </label>
          ))}
        </div>
        {error && <span role="alert">{error}</span>}
        <div className="between">
          <button
            disabled={saving}
            type="button"
            className="subtle"
            onClick={() => {
              setError("");
              edit(undefined);
            }}
          >
            Cancel
          </button>
          <button disabled={saving} className="primary">
            Save implementation
          </button>
        </div>
      </form>
    );
  return (
    <section className="implementation">
      <div className="between">
        <h2>Implementation plan</h2>
        {!empty && (
          <button className="outlined" onClick={() => edit(idea)}>
            <Pencil />
            Edit plan
          </button>
        )}
      </div>
      {empty ? (
        <>
          <p>
            Define the first release, how you’ll build it and how you’ll know it
            works.
          </p>
          <button className="primary" onClick={() => edit(idea)}>
            <Pencil />
            Add plan
          </button>
        </>
      ) : (
        <>
          {(plan.milestone || plan.targetDate) && (
            <div className="milestone">
              {plan.milestone && (
                <div>
                  <small>Next milestone</small>
                  <strong>
                    <Flag />
                    {plan.milestone}
                  </strong>
                </div>
              )}
              {plan.targetDate && (
                <div>
                  <small>Target date</small>
                  <strong>
                    <CalendarDays />
                    <time dateTime={plan.targetDate}>
                      {new Date(
                        plan.targetDate + "T12:00:00",
                      ).toLocaleDateString(undefined, { dateStyle: "medium" })}
                    </time>
                  </strong>
                </div>
              )}
            </div>
          )}
          {fields.map(
            ({ key, label, Icon }) =>
              plan[key] && (
                <section key={key}>
                  <h3>
                    <Icon />
                    {label}
                  </h3>
                  <p>{plan[key]}</p>
                </section>
              ),
          )}
          <div className="plan-links">
            {links.map(({ key, label, Icon }) => {
              const url = plan[key] && webAddress(plan[key]);
              return (
                url && (
                  <a
                    key={key}
                    href={url.href}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    <Icon />
                    {label}
                    <ArrowUpRight />
                  </a>
                )
              );
            })}
          </div>
        </>
      )}
    </section>
  );
}
