import { useState, useEffect, useRef, type ReactNode } from "react";
import { ActivityChart, StatusChart } from "./charts";
import {
  Activity,
  NotebookPen,
  CalendarDays,
  ArrowRight,
  CalendarCheck,
  ChevronRight,
  ChevronLeft,
  Pause,
  Play,
  History,
  Star,
  LibraryBig,
  BookOpen,
  Clock3,
} from "lucide-react";
import {
  type Idea,
  countNew,
  day,
  editTime,
  workTime,
  reviewLabel,
  calendarDate,
} from "./data";
import { Glyph } from "./idea-icons";
import { Status } from "./art";
import type { Workspace } from "./workspace";

function age(ms: number) {
  const hours = Math.floor(ms / 3600000);
  if (hours < 1) return "Just now";
  if (hours < 24) return hours + "h ago";
  return Math.floor(hours / 24) === 1
    ? "Yesterday"
    : Math.floor(hours / 24) + " days ago";
}

const rotationInterval = 12_000;

function Spotlight({
  items,
  kind,
  now,
  open,
  children,
}: {
  items: Idea[];
  kind: "due" | "remember";
  now: number;
  open: (idea: Idea) => void;
  children: ReactNode;
}) {
  const count = items.length;
  const [index, setIndex] = useState(() => Math.floor(Math.random() * count));
  const [paused, setPaused] = useState(false);
  const card = useRef<HTMLButtonElement>(null);
  const current = items[index];
  const due = kind === "due";
  const title = due ? "Due for review" : "Do you remember?";
  useEffect(() => {
    if (paused || count < 2) return;
    const timer = window.setInterval(() => {
      if (
        document.hidden ||
        document.querySelector('[role="dialog"], [role="menu"]') ||
        card.current?.matches(":hover, :focus")
      )
        return;
      setIndex((n) => (n + 1) % count);
    }, rotationInterval);
    return () => window.clearInterval(timer);
  }, [count, paused]);
  function step(direction: number) {
    setPaused(true);
    setIndex((n) => (n + direction + count) % count);
  }
  return (
    <section className={kind} aria-label={title}>
      <h2>
        {due ? <CalendarCheck /> : <History />}
        {title}
      </h2>
      {current ? (
        <button ref={card} className="spotlight" onClick={() => open(current)}>
          <Glyph idea={current} />
          <span className="home-copy" aria-live={paused ? "polite" : "off"}>
            <small>
              {due && current.review ? (
                <time dateTime={current.review}>
                  {reviewLabel(current.review, calendarDate())}
                </time>
              ) : (
                age(now - workTime(current))
              )}{" "}
              · {current.status}
            </small>
            <strong>{current.title}</strong>
            <span>
              {due
                ? current.note || current.summary
                : current.findings.find((f) => f.pin)?.title ||
                  current.source ||
                  current.summary ||
                  current.note ||
                  "Just a title so far"}
            </span>
          </span>
          <ChevronRight />
        </button>
      ) : (
        <p>No open ideas have been idle this long.</p>
      )}
      <div className="spotlight-actions">
        {children}
        {count > 1 && (
          <div className="cycle">
            <span>
              {index + 1} of {count}
            </span>
            <button aria-label="Previous idea" onClick={() => step(-1)}>
              <ChevronLeft />
            </button>
            <button
              aria-label={paused ? "Resume rotation" : "Pause rotation"}
              onClick={() => setPaused(!paused)}
            >
              {paused ? <Play /> : <Pause />}
            </button>
            <button aria-label="Next idea" onClick={() => step(1)}>
              <ChevronRight />
            </button>
          </div>
        )}
      </div>
    </section>
  );
}

