import { DraftShelf } from "./drafts";
import { TrashAction } from "./organize";
import { Download } from "./transfer";
import {
  useNavigate,
  Link,
  useParams,
  useSearch,
} from "@tanstack/react-router";
import { useMutation, useQuery } from "@tanstack/react-query";
import {
  CatchUp,
  Timeline,
  Opened,
  useUpdates,
  eventTitle,
  stamp,
  age,
} from "./activity";
import { Charts } from "./charts";
import { Spotlight } from "./spotlight";
import { lazy, Suspense, useEffect, useRef, useState } from "react";
import {
  BookOpen,
  BriefcaseBusiness,
  GraduationCap,
  Heart,
  UsersRound,
  CodeXml,
  Link as Chain,
  ShieldAlert,
  ThumbsDown,
  Lightbulb,
  ArrowUpRight,
  Check,
  CalendarCheck,
  Circle,
  Search,
  Bookmark,
  Hammer,
  CircleCheck,
  Clock,
  XCircle,
  FlaskConical,
  ListChecks,
  Scale,
  ChartNoAxesColumn,
  Images,
  ArrowLeft,
  ArrowRight,
  Clock3,
  History,
  LibraryBig,
  Link2,
  NotebookPen,
  Pencil,
  Star,
  TrendingUp,
} from "lucide-react";
import {
  api,
  type Idea,
  revision,
  refresh,
  result,
  useIdeas,
  useTags,
  type Model,
  type Filters,
  type Summary,
  type Source,
} from "./api";
import { Glyph } from "../shared/idea-icons";
import { Editor, StatusForm, labels, detailFields } from "./editor";
import { tagTone } from "../shared/tags";

import { useSelection, SelectIdea, dimensions, scores } from "./selection";

export { validate } from "./discovery";
const date = (v: string) =>
  new Date(v.length === 10 ? v + "T00:00:00" : v).toLocaleDateString(
    undefined,
    { day: "numeric", month: "short", year: "numeric" },
  );
function Stage({ item }: { item: Summary }) {
  const Icon = {
    initial: Circle,
    exploring: Search,
    shortlisted: Bookmark,
    committed: Hammer,
    built: CircleCheck,
    shelved: Clock,
    rejected: XCircle,
  }[item.status];
  return (
    <span className={"live-stage " + item.status}>
      <Icon />
      {item.status}
    </span>
  );
}
const purposeIcons = {
  business: BriefcaseBusiness,
  community: UsersRound,
  learning: GraduationCap,
  personal: Heart,
};

function PurposeLabels({ values }: { values: Model["Purpose"][] }) {
  return (
    <ul className="idea-purposes" aria-label="Purpose">
      {values.map((purpose) => {
        const Icon = purposeIcons[purpose];
        return (
          <li key={purpose} className={purpose}>
            <Icon aria-hidden="true" />
            {purpose}
          </li>
        );
      })}
    </ul>
  );
}

function IdeaTags({ tags }: { tags: Model["Tag"][] }) {
  if (!tags.length) return null;
  return (
    <span className="idea-tags" role="list" aria-label="Tags">
      {tags.map((tag) => (
        <span
          role="listitem"
          key={tag.id}
          className={"tag-chip " + tagTone(tag.name)}
          style={
            tag.color
              ? { borderInlineStart: "4px solid " + tag.color }
              : undefined
          }
        >
          {tag.name}
        </span>
      ))}
    </span>
  );
}

