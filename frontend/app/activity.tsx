import { useEffect, useRef, useState } from "react";
import { Link } from "@tanstack/react-router";
import { useMutation, useQuery } from "@tanstack/react-query";
import {
  Activity,
  ArrowRight,
  Bot,
  CheckCheck,
  LibraryBig,
  RefreshCw,
  UserRound,
} from "lucide-react";
import { api, result, queries, type Idea, type Model } from "./api";
import { Glyph } from "../shared/idea-icons";

export function useUpdates(page = 1, size = 10) {
  return useQuery({
    queryKey: ["updates", page, size],
    queryFn: () =>
      result(api.GET("/updates", { params: { query: { page, size } } })),
    refetchInterval: 8000,
  });
}
export function stamp(value: string) {
  return new Date(value).toLocaleString(undefined, {
    dateStyle: "medium",
    timeStyle: "short",
  });
}
function words(s: string) {
  return s.replace(/([a-z])([A-Z])/g, "$1 $2").toLowerCase();
}
export function describe(e: Model["Activity"]) {
  const fields = e.changedFields.map(words);
  return (
    e.actor.name +
    " · " +
    e.action +
    " " +
    e.resource +
    (fields.length && e.action === "updated" ? " · " + fields.join(", ") : "")
  );
}
export function FeedNav() {
  const { data } = useUpdates(1, 3);
  return (
    <nav className="idea-tabs feed-tabs" aria-label="Browse sections">
      <Link to="/browse" activeOptions={{ includeSearch: false }}>
        <LibraryBig />
        Library
      </Link>
      <Link to="/changes">
        <Bot />
        Changes{data?.total ? <span>{data.total}</span> : null}
      </Link>
    </nav>
  );
}
export function age(stamp: string) {
  const days = Math.floor((Date.now() - Date.parse(stamp)) / 86400000);
  return days < 1 ? "Today" : days === 1 ? "Yesterday" : days + " days ago";
}
export function eventTitle(e: Model["Activity"], idea?: Idea) {
  const f = idea?.findings.find((f) => f.id === e.resourceId);
  const observation = idea?.observations.find((o) => o.id === e.resourceId);
  const alternative = idea?.competition.find((c) => c.id === e.resourceId);
  const section = idea?.sections.find((s) => s.id === e.resourceId);
  return (
    f?.title ||
    f?.content.slice(0, 120) ||
    observation?.keyword ||
    alternative?.alternative.name ||
    section?.name ||
    (e.changedFields.includes("researchTasks") && e.summary) ||
    describe(e).split(" · ").slice(1).join(" · ")
  );
}
export function ChangeTitle({ group }: { group: Model["UpdateGroup"] }) {
  const { data } = useQuery({
    queryKey: ["idea", group.ideaId],
    queryFn: () =>
      result(
        api.GET("/ideas/{ideaId}", {
          params: { path: { ideaId: group.ideaId } },
        }),
      ),
  });
  const latest = group.activities[0];
  return (
    <>
      <Glyph idea={{ id: group.ideaId, icon: group.icon }} />
      <span>
        <strong>{group.title}</strong>
        <span>
          {eventTitle(latest, data)}
          {group.unseenCount > 1 && <b> +{group.unseenCount - 1} more</b>}
        </span>
        <small>
          {latest.actor.name} · {age(group.latestAt)}
        </small>
      </span>
      <ArrowRight />
    </>
  );
}
function Entry({ group }: { group: Model["UpdateGroup"] }) {
  return (
    <Link
      className="reader-entry"
      to="/ideas/$ideaId"
      params={{ ideaId: group.ideaId }}
      search={{ tab: "activity" }}
    >
      <ChangeTitle group={group} />
    </Link>
  );
}
export function counts(data: Model["UpdateGroupPage"]) {
  return (
    data.total +
    " " +
    (data.total === 1 ? "idea" : "ideas") +
    " · " +
    data.totalEdits +
    " " +
    (data.totalEdits === 1 ? "edit" : "edits")
  );
}
export function CatchUp() {
  const { data, error } = useUpdates(1, 3);
  if (error) return <p role="alert">{error.message}</p>;
  if (!data) return null;
  return (
    <section className="home-catch" aria-label="Catch up">
      <div className="feed-head">
        <h1>{data.total ? "Catch up" : "All caught up"}</h1>
        {!!data.total && <span>{counts(data)}</span>}
        <Link to="/changes">
          View changes <ArrowRight />
        </Link>
      </div>
      {data.items.map((g) => (
        <Entry key={g.ideaId} group={g} />
      ))}
    </section>
  );
}