export function Home({ w }: { w: Workspace }) {
  const now = Date.now();
  const recent = [...w.ideas].sort((a, b) => workTime(b) - workTime(a));
  const edits = recent
    .map((item) => ({
      item,
      count: item.log.filter((l) => (editTime(l) ?? 0) > now - 30 * day).length,
    }))
    .filter((row) => row.count)
    .sort((a, b) => b.count - a.count)
    .slice(0, 3);
  const due = w.groups["Review due"];
  const forgotten = recent.filter(
    (i) =>
      !i.review &&
      ["Initial", "Exploring", "Shortlisted"].includes(i.status) &&
      now - workTime(i) >= w.inactivity * day,
  );
  const shortlist = recent.filter((i) => i.status === "Shortlisted");
  const changes = w.changed
    .map((item) => ({ item, latest: item.log.find((l) => l.unseen)! }))
    .sort((a, b) => (editTime(b.latest) ?? 0) - (editTime(a.latest) ?? 0));
  if (!recent.length)
    return (
      <div className="home-page">
        <div className="empty">
          <BookOpen />
          <h1>Start your library</h1>
          <p>Save a title, a link or a quotation to start your first idea.</p>
          <button className="primary" onClick={w.quick}>
            Capture your first idea
          </button>
        </div>
        {(w.trash.length > 0 || Object.keys(w.archive).length > 0) && (
          <div className="home-grid">
            <ActivityChart w={w} now={now} />
          </div>
        )}
      </div>
    );
  return (
    <div className="home-page">
      <div className="home-head">
        <span>
          <CalendarDays />
          {new Date(now).toLocaleDateString("en-US", {
            weekday: "long",
            month: "long",
            day: "numeric",
          })}
        </span>
        <div className="shortcuts">
          <button onClick={() => w.browse(false)}>
            <LibraryBig />
            All ideas <span>{recent.length}</span>
          </button>
          <button onClick={() => w.browse(false, { group: "Favorites" })}>
            <Star />
            Favorites <span>{w.groups.Favorites.length}</span>
          </button>
          {shortlist.length >= 2 && (
            <button
              onClick={() => {
                if (shortlist.length > 4)
                  return w.browse(false, { status: "Shortlisted" });
                const ids = shortlist.map((i) => i.id);
                w.select(ids);
                w.go({ page: "compare" }, ids);
              }}
            >
              {shortlist.length > 4 ? "View shortlist" : "Compare shortlist"}
            </button>
          )}
        </div>
      </div>
      <div className="home-grid">
        <div className="home-column">
          <section className="home-catch">
            <div className="between">
              <h1>{changes.length ? "Catch up" : "All caught up"}</h1>
              {!!changes.length && (
                <button className="link" onClick={() => w.browse(true)}>
                  View changes <ArrowRight />
                </button>
              )}
            </div>
            {changes.length ? (
              <p>
                {w.updates} new {w.updates === 1 ? "edit" : "edits"} across{" "}
                {changes.length} {changes.length === 1 ? "idea" : "ideas"}
              </p>
            ) : (
              <p>No unread agent edits.</p>
            )}
            {changes.slice(0, 3).map(({ item, latest }) => (
              <button
                key={item.id}
                className="home-item"
                data-update={item.id}
                onClick={() => w.open(item)}
              >
                <Glyph idea={item} />
                <span className="home-copy">
                  <strong>{item.title}</strong>
                  <span>
                    {latest.text}
                    {countNew(item) > 1 && <b> +{countNew(item) - 1} more</b>}
                  </span>
                  <small>
                    {latest.by} ·{" "}
                    {latest.workedAt ? age(now - latest.workedAt) : latest.when}
                  </small>
                </span>
                <ChevronRight />
              </button>
            ))}
          </section>
          <ActivityChart w={w} now={now} />
          <section className="recent">
            <h2>
              <NotebookPen />
              Recently worked on
            </h2>
            {recent.slice(0, 4).map((i) => (
              <button key={i.id} onClick={() => w.open(i)}>
                <Glyph idea={i} />
                <span className="home-copy">
                  <strong>{i.title}</strong>
                  {(i.summary || i.source || i.note) && (
                    <span>{i.summary || i.source || i.note}</span>
                  )}
                </span>
                <span className="recent-meta">
                  <Status i={i} />
                  <small>{age(now - workTime(i))}</small>
                </span>
              </button>
            ))}
          </section>
        </div>
        <div className="home-column">
          {!!due.length && (
            <Spotlight
              kind="due"
              items={due}
              now={now}
              open={w.open}
              key={due.map((i) => i.id).join(",")}
            >
              {due.length > 1 && (
                <button
                  className="link"
                  onClick={() => w.browse(false, { group: "Review due" })}
                >
                  All {due.length} reviews <ArrowRight />
                </button>
              )}
            </Spotlight>
          )}
          <Spotlight
            kind="remember"
            items={forgotten}
            now={now}
            open={w.open}
            key={forgotten.map((i) => i.id).join(",")}
          >
            <label>
              Untouched for{" "}
              <select
                aria-label="Inactivity period"
                value={w.inactivity}
                onChange={(e) => w.setInactivity(Number(e.target.value))}
              >
                {[7, 30, 60, 90].map((n) => (
                  <option key={n} value={n}>
                    {n}+ days
                  </option>
                ))}
              </select>
            </label>
          </Spotlight>
          <StatusChart w={w} />
          {!!edits.length && (
            <section className="active-ideas">
              <h2>
                <Activity />
                Most active
              </h2>
              <p>Content edits in the last 30 days</p>
              {edits.map(({ item, count }) => (
                <button key={item.id} onClick={() => w.open(item)}>
                  <Glyph idea={item} />
                  <span>{item.title}</span>
                  <b>
                    {count} {count === 1 ? "edit" : "edits"}
                  </b>
                </button>
              ))}
            </section>
          )}
        </div>
      </div>
    </div>
  );
}

export function About() {
  return (
    <article className="about-page">
      <h1>About Idea Journal</h1>
      <p>
        A private place to keep ideas, gather evidence and decide what to build.
      </p>
      <section>
        <h2>
          <BookOpen />
          Using Idea Journal
        </h2>
        <p>
          Save a link, a quotation or just a title with <b>New idea</b>. Home
          highlights new research and reminders. Open an idea to mark its
          updates as read.
        </p>
        <p>
          In <b>Browse</b>, switch to Library to search, drag ideas into order
          or select two to four for comparison. Use <b>Filters</b> to narrow the
          list by group, status or tags. Open <b>Trash</b> beside Changes to
          restore deleted ideas.
        </p>
        <p>
          Press <kbd>N</kbd> to capture an idea or <kbd>/</kbd> in Browse to
          search.
        </p>
      </section>
      <section>
        <h2>
          <Clock3 />
          About this prototype
        </h2>
        <p>
          This M0 preview of Idea Journal uses fictional examples.
          Ideas, drafts, ordering and images stay in this browser on this
          device. A copied link needs access to the same library.
        </p>
        <p>
          This preview simulates agent edits. Sign-in and cross-device sync will
          come with the server.
        </p>
      </section>
    </article>
  );
}