export function Row({
  tags,
  item,
  sort,
  activity = false,
  choose,
  recent,
}: {
  item: Summary;
  sort?: Filters["sort"];
  tags?: Model["Tag"][];
  activity?: boolean;
  recent?: boolean;
  choose?: (id: string) => void;
}) {
  return (
    <>
      <Link
        className="live-row reader-entry"
        to="/ideas/$ideaId"
        params={{ ideaId: item.id }}
        onClick={(e) => {
          if (choose && !e.metaKey && !e.ctrlKey && !e.shiftKey) {
            e.preventDefault();
            choose(item.id);
          }
        }}
      >
        <Glyph idea={item} />
        <span>
          <strong>
            {item.title}
            {item.favorite && <Star className="gold" />}
            {item.unseen && <span className="new-change">New</span>}
          </strong>
          <small>
            {activity
              ? item.edits30d +
                " " +
                (item.edits30d === 1 ? "change" : "changes") +
                " in 30 days"
              : item.matches?.[0]?.excerpt
                  .split(/(\[[^\]]+\])/)
                  .map((text, index) =>
                    index % 2 ? (
                      <mark key={index}>{text.slice(1, -1)}</mark>
                    ) : (
                      text
                    ),
                  ) ||
                item.summary ||
                "Updated " + date(item.updatedAt)}
          </small>
        </span>
        <div className="row-info">
          {!activity && item.thumbnailPath && (
            <img
              loading="lazy"
              src={item.thumbnailPath}
              alt=""
              className="row-cover"
            />
          )}
          <Stage item={item} />
          {recent && <small>{age(item.lastWorkedAt)}</small>}
          {scores.map(
            (k) =>
              k === sort && (
                <small key={k}>
                  {dimensions[k]} · {item.scores?.[k] ?? "—"}
                </small>
              ),
          )}
          {!activity && item.monthlySearches != null && (
            <small>{item.monthlySearches.toLocaleString()} searches/mo</small>
          )}
        </div>
        {tags && <IdeaTags tags={tags} />}
      </Link>
      {choose && (
        <Link
          className="open-entry icon"
          aria-label="Open idea in full"
          title="Open idea in full"
          to="/ideas/$ideaId"
          params={{ ideaId: item.id }}
        >
          <ArrowUpRight />
        </Link>
      )}
    </>
  );
}
function ActiveIdeas() {
  const { data, error } = useIdeas({ sort: "edits30d", size: 3 });
  if (error) return <p role="alert">{error.message}</p>;
  if (!data) return <p>Loading…</p>;
  return data.items.some((i) => i.edits30d > 0) ? (
    <>
      {data.items
        .filter((i) => i.edits30d > 0)
        .map((item) => (
          <Row key={item.id} item={item} activity />
        ))}
    </>
  ) : (
    <p className="quiet">No recent activity.</p>
  );
}
export function Home() {
  const recent = useIdeas({ sort: "lastWorkedAt", size: 4 });
  const favorites = useIdeas({ favorite: true, size: 1 });
  const shortlist = useIdeas({
    status: ["shortlisted"],
    sort: "lastWorkedAt",
    size: 4,
  }).data;
  const { set } = useSelection();
  const navigate = useNavigate();
  const [capture, setCapture] = useState(false);
  return (
    <main className="home-page reader-home">
      <DraftShelf />
      {!!recent.data?.total && (
        <div className="home-head">
          <span>
            <CalendarCheck />
            {new Date().toLocaleDateString(undefined, {
              weekday: "long",
              month: "long",
              day: "numeric",
            })}
          </span>
          <div className="shortcuts">
            <button onClick={() => void navigate({ to: "/browse" })}>
              <LibraryBig />
              All ideas <span>{recent.data.total}</span>
            </button>
            <button
              onClick={() =>
                void navigate({ to: "/browse", search: { favorite: true } })
              }
            >
              <Star />
              Favorites <span>{favorites.data?.total}</span>
            </button>
            {shortlist && shortlist.total >= 2 && (
              <button
                onClick={() => {
                  if (shortlist.total > 4)
                    return void navigate({
                      to: "/browse",
                      search: { status: ["shortlisted"] },
                    });
                  const ids = shortlist.items.map((i) => i.id);
                  set(shortlist.items);
                  void navigate({ to: "/compare", search: { ids } });
                }}
              >
                {shortlist.total > 4 ? "View shortlist" : "Compare shortlist"}
              </button>
            )}
          </div>
        </div>
      )}
      {recent.error ? (
        <p role="alert">{recent.error.message}</p>
      ) : recent.isPending ? (
        <p>Opening library…</p>
      ) : recent.data.total === 0 ? (
        <section className="welcome">
          <NotebookPen />
          <h2>Save your first idea</h2>
          <p>
            Start with a title, a link or a quotation. You can add the details
            later.
          </p>
          <button className="primary" onClick={() => setCapture(true)}>
            New idea <ArrowRight />
          </button>
        </section>
      ) : (
        <>
          <div className="home-grid">
            <div className="home-column">
              <CatchUp />
              <Charts />
              <section className="recent">
                <h2>
                  <NotebookPen />
                  Recently worked on
                </h2>
                {recent.data.items.map((item) => (
                  <Row key={item.id} item={item} recent />
                ))}
              </section>
            </div>
            <div className="home-column">
              <Spotlight due />
              <Spotlight />
              <Charts distribution />
              <section className="active-ideas">
                <h2>
                  <TrendingUp />
                  Most active
                </h2>
                <p>Content edits in the last 30 days</p>
                <ActiveIdeas />
              </section>
            </div>
          </div>
        </>
      )}
      {recent.data?.total === 0 && <Charts />}
      {capture && <Editor close={() => setCapture(false)} />}
    </main>
  );
}

