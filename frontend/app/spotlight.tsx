import { useEffect, useRef, useState } from "react";
import { Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import {
  CalendarCheck,
  History,
  ChevronLeft,
  ChevronRight,
  Pause,
  Play,
} from "lucide-react";
import { Glyph } from "../shared/idea-icons";
import {
  api,
  result,
  useIdeas,
  type Filters,
  type Summary,
  type Source,
} from "./api";

function Highlight({ item, due }: { item: Summary; due: boolean }) {
  const detail = useQuery({
    queryKey: ["idea", item.id],
    enabled: !due,
    queryFn: () =>
      result(
        api.GET("/ideas/{ideaId}", { params: { path: { ideaId: item.id } } }),
      ),
  });
  const pin = detail.data?.findings.find((f) => f.pinned);
  const source = item.sources?.[0] as Source | undefined;
  const decision = useQuery({
    queryKey: ["history", item.id, "latest"],
    enabled: due,
    queryFn: () =>
      result(
        api.GET("/ideas/{ideaId}/history", {
          params: { path: { ideaId: item.id }, query: { size: 1 } },
        }),
      ),
  });
  const today = new Date();
  const sameDay =
    item.reviewDate ===
    new Date(today.getTime() - today.getTimezoneOffset() * 60000)
      .toISOString()
      .slice(0, 10);
  const text = due
    ? decision.data?.items[0]?.note || item.summary
    : pin?.title ||
      pin?.content ||
      source?.quote ||
      source?.name ||
      source?.url ||
      item.summary;
  return (
    <Link to="/ideas/$ideaId" params={{ ideaId: item.id }} className="live-row">
      <Glyph idea={item} />
      <span>
        <strong>{item.title}</strong>
        <small>
          {due
            ? sameDay
              ? "Review today"
              : "Overdue · " +
                new Date(item.reviewDate + "T00:00:00").toLocaleDateString()
            : Math.floor(
                (Date.now() - Date.parse(item.lastWorkedAt)) / 86400000,
              ) + " days ago"}{" "}
          · {item.status}
        </small>
        <small>{text || "Just a title so far"}</small>
      </span>
    </Link>
  );
}
function Rotation({
  query,
  total,
  due,
}: {
  query: Filters;
  total: number;
  due: boolean;
}) {
  const [index, set] = useState(() => Math.floor(Math.random() * total));
  const [paused, pause] = useState(
    () => matchMedia("(prefers-reduced-motion: reduce)").matches,
  );
  const area = useRef<HTMLDivElement>(null);
  const { data, error } = useIdeas({
    ...query,
    page: Math.floor(index / 30) + 1,
    size: 30,
  });
  const item = data?.items[index % 30];
  useEffect(() => {
    if (paused || total < 2 || !item) return;
    const timer = setInterval(() => {
      if (
        document.hidden ||
        area.current?.matches(":hover,:focus-within") ||
        document.querySelector('[role="dialog"],[role="menu"]')
      )
        return;
      set((n) => (n + 1) % total);
    }, 12000);
    return () => clearInterval(timer);
  }, [paused, total, item]);
  const step = (delta: number) => {
    pause(true);
    set((n) => (n + delta + total) % total);
  };
  return (
    <div ref={area}>
      {error ? (
        <p role="alert">{error.message}</p>
      ) : item ? (
        <Highlight item={item} due={due} />
      ) : (
        <p>Loading…</p>
      )}
      {total > 1 && (
        <div className="rotate-tools">
          <span>
            {index + 1} of {total}
          </span>
          <button aria-label="Previous idea" onClick={() => step(-1)}>
            <ChevronLeft />
          </button>
          <button
            aria-label={paused ? "Resume rotation" : "Pause rotation"}
            onClick={() => pause(!paused)}
          >
            {paused ? <Play /> : <Pause />}
          </button>
          <button aria-label="Next idea" onClick={() => step(1)}>
            <ChevronRight />
          </button>
        </div>
      )}
    </div>
  );
}
export function Spotlight({ due = false }: { due?: boolean }) {
  const [days, choose] = useState(
    () => Number(localStorage.getItem("idea-journal-remember-days")) || 30,
  );
  const query: Filters = due
    ? { reviewDue: true }
    : {
        status: ["initial", "exploring", "shortlisted"],
        untouchedDays: days,
        hasReviewDate: false,
      };
  const { data, error } = useIdeas({ ...query, page: 1, size: 30 });
  const title = due ? "Due for review" : "Do you remember?";
  return (
    <section className={due ? "due" : "remember"} aria-label={title}>
      <h2>
        {due ? <CalendarCheck /> : <History />}
        {title}
      </h2>
      {error ? (
        <p role="alert">{error.message}</p>
      ) : !data ? (
        <p>Loading…</p>
      ) : data.total ? (
        <Rotation
          key={days + "-" + data.total}
          query={query}
          total={data.total}
          due={due}
        />
      ) : (
        <p className="quiet">
          {due
            ? "No reviews due. Set a date in Edit idea."
            : "No unscheduled ideas have been idle this long."}
        </p>
      )}
      {due && !!data?.total && (
        <Link className="link" to="/browse" search={{ reviewDue: true }}>
          All {data.total} reviews <ChevronRight />
        </Link>
      )}
      {!due && (
        <div className="rotate-tools">
          <select
            aria-label="Inactivity period"
            value={days}
            onChange={(e) => {
              choose(Number(e.target.value));
              localStorage.setItem("idea-journal-remember-days", e.target.value);
            }}
          >
            {[7, 14, 30, 60, 90, 180, 365].map((n) => (
              <option key={n} value={n}>
                {n}+ days ago
              </option>
            ))}
          </select>
        </div>
      )}
    </section>
  );
}