export function Pages({
  page,
  size,
  total,
  set,
}: {
  page: number;
  size: number;
  total: number;
  set: (p: number) => void;
}) {
  useEffect(() => {
    if (page > 1 && (page - 1) * size >= total)
      set(Math.max(1, Math.ceil(total / size)));
  }, [page, size, total, set]);
  return total > size ? (
    <div className="page-actions">
      <button
        className="subtle"
        disabled={page <= 1}
        onClick={() => set(page - 1)}
      >
        Previous
      </button>
      <span>Page {page}</span>
      <button
        className="subtle"
        disabled={page * size >= total}
        onClick={() => set(page + 1)}
      >
        Next
      </button>
    </div>
  ) : null;
}
export function Event({
  event: e,
  global = false,
}: {
  event: Model["Activity"];
  global?: boolean;
}) {
  const agent = e.actor.kind === "agent";
  return (
    <div className="event-line">
      <span className={agent ? "by-agent" : "by-owner"}>
        {agent ? <Bot /> : <UserRound />}
      </span>
      <div>
        <strong>{e.actor.name}</strong> {e.action} {e.resource}
        {!!e.changedFields.length && (
          <small>{e.changedFields.map(words).join(" · ")}</small>
        )}
        {e.summary && e.changedFields.includes("researchTasks") && (
          <p>{e.summary}</p>
        )}
        {global && e.ideaId && (
          <Link
            to="/ideas/$ideaId"
            params={{ ideaId: e.ideaId }}
            search={{ tab: "activity" }}
          >
            {e.summary && !e.changedFields.includes("researchTasks")
              ? e.summary
              : "Open idea"}{" "}
            <ArrowRight />
          </Link>
        )}
      </div>
      <time dateTime={e.occurredAt}>{stamp(e.occurredAt)}</time>
    </div>
  );
}
export function Timeline({ ideaId }: { ideaId?: string }) {
  const [page, set] = useState(1);
  const { data, error, refetch } = useQuery({
    queryKey: ["timeline", ideaId, page],
    queryFn: () =>
      result(
        api.GET("/activity", { params: { query: { ideaId, page, size: 20 } } }),
      ),
    refetchInterval: 15000,
  });
  return (
    <section className="timeline">
      <div className="feed-head">
        <h2>
          <Activity />
          {ideaId ? "Idea history" : "Library history"}
        </h2>
        <button className="link" onClick={() => void refetch()}>
          <RefreshCw />
          Refresh
        </button>
      </div>
      {error ? (
        <p role="alert">{error.message}</p>
      ) : !data ? (
        <p>Loading history…</p>
      ) : (
        <>
          {!data.total && <p className="quiet">No activity yet.</p>}
          {data.items.map((e) => (
            <Event key={e.id} event={e} global={!ideaId} />
          ))}
          <Pages page={page} size={data.size} total={data.total} set={set} />
        </>
      )}
    </section>
  );
}
export function ActivityPage() {
  return (
    <main className="live-page">
      <div className="live-heading">
        <h1>Activity</h1>
      </div>
      <Link to="/browse">Back to library</Link>
      <Timeline />
    </main>
  );
}

// Only the first fresh snapshot of a visit can acknowledge edits. Focus
// refetches or a later write while this tab stays open must not move the cursor.
export function Opened({ idea, fresh }: { idea: Idea; fresh: boolean }) {
  const opened = useRef(false);
  const { mutate, error, variables } = useMutation({
    mutationFn: (through: string) =>
      result(
        api.POST("/ideas/{ideaId}/seen", {
          params: { path: { ideaId: idea.id } },
          body: { through },
        }),
      ),
    onSuccess: () => {
      for (const key of ["updates", "library"])
        void queries.invalidateQueries({ queryKey: [key] });
    },
  });
  useEffect(() => {
    if (!fresh || opened.current) return;
    opened.current = true;
    if (idea.unseen) mutate(idea.latestActivityId);
  }, [fresh, idea, mutate]);
  return error ? (
    <p role="alert">
      Could not mark edits as seen.{" "}
      <button className="link" onClick={() => mutate(variables)}>
        Retry
      </button>
    </p>
  ) : null;
}