const Research = lazy(() => import("./research"));
const tabs = [
  ["overview", "Overview", BookOpen],
  ["research", "Research", FlaskConical],
  ["evaluation", "Evaluation", Star],
  ["todo", "To-do", ListChecks],
  ["competition", "Competition", Scale],
  ["demand", "Search demand", ChartNoAxesColumn],
  ["files", "Files & mockups", Images],
  ["implementation", "Implementation", CodeXml],
  ["activity", "History", History],
] as const;
export function detailSearch(raw: Record<string, unknown>): {
  tab?: (typeof tabs)[number][0];
} {
  return { tab: tabs.find(([name]) => name === raw.tab)?.[0] };
}

export function Detail() {
  const { tab = "overview" } = useSearch({ from: "/ideas/$ideaId" });
  const { ideaId } = useParams({ from: "/ideas/$ideaId" });
  return <Report key={ideaId} tab={tab} ideaId={ideaId} />;
}
type Tab = (typeof tabs)[number][0];
export function PreviewReport({
  ideaId,
  query,
  update,
}: {
  ideaId: string;
  query?: string;
  update?: Model["UpdateGroup"];
}) {
  const [tab, setTab] = useState<Tab>("overview");
  return (
    <Report
      tab={tab}
      preview={setTab}
      ideaId={ideaId}
      query={query}
      update={update}
    />
  );
}
function Report({
  tab,
  ideaId,
  preview,
  query,
  update,
}: {
  tab: Tab;
  ideaId: string;
  preview?: (tab: Tab) => void;
  query?: string;
  update?: Model["UpdateGroup"];
}) {
  const params = { path: { ideaId } };
  const updates = useUpdates(1, 30);
  const group = update ?? updates.data?.items.find((i) => i.ideaId === ideaId);
  const next = updates.data?.items.find((i) => i.ideaId !== ideaId);
  const [copy, setCopy] = useState("");
  const favorite = useMutation({
    mutationFn: (idea: Idea) =>
      result(
        api.PATCH("/ideas/{ideaId}", {
          params: { ...params, header: revision(idea.revision) },
          body: { favorite: !idea.favorite },
        }),
      ),
    onSettled: refresh,
  });
  const recent = useQuery({
    queryKey: ["timeline", ideaId, "recent"],
    enabled: !preview,
    queryFn: () =>
      result(api.GET("/activity", { params: { query: { ideaId, size: 3 } } })),
  });
  const {
    data: item,
    error,
    isFetchedAfterMount,
    refetch,
  } = useQuery({
    refetchOnMount: "always",
    queryKey: ["idea", ideaId],
    queryFn: () => result(api.GET("/ideas/{ideaId}", { params })),
  });
  // Keep the text of the preview and its unread cursor together as updates poll.
  const [snapshot, freeze] = useState<{
    group: Model["UpdateGroup"];
    idea: Idea;
  }>();
  useEffect(() => {
    if (preview && item && isFetchedAfterMount && group && !snapshot) {
      freeze({ group, idea: item });
    }
  }, [preview, item, isFetchedAfterMount, group, snapshot]);
  const pending =
    preview && snapshot && group && snapshot.group.through !== group.through;
  const current = snapshot?.group ?? group;
  // Pull in work that arrived while another tab was open. Opened only
  // acknowledges the snapshot that started this visit.
  const previousTab = useRef(tab);
  useEffect(() => {
    if (previousTab.current !== tab) void refetch();
    previousTab.current = tab;
  }, [tab, refetch]);
  const history = useQuery({
    queryKey: ["history", ideaId],
    queryFn: async () => {
      const decisions: Model["Decision"][] = [];
      for (let page = 1; ; page++) {
        const batch = await result(
          api.GET("/ideas/{ideaId}/history", {
            params: { ...params, query: { size: 100, page } },
          }),
        );
        decisions.push(...batch.items);
        if (decisions.length >= batch.total || !batch.items.length)
          return decisions;
      }
    },
  });
  const tags = useTags();
  const [modal, set] = useState<"edit" | "status" | null>(null);
  const Wrapper = preview ? "div" : "main";
  if (error)
    return (
      <Wrapper className="live-page">
        <p role="alert">{error.message}</p>
        <Link to="/browse">Back to library</Link>
      </Wrapper>
    );
  if (!item) return <Wrapper className="live-page">Loading…</Wrapper>;
  if (item.trashedAt)
    return (
      <Wrapper className="live-page">
        <Link to="/trash">Trash</Link>
        <h1>{item.title}</h1>
        {!!item.purpose?.length && <PurposeLabels values={item.purpose} />}
        <p>Restore this idea to open and edit it.</p>
        <TrashAction idea={item} mode="restore" />
      </Wrapper>
    );
  const sources = (item.sources ?? []) as Source[];
  const overview = tab === "overview";
  const showRail =
    !preview &&
    ["overview", "research", "todo", "implementation"].includes(tab);
  const advanced: Tab[] = ["evaluation", "competition", "demand", "files"];
  const renderTab = ([key, label, Icon]: (typeof tabs)[number]) => {
    const content = (
      <>
        <Icon />
        {label}
        {key === "todo" && (
          <span>{item.researchTasks.filter((t) => !t.done).length}</span>
        )}
        {key === "research" &&
          !!(item.findings.length + item.sections.length) && (
            <span>{item.findings.length + item.sections.length}</span>
          )}
      </>
    );
    return preview ? (
      <button
        key={key}
        aria-pressed={tab === key}
        data-selected={tab === key}
        onClick={() => preview(key)}
      >
        {content}
      </button>
    ) : (
      <Link
        key={key}
        to="/ideas/$ideaId"
        params={{ ideaId }}
        search={{ tab: key === "overview" ? undefined : key }}
        activeOptions={{ exact: true }}
        data-selected={tab === key}
      >
        {content}
      </Link>
    );
  };
  const evidence = snapshot?.idea ?? item;
  const findings =
    current?.activities.map((a) => ({
      event: a,
      finding: evidence.findings.find((f) => f.id === a.resourceId),
    })) ?? [];
  const hits = query?.trim()
    ? item.findings.filter((f) =>
        (f.title + " " + f.content)
          .toLowerCase()
          .includes(query.trim().toLowerCase()),
      )
    : [];
  const decision = history.data?.at(0);
  const tabContent = (key: Exclude<Tab, "activity"> | "gallery") => (
    <Suspense fallback={<p>Opening tab…</p>}>
      <Research idea={item} tab={key} />
    </Suspense>
  );
  return (
    <Wrapper
      className={
        "live-page live-detail reader-report " +
        (showRail ? "with-materials" : "")
      }
    >
      {!preview && (
        <>
          <Opened key={ideaId} idea={item} fresh={isFetchedAfterMount} />
          <Link className="back-library" to="/browse">
            <ArrowLeft />
            Library
          </Link>
        </>
      )}
      <div className="reading">
        {pending && (
          <button
            className="incoming"
            onClick={async () => {
              const latest = await refetch();
              if (!latest.isSuccess) return;
              freeze({ group, idea: latest.data });
              preview("overview");
            }}
          >
            New update · Load latest
          </button>
        )}
        <div className="between report-top">
          <div className="inline">
            <Glyph idea={item} />
            <Stage item={item} />
            {item.reviewDate && (
              <span className="review-due">
                <CalendarCheck />
                Review {date(item.reviewDate)}
              </span>
            )}
          </div>
          <div className="inline">
            {!preview && (
              <button
                className="icon"
                aria-label="Copy idea link"
                title="Copy idea link"
                onClick={async () => {
                  try {
                    await navigator.clipboard.writeText(location.href);
                    setCopy("Link copied");
                  } catch {
                    setCopy("Copy the link from the address bar.");
                  }
                }}
              >
                <Chain />
              </button>
            )}
            <button
              className="icon star-toggle"
              aria-label={
                item.favorite ? "Remove from favorites" : "Add to favorites"
              }
              aria-pressed={item.favorite}
              disabled={favorite.isPending}
              onClick={() => favorite.mutate(item)}
            >
              <Star fill={item.favorite ? "currentColor" : "none"} />
            </button>
            {!preview && (
              <>
                <TrashAction idea={item} mode="trash" />
                <button className="subtle" onClick={() => set("edit")}>
                  <Pencil />
                  Edit idea
                </button>
              </>
            )}
          </div>
        </div>
        {copy && <small role="status">{copy}</small>}
        {favorite.error && <p role="alert">{favorite.error.message}</p>}
        <h1>{item.title}</h1>
        {!!item.purpose?.length && <PurposeLabels values={item.purpose} />}
        <div className="metadata">
          {item.priority && <span>{item.priority} priority</span>}
          <IdeaTags
            tags={tags.data?.filter((t) => item.tagIds.includes(t.id)) ?? []}
          />
          {!preview && (
            <>
              <label>
                <SelectIdea item={item} /> Compare
              </label>
              {showRail && (
                <a href="#materials" className="jump-materials">
                  Mockups ({item.attachments.filter((a) => a.mockup).length})
                </a>
              )}
            </>
          )}
        </div>
        {item.summary && <p className="lead">{item.summary}</p>}
        {sources.map((s, i) => (
          <div className="original-source" key={i}>
            {s.quote && <blockquote>{s.quote}</blockquote>}
            {s.url ? (
              <a href={s.url} target="_blank" rel="noreferrer">
                <Link2 />
                {s.name || s.url}
              </a>
            ) : (
              s.name
            )}
          </div>
        ))}
        {overview && decision?.note && (
          <blockquote className="decision">
            <b>Decision note</b>
            <p>{decision.note}</p>
          </blockquote>
        )}
        {hits.map((f) => (
          <button
            key={f.id}
            className="link"
            onClick={() => {
              preview?.("research");
              requestAnimationFrame(() =>
                document.getElementById("finding-" + f.id)?.scrollIntoView(),
              );
            }}
          >
            Search match · {f.title || f.content.slice(0, 35)}
          </button>
        ))}
        <nav className="idea-tabs report-tabs" aria-label="Idea details">
          {tabs.filter(([key]) => !advanced.includes(key)).map(renderTab)}
          <details className="report-more" key={tab}>
            <summary data-selected={advanced.includes(tab)}>
              {advanced.includes(tab)
                ? tabs.find(([key]) => key === tab)?.[1]
                : "More"}
            </summary>
            <div>
              {tabs.filter(([key]) => advanced.includes(key)).map(renderTab)}
            </div>
          </details>
        </nav>
        {tab === "activity" ? (
          <Timeline key={ideaId} ideaId={ideaId} />
        ) : !overview ? (
          tabContent(tab)
        ) : (
          <>
            {preview && !!findings.length && (
              <section className="preview-updates">
                <h2>What changed · {current?.unseenCount}</h2>
                {findings.map(({ event, finding }) => (
                  <article
                    key={event.id}
                    className={"evidence " + finding?.assessment}
                  >
                    <small>
                      {finding?.assessment && <b>{finding.assessment} · </b>}
                      {event.actor.name} · {stamp(event.occurredAt)}
                    </small>
                    <h3>
                      {finding?.title ||
                        (finding ? "Finding" : eventTitle(event, evidence))}
                    </h3>
                    {finding && (
                      <>
                        <p>{finding.content}</p>
                        {(finding.sources as Source[] | undefined)?.map(
                          (s, i) =>
                            s.url ? (
                              <a
                                key={i}
                                href={s.url}
                                target="_blank"
                                rel="noreferrer"
                              >
                                {s.name || s.url}
                              </a>
                            ) : (
                              <small key={i}>{s.name || s.quote}</small>
                            ),
                        )}
                      </>
                    )}
                  </article>
                ))}
              </section>
            )}
            <div className="reasons">
              {detailFields.map((k) => {
                const Icon =
                  k === "whyBuild"
                    ? Lightbulb
                    : k === "whyNotBuild"
                      ? ThumbsDown
                      : k === "risks"
                        ? ShieldAlert
                        : NotebookPen;
                return (
                  item[k] && (
                    <section key={k} className={k}>
                      <h2>
                        <Icon />
                        {k === "whyBuild"
                          ? "Why build"
                          : k === "whyNotBuild"
                            ? "Why pass"
                            : labels[k]}
                      </h2>
                      <p>{item[k]}</p>
                    </section>
                  )
                );
              })}
              {!!item.competition.length && (
                <section className="rivals">
                  <h2>
                    <Scale />
                    Competition
                  </h2>
                  {item.competition.map((c) => (
                    <p key={c.id}>
                      <b>{c.name}</b> {c.description}
                    </p>
                  ))}
                </section>
              )}
            </div>
            {!item.summary &&
              !sources.length &&
              !detailFields.some((k) => item[k]) && (
                <p className="quiet">Add a summary or source in Edit idea.</p>
              )}
            {preview && findings.length ? (
              <button className="link" onClick={() => preview("research")}>
                Read all findings ({item.findings.length + item.sections.length}
                ) <ArrowRight />
              </button>
            ) : (
              tabContent("overview")
            )}
            {preview && (
              <>
                {item.monthlySearches != null && (
                  <p>
                    Monthly searches · {item.monthlySearches.toLocaleString()}
                  </p>
                )}
                {tabContent("gallery")}
              </>
            )}
          </>
        )}
        {!preview && next && (
          <Link
            className="next-update"
            to="/ideas/$ideaId"
            params={{ ideaId: next.ideaId }}
          >
            Next update · {next.title}
            <ArrowRight />
          </Link>
        )}
      </div>
      {showRail && (
        <aside id="materials" className="materials">
          {tabContent("gallery")}
          {item.monthlySearches != null && (
            <section className="metric">
              <ChartNoAxesColumn />
              <span>Monthly searches</span>
              <strong>{item.monthlySearches.toLocaleString()}</strong>
            </section>
          )}
          <section>
            <h2>
              <History />
              Latest activity
            </h2>
            {recent.data?.items.map((e) => (
              <Link
                className="activity-note"
                key={e.id}
                to="/ideas/$ideaId"
                params={{ ideaId }}
                search={{ tab: "activity" }}
              >
                {eventTitle(e, item)}
                <small>
                  {e.actor.name} · {age(e.occurredAt)}
                </small>
              </Link>
            ))}
          </section>
          <section>
            <div className="between">
              <h2>Decision history</h2>
              <button className="link" onClick={() => set("status")}>
                Change status
              </button>
            </div>
            {history.error && <p role="alert">{history.error.message}</p>}
            <small>Captured · {date(item.createdAt)}</small>
            {history.data?.map((d) => (
              <div key={d.id}>
                <strong>
                  {d.previous} → {d.status}
                </strong>{" "}
                · {date(d.changedAt)}
                {(!overview || d.id !== decision?.id) && d.note && (
                  <p>{d.note}</p>
                )}
              </div>
            ))}
          </section>
        </aside>
      )}
      {!preview && (
        <div className="page-actions idea-actions">
          <Download id={item.id} />
        </div>
      )}
      {modal === "edit" && <Editor idea={item} close={() => set(null)} />}
      {modal === "status" && <StatusForm idea={item} close={() => set(null)} />}
    </Wrapper>
  );
}
export function About() {
  return (
    <main className="live-page reader-about">
      <h1>About Idea Journal</h1>
      <p className="lead">
        A private place to keep ideas, gather evidence and decide what to build.
      </p>
      <h2>Using Idea Journal</h2>
      <p>
        Use <strong>New idea</strong> to save a link, quotation or title. Check{" "}
        <Link to="/">Home</Link> for recent research and scheduled reviews. In{" "}
        <Link to="/changes">Changes</Link>, preview edits without marking them
        read. Opening an idea marks its updates as read across your devices.
      </p>
      <p>
        Use <Link to="/browse">Browse</Link> to search, drag ideas into order or
        compare two to four ideas. Filter by status and tags, or save your own
        view. Restore deleted ideas from <Link to="/trash">Trash</Link>.
      </p>
      <p>
        Press&nbsp;<kbd>N</kbd> to capture an idea or&nbsp;<kbd>/</kbd> to
        search. On desktop, use the arrow keys to move through previews. Find
        more shortcuts in the footer.
      </p>
      <h2>Your private library</h2>
      <p>
        Saved ideas and uploads live on this installation. Unfinished drafts
        stay in this browser. Shared links require access to this installation.
        Use <Link to="/transfer">Import and export</Link> to move your library.
      </p>
    </main>
  );
}
