import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { Link2, ChartNoAxesColumn, Plus, Pencil, Unlink } from "lucide-react";
import { Glyph } from "../../shared/idea-icons";
import {
  api,
  result,
  newKey,
  type Idea,
  type Model,
  type Summary,
} from "../api";
import { dimensions, scores, IdeaPicker, SelectIdea } from "../selection";
import { editIdea, Sheet, removeParams, type Close } from "./shared";

type Edge = Model["Relationship"];
const kinds = {
  related_to: ["Related to", "Related to"],
  depends_on: ["Depends on", "Required by"],
  alternative_to: ["Alternative to", "Alternative to"],
  inspired_by: ["Inspired by", "Inspired"],
  duplicate_of: ["Duplicate of", "Has duplicate"],
};
function AddLink({ idea, close }: Close & { idea: Idea }) {
  const [key] = useState(newKey);
  const [target, set] = useState<Summary>();
  return (
    <Sheet
      title="Link ideas"
      close={close}
      label="Add link"
      save={async (form) => {
        if (!target) throw new Error("Choose an idea to link.");
        return result(
          api.POST("/ideas/{ideaId}/relationships", {
            params: { path: { ideaId: idea.id }, header: key },
            body: {
              targetId: target.id,
              kind: form.get("kind") as Edge["kind"],
            },
          }),
        );
      }}
    >
      <strong>{idea.title}</strong>
      <label>
        Relationship
        <select name="kind">
          {Object.entries(kinds).map(([k, [name]]) => (
            <option key={k} value={k}>
              {name}
            </option>
          ))}
        </select>
      </label>
      {target ? (
        <div className="between">
          <strong>{target.title}</strong>
          <button type="button" className="link" onClick={() => set(undefined)}>
            Change
          </button>
        </div>
      ) : (
        <IdeaPicker exclude={idea.id} selected={[]} onPick={set} />
      )}
    </Sheet>
  );
}
function Connection({ idea, edge }: { idea: Idea; edge: Edge }) {
  const outgoing = edge.ideaId === idea.id;
  const ideaId = outgoing ? edge.targetId : edge.ideaId;
  const [remove, show] = useState(false);
  const { data, error } = useQuery({
    queryKey: ["idea", ideaId],
    queryFn: () =>
      result(api.GET("/ideas/{ideaId}", { params: { path: { ideaId } } })),
  });
  return (
    <div className="edge">
      <small>{kinds[edge.kind][outgoing ? 0 : 1]}</small>
      {error && <p role="alert">{error.message}</p>}
      {data && (
        <div className="idea-col">
          <SelectIdea item={data} />
          <Link to="/ideas/$ideaId" params={{ ideaId }}>
            <Glyph idea={data} />
            {data.title}
          </Link>
          <button
            aria-label={"Unlink " + data.title}
            onClick={() => show(true)}
          >
            <Unlink />
          </button>
        </div>
      )}
      {remove && (
        <Sheet
          title="Remove link?"
          close={() => show(false)}
          label="Remove link"
          save={() =>
            result(
              api.DELETE("/ideas/{ideaId}/relationships/{id}", {
                params: removeParams(idea.id, edge),
              }),
            )
          }
        >
          <p>
            Remove the link between {idea.title} and {data?.title}? Both ideas
            will remain in the library.
          </p>
        </Sheet>
      )}
    </div>
  );
}
function Rate({ idea, close }: Close & { idea: Idea }) {
  const [original] = useState(idea);
  const [values, set] = useState<Model["Scores"]>({ ...idea.scores });
  return (
    <Sheet
      title="Score idea"
      label="Save scores"
      close={close}
      save={() => editIdea(original, { scores: values })}
    >
      <p>Rate each dimension independently. Higher effort means more work.</p>
      {scores.map((k) => (
        <fieldset className="score-control" key={k}>
          <legend>{dimensions[k]}</legend>
          {[1, 2, 3, 4, 5, null].map((v) => (
            <button
              type="button"
              key={v ?? "none"}
              aria-pressed={(values[k] ?? null) === v}
              onClick={() => set({ ...values, [k]: v })}
            >
              {v ?? "Clear"}
            </button>
          ))}
        </fieldset>
      ))}
    </Sheet>
  );
}
export function Evaluation({ idea }: { idea: Idea }) {
  const [modal, open] = useState<"score" | "link">();
  return (
    <div className="research-columns">
      <section>
        <div className="section-head">
          <h2>
            <ChartNoAxesColumn />
            Evaluation
          </h2>
          <button className="primary" onClick={() => open("score")}>
            <Pencil />
            Score idea
          </button>
        </div>
        <p className="quiet">
          1 is low, 5 is high. Leave a score blank when you’re unsure.
        </p>
        <dl className="ratings">
          {scores.map((k) => (
            <div key={k}>
              <dt>{dimensions[k]}</dt>
              <dd>
                <span className={"score-meter " + k} aria-hidden>
                  {[1, 2, 3, 4, 5].map((n) => (
                    <i key={n} data-lit={n <= (idea.scores?.[k] ?? 0)} />
                  ))}
                </span>
                {idea.scores?.[k] != null ? idea.scores[k] + " / 5" : "—"}
              </dd>
            </div>
          ))}
        </dl>
      </section>
      <aside>
        <div className="section-head">
          <h2>
            <Link2 />
            Relationships
          </h2>
          <button className="subtle" onClick={() => open("link")}>
            <Plus />
            Link ideas
          </button>
        </div>
        {idea.relationships.length ? (
          idea.relationships.map((e) => (
            <Connection key={e.id} idea={idea} edge={e} />
          ))
        ) : (
          <p className="quiet">
            Link ideas that overlap, depend on each other or offer another
            approach.
          </p>
        )}
      </aside>
      {modal === "score" && <Rate idea={idea} close={() => open(undefined)} />}
      {modal === "link" && (
        <AddLink idea={idea} close={() => open(undefined)} />
      )}
    </div>
  );
}
