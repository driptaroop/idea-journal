import { useEffect, useState, type ReactNode } from "react";
import {
  Link,
  useCanGoBack,
  useRouter,
  useSearch,
} from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { Pin, X, ArrowLeft, Scale, Star } from "lucide-react";
import { Glyph } from "../shared/idea-icons";
import {
  api,
  result,
  useTags,
  type Idea,
  type Model,
  type Source,
} from "./api";
import { StatusForm, labels, detailFields } from "./editor";
import { dimensions, scores, useSelection } from "./selection";
import { Copy, Sources, Citation } from "./research/shared";
import "./research/research.css";

type Finding = Model["Finding"];
function primary(idea: Idea, side: Finding["assessment"]) {
  const matches = idea.findings.filter((f) => f.assessment === side);
  const pins = matches.filter((f) => f.pinned);
  return pins.length ? pins : matches.slice(0, 1);
}
function evidence(idea: Idea, findings: Finding[]) {
  return findings.map((f) => (
    <div key={f.id} className={"finding-copy " + f.assessment}>
      <small>
        {f.pinned && <Pin />} {f.assessment || "Finding"} {f.observedOn}
      </small>
      {f.title && <strong>{f.title}</strong>}
      <Copy value={f.content} />
      <Sources items={f.sources} />
      {idea.attachments
        .filter((a) => a.findingId === f.id)
        .map((a) => (
          <a
            key={a.id}
            href={
              a.url ||
              "/api/v1/ideas/" + idea.id + "/attachments/" + a.id + "/content"
            }
            target="_blank"
            rel="noreferrer"
          >
            {a.caption || a.filename || a.url}
          </a>
        ))}
    </div>
  ));
}
const reasons = ["whyBuild", "risks", "whyNotBuild"] as const;
const missing = (
  <span aria-label="Not recorded" className="quiet">
    —
  </span>
);
function Matrix({
  ideas,
  remove,
}: {
  ideas: Idea[];
  remove: (id: string) => void;
}) {
  const tags = useTags();
  const [stacked, stack] = useState(true);
  const [decision, decide] = useState<Idea>();
  const [showEmpty, setShowEmpty] = useState(false);
  function row(name: string, cell: (idea: Idea) => ReactNode) {
    const cells = ideas.map((idea) => {
      const content = cell(idea);
      return content == null ||
        content === false ||
        content === "" ||
        (Array.isArray(content) && !content.length)
        ? missing
        : content;
    });
    return { name, cells, empty: cells.every((c) => c === missing) };
  }
  const rows = [
    ...reasons.map((k) => row(labels[k], (i) => i[k] && <Copy value={i[k]} />)),
    row("Supports", (i) => evidence(i, primary(i, "supports"))),
    row("Contradicts", (i) => evidence(i, primary(i, "contradicts"))),
    row("More evidence", (i) => {
      const shown = [...primary(i, "supports"), ...primary(i, "contradicts")];
      const more = i.findings.filter((f) => !shown.includes(f));
      return more.length ? (
        <details>
          <summary>
            {more.length} more {more.length === 1 ? "finding" : "findings"}
          </summary>
          {evidence(i, more)}
        </details>
      ) : null;
    }),
    row("Original sources", (i) =>
      i.sources?.length ? <Sources items={i.sources} /> : null,
    ),
    ...scores.map((k) =>
      row(dimensions[k], (i) =>
        i.scores?.[k] != null ? (
          <span className="rating">{i.scores[k]} / 5</span>
        ) : null,
      ),
    ),
    row("Monthly searches", (i) => i.monthlySearches?.toLocaleString()),
    row(
      "Search focus",
      (i) =>
        i.primaryDemand &&
        [i.primaryDemand.keyword, i.primaryDemand.geography].join(" · "),
    ),
    row("Research metrics", (i) =>
      [
        ...i.sections,
        ...i.findings.map((f) => ({
          ...f,
          name: f.title || f.topic || "Finding",
        })),
      ].flatMap(
        (s) =>
          s.metrics?.map((m, index) => (
            <div key={s.id + index}>
              <strong>
                {s.name} · {m.label}
              </strong>
              <p>
                {m.value.toLocaleString()} {m.currency} {m.unit} {m.period}{" "}
                {m.asOf}
              </p>
              {!!m.source && <Citation source={m.source as Source} />}
            </div>
          )) || [],
      ),
    ),
    row("Competition", (i) =>
      i.competition.map((c) => (
        <div key={c.id}>
          <strong>{c.alternative.name}</strong>
          <Copy value={c.alternative.pricing} />
          <Copy value={c.differentiation} />
          <details>
            <summary>Assessment</summary>
            {(["strengths", "weaknesses", "notes"] as const).map(
              (k) =>
                c[k] && (
                  <div key={k}>
                    <b>{k}</b>
                    <Copy value={c[k]} />
                  </div>
                ),
            )}
            <Sources items={c.sources} />
          </details>
        </div>
      )),
    ),
    row("Summary", (i) => i.summary),
    row(
      "Priority",
      (i) =>
        (i.favorite || i.priority) && (
          <>
            {i.favorite && <Star />} {i.priority || missing}
          </>
        ),
    ),
    row("Purpose", (i) => i.purpose?.join(", ")),
    row("Tags", (i) =>
      tags.data
        ?.filter((t) => i.tagIds.includes(t.id))
        .map((t) => t.name)
        .join(", "),
    ),
    row("Review date", (i) => i.reviewDate),
    ...detailFields
      .filter((k) => !reasons.some((r) => r === k))
      .map((k) => row(labels[k], (i) => i[k] && <Copy value={i[k]} />)),
    row("Mockups", (i) =>
      i.attachments
        .filter((a) => a.mockup)
        .map((a) => (
          <a
            key={a.id}
            href={"/api/v1/ideas/" + i.id + "/attachments/" + a.id + "/content"}
          >
            <img
              loading="lazy"
              src={
                "/api/v1/ideas/" + i.id + "/attachments/" + a.id + "/content"
              }
              alt={a.caption || a.filename || "Mockup"}
            />
          </a>
        )),
    ),
  ];
  const emptyCount = rows.filter((r) => r.empty).length;
  const visible = showEmpty ? rows : rows.filter((r) => !r.empty);
  return (
    <>
      <div className="matrix-tools">
        <label>
          Jump to{" "}
          <select
            aria-label="Comparison field"
            defaultValue=""
            onChange={(e) => {
              const row = Array.from(
                document.querySelectorAll(".idea-matrix tbody tr"),
              ).find(
                (r) => r.querySelector("th")?.textContent === e.target.value,
              );
              row?.scrollIntoView({ block: "start" });
              e.target.value = "";
            }}
          >
            <option value="" disabled>
              Comparison field
            </option>
            {visible.map(({ name }) => (
              <option key={name}>{name}</option>
            ))}
          </select>
        </label>
        <button className="link mobile-matrix" onClick={() => stack(!stack)}>
          {stacked ? "Side by side" : "Stack fields"}
        </button>
        {emptyCount > 0 && (
          <button
            className="link"
            aria-pressed={showEmpty}
            onClick={() => setShowEmpty(!showEmpty)}
          >
            {showEmpty ? "Hide" : "Show"} empty fields ({emptyCount})
          </button>
        )}
      </div>
      <div
        className={"compare-scroll " + (stacked ? "stack-fields" : "")}
        role="region"
        aria-label="Idea comparison"
        tabIndex={0}
      >
        <table
          className="idea-matrix"
          style={{ "--columns": ideas.length } as React.CSSProperties}
        >
          <thead>
            <tr>
              <th>Ideas</th>
              {ideas.map((i) => (
                <th key={i.id} scope="col">
                  <div className="idea-col">
                    <Link to="/ideas/$ideaId" params={{ ideaId: i.id }}>
                      <Glyph idea={i} />
                      <span>{i.title}</span>
                    </Link>
                    <button
                      aria-label={"Remove " + i.title + " from comparison"}
                      onClick={() => remove(i.id)}
                    >
                      <X />
                    </button>
                  </div>
                  <button className="link decide" onClick={() => decide(i)}>
                    {i.status} · Decide
                  </button>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {visible.map(({ name, cells }) => (
              <tr key={name}>
                <th scope="row">{name}</th>
                {ideas.map((idea, index) => (
                  <td key={idea.id} data-title={idea.title}>
                    {cells[index]}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {decision && (
        <StatusForm idea={decision} close={() => decide(undefined)} />
      )}
    </>
  );
}
export default function Comparison() {
  const { ids } = useSearch({ from: "/compare" });
  const router = useRouter();
  const back = useCanGoBack();
  const { set, pick } = useSelection();

  const { data, error } = useQuery({
    queryKey: ["compare", ids],
    enabled: !!ids,
    queryFn: () =>
      result(api.GET("/ideas/compare", { params: { query: { ids: ids! } } })),
  });
  useEffect(() => {
    if (data) set(data);
  }, [data, set]);
  function leave() {
    if (back) router.history.back();
    else void router.navigate({ to: "/browse", replace: true });
  }
  function select(next: string[]) {
    set(data?.filter((i) => next.includes(i.id)) ?? []);
    if (next.length < 2) leave();
    else
      void router.navigate({
        to: "/compare",
        search: { ids: next },
        replace: true,
      });
  }
  return (
    <main className="live-page comparison">
      <button className="link" onClick={leave}>
        <ArrowLeft /> {back ? "Back" : "Library"}
      </button>
      <div className="live-heading">
        <h1>
          <Scale /> Compare ideas
        </h1>
        <button className="link" onClick={pick}>
          Choose ideas
        </button>
        <button className="subtle" onClick={() => select([])}>
          <X /> Clear selection
        </button>
      </div>
      {!ids || error ? (
        <p role="alert">
          {error?.message || "Choose two to four different ideas in Browse."}
        </p>
      ) : data ? (
        <Matrix
          ideas={data}
          remove={(id) => select(ids.filter((i) => i !== id))}
        />
      ) : (
        <p>Loading ideas…</p>
      )}
    </main>
  );
}
