import { useRef, useState, useEffect } from "react";
import { Link, useNavigate, useSearch } from "@tanstack/react-router";
import { useMutation } from "@tanstack/react-query";
import {
  Filter,
  Bookmark,
  ArrowDownUp,
  ArrowUp,
  ArrowDown,
  Search,
  ChevronLeft,
  ChevronRight,
  BookOpen,
  ArrowUpRight,
  RefreshCw,
  Bot,
} from "lucide-react";
import { useBulk } from "./organize";
import {
  FeedNav,
  ChangeTitle,
  Event,
  Pages,
  counts,
  describe,
  useUpdates,
} from "./activity";
import {
  useIdeas,
  useTags,
  api,
  refresh,
  revision,
  result,
  type Filters,
  type Model,
} from "./api";
import { ManageTags } from "./manage-tags";
import { Reorderable, LibraryEntry } from "../shared/sortable";
import { scores, dimensions } from "./selection";
import { MoreFilters, RandomIdea, Views, type SearchState } from "./discovery";
import { Row, PreviewReport } from "./pages";

export default function Browse() {
  const search = useSearch({ from: "/browse" });
  const navigate = useNavigate({ from: "/browse" });
  const change = (next: SearchState) =>
    void navigate({
      search: { ...search, page: undefined, ...next },
      replace: true,
    });
  const { sort = "manual", page = 1, view, ...rest } = search;
  const [viewsOpen, showViews] = useState(!!view);
  const viewsTrigger = useRef<HTMLButtonElement>(null);
  const manual = sort === "manual";
  const filtersForView: Filters = {
    ...rest,
    q: search.q?.trim() || undefined,
    sort,
    order: manual
      ? "asc"
      : (search.order ?? (sort === "title" ? "asc" : "desc")),
  };
  const { data, error } = useIdeas({ ...filtersForView, page });
  const tags = useTags();
  const tagIndex = new Map(tags.data?.map((t) => [t.id, t]));
  const favorites = useIdeas({ favorite: true, size: 1 });
  const due = useIdeas({ reviewDue: true, size: 1 });
  const updates = useUpdates(1, 3);
  const bulk = useBulk(data?.items ?? []);
  const [filters, setFilters] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const [manage, setManage] = useState(false);
  const move = useMutation({
    mutationFn: async ([id, anchorId]: string[]) => {
      if (!data) return;
      const index = (id: string) => data.items.findIndex((i) => i.id === id);
      await result(
        api.PUT("/ideas/{ideaId}/position", {
          params: {
            path: { ideaId: id },
            header: revision(data.orderRevision),
          },
          body: {
            anchorId,
            placement: index(id) < index(anchorId) ? "after" : "before",
          },
        }),
      );
    },
    onSettled: refresh,
  });
  const active = Object.entries(rest).some(
    ([k, v]) =>
      v !== undefined &&
      k !== "q" &&
      k !== "order" &&
      !(k === "trashed" && !v) &&
      !(k === "tagMatch" && v === "all"),
  );
  const reader = useReader(data?.items.map((i) => i.id) ?? []);
  return (
    <main className="reader live-reader">
      <div className="readerlayout">
        <section className="feed" aria-label="Idea library">
          <label className="reader-search">
            <Search />
            <input
              id="library-search"
              aria-keyshortcuts="Control+k Meta+k"
              aria-label="Search ideas"
              type="search"
              placeholder="Search ideas, quotes and tags"
              value={search.q ?? ""}
              onChange={(e) => change({ q: e.target.value || undefined })}
            />
          </label>

          <FeedNav />
          <div className="reader-tools library-heading">
            <h1>
              All ideas <small>{data?.total}</small>
            </h1>
            <RandomIdea />
            <button
              className="subtle"
              ref={viewsTrigger}
              aria-controls="saved-views"
              aria-expanded={viewsOpen}
              onClick={() => {
                showViews(!viewsOpen);
                setFilters(false);
              }}
            >
              <Bookmark fill={view ? "currentColor" : "none"} />
              Views
            </button>
            <button
              className="subtle"
              ref={trigger}
              aria-expanded={filters}
              onClick={() => {
                setFilters(!filters);
                showViews(false);
              }}
            >
              <Filter />
              Filters{active ? " •" : ""}
            </button>
            <label className="sort-picker" title={"Sort ideas · " + sort}>
              <ArrowDownUp />
              <select
                aria-label="Sort ideas"
                value={sort}
                onChange={(e) =>
                  change({
                    sort: e.target.value as Filters["sort"],
                    order: undefined,
                  })
                }
              >
                <option value="manual">Manual</option>
                <option value="updatedAt">Updated date</option>
                <option value="createdAt">Created date</option>
                <option value="title">Title</option>
                <option value="priority">Priority</option>
                <option value="monthlySearches">Monthly searches</option>
                <option value="researchedAt">Last researched</option>
                <option value="lastWorkedAt">Last worked on</option>
                <option value="edits30d">Activity</option>
                {scores.map((k) => (
                  <option key={k} value={k}>
                    {dimensions[k]}
                  </option>
                ))}
              </select>
            </label>
            {!manual && (
              <label
                className="sort-direction"
                title={
                  filtersForView.order === "asc" ? "Ascending" : "Descending"
                }
              >
                {filtersForView.order === "asc" ? <ArrowUp /> : <ArrowDown />}
                <select
                  aria-label="Sort direction"
                  value={filtersForView.order}
                  onChange={(e) =>
                    change({ order: e.target.value as Filters["order"] })
                  }
                >
                  <option value="asc">Ascending</option>
                  <option value="desc">Descending</option>
                </select>
              </label>
            )}
          </div>
          <div
            id="saved-views"
            className="filter-slide"
            data-open={viewsOpen}
            inert={!viewsOpen}
            onKeyDown={(e) => {
              if (e.key === "Escape" && !e.defaultPrevented) {
                showViews(false);
                viewsTrigger.current?.focus();
              }
            }}
          >
            <div>
              <Views search={search} filters={filtersForView} />
            </div>
          </div>
          <div className="filter-slide" data-open={filters} inert={!filters}>
            <div>
              <div
                className="live-filters"
                onKeyDown={(e) => {
                  if (e.key === "Escape") {
                    setFilters(false);
                    trigger.current?.focus();
                  }
                }}
              >
                <label>
                  <input
                    type="checkbox"
                    checked={!!search.favorite}
                    onChange={(e) =>
                      change({ favorite: e.target.checked || undefined })
                    }
                  />
                  Favorites {favorites.data?.total}
                </label>
                <label>
                  <input
                    type="checkbox"
                    checked={!!search.reviewDue}
                    onChange={(e) =>
                      change({ reviewDue: e.target.checked || undefined })
                    }
                  />
                  Due for review {due.data?.total}
                </label>
                <label>
                  <input
                    type="checkbox"
                    checked={!!search.unseen}
                    onChange={(e) =>
                      change({ unseen: e.target.checked || undefined })
                    }
                  />
                  Updates {updates.data?.total}
                </label>
                <MoreFilters
                  search={search}
                  change={change}
                  tags={tags.data ?? []}
                />
                <button
                  className="link"
                  onClick={() =>
                    void navigate({
                      search: {
                        q: search.q,
                        sort: search.sort,
                        order: search.order,
                        view,
                      },
                      replace: true,
                    })
                  }
                >
                  Reset filters
                </button>
                {tags.data && (
                  <button className="link" onClick={() => setManage(true)}>
                    Manage tags
                  </button>
                )}
                <button
                  className="primary"
                  onClick={() => {
                    setFilters(false);
                    trigger.current?.focus();
                  }}
                >
                  Show {data?.total ?? 0} ideas
                </button>
                {manage && tags.data && (
                  <ManageTags
                    tags={tags.data}
                    close={() => setManage(false)}
                    onRemove={(id, destination) => {
                      function update(tags?: string[]) {
                        if (!tags?.includes(id)) return tags;
                        const rest = tags.filter((t) => t !== id);
                        if (destination && !rest.includes(destination))
                          rest.push(destination);
                        return rest.length ? rest : undefined;
                      }
                      change({
                        tag: update(search.tag),
                        excludeTag: update(search.excludeTag),
                      });
                    }}
                  />
                )}
              </div>
            </div>
          </div>
          {(error || move.error) && (
            <p role="alert">{(error || move.error)?.message}</p>
          )}
          {!data && !error ? (
            <p>Loading…</p>
          ) : data && !data.items.length ? (
            <p className="quiet">No ideas found.</p>
          ) : null}
          {bulk.controls}
          {data && (
            <div className="live-library">
              <Reorderable
                enabled={manual}
                items={data.items}
                onMove={(id, anchor) => move.mutate([id, anchor])}
              >
                {data.items.map((item) => (
                  <LibraryEntry
                    key={item.id}
                    item={item}
                    enabled={manual}
                    active={item.id === reader.id}
                  >
                    {bulk.checkbox(item)}
                    <Row
                      item={item}
                      sort={sort}
                      choose={reader.choose}
                      tags={item.tagIds.flatMap((id) => tagIndex.get(id) ?? [])}
                    />
                  </LibraryEntry>
                ))}
              </Reorderable>
              {(page > 1 || page * data.size < data.total) && (
                <div className="live-heading">
                  <button
                    disabled={page === 1}
                    onClick={() => change({ page: page - 1 })}
                  >
                    Previous
                  </button>
                  <span>Page {page}</span>
                  <button
                    disabled={page * data.size >= data.total}
                    onClick={() => change({ page: page + 1 })}
                  >
                    Next
                  </button>
                </div>
              )}
            </div>
          )}
        </section>
        <Preview reader={reader} query={search.q} />
      </div>
    </main>
  );
}

function useReader(ids: string[]) {
  const [selected, choose] = useState<string>();
  const [wide, setWide] = useState(
    () => matchMedia("(min-width:841px)").matches,
  );
  const index = Math.max(0, ids.indexOf(selected ?? ""));
  const id = ids[index];
  useEffect(() => {
    const media = matchMedia("(min-width:841px)");
    const resize = () => setWide(media.matches);
    media.addEventListener("change", resize);
    return () => media.removeEventListener("change", resize);
  }, []);
  useEffect(() => {
    if (id) choose(id);
  }, [id]);
  function step(delta: number) {
    const next = ids[index + delta];
    if (!next) return;
    choose(next);
    document
      .querySelectorAll(".reader-entry")
      [index + delta]?.scrollIntoView({ block: "nearest" });
  }
  useEffect(() => {
    if (!wide) return;
    function keys(e: KeyboardEvent) {
      if (
        e.defaultPrevented ||
        e.metaKey ||
        e.ctrlKey ||
        e.altKey ||
        e.shiftKey ||
        e.isComposing ||
        document.querySelector("[role=dialog],[role=menu]") ||
        (e.target instanceof Element &&
          e.target.closest(
            "input,textarea,select,button,[contenteditable=true]",
          ))
      )
        return;
      if (e.key === "ArrowUp" || e.key === "ArrowDown") {
        e.preventDefault();
        step(e.key === "ArrowUp" ? -1 : 1);
      }
    }
    window.addEventListener("keydown", keys);
    return () => window.removeEventListener("keydown", keys);
  });
  return {
    id,
    index,
    step,
    total: ids.length,
    choose: wide ? choose : undefined,
  };
}
type Reader = ReturnType<typeof useReader>;
function Preview({
  reader,
  query,
  update,
}: {
  reader: Reader;
  query?: string;
  update?: Model["UpdateGroup"];
}) {
  const { id, index, total, step, choose } = reader;
  if (!choose) return null;
  if (!id)
    return (
      <section className="preview empty">
        <BookOpen />
        <p>Choose an idea to read it here.</p>
      </section>
    );
  return (
    <section className="preview" aria-label="Idea preview" key={id}>
      <div className="between">
        <div className="preview-index">
          <button
            className="icon"
            aria-label="Previous preview"
            disabled={!index}
            onClick={() => step(-1)}
          >
            <ChevronLeft />
          </button>
          <span>
            Preview {index + 1} of {total}
          </span>
          <button
            className="icon"
            aria-label="Next preview"
            disabled={index >= total - 1}
            onClick={() => step(1)}
          >
            <ChevronRight />
          </button>
        </div>
        <Link className="link" to="/ideas/$ideaId" params={{ ideaId: id }}>
          <BookOpen /> Open idea <ArrowUpRight />
        </Link>
      </div>
      <PreviewReport ideaId={id} query={query} update={update} />
    </section>
  );
}

export function Changes() {
  const [page, set] = useState(1);
  const { data, error, refetch } = useUpdates(page);
  const [q, search] = useState("");
  const groups =
    data?.items.filter((g) =>
      g.title.toLowerCase().includes(q.trim().toLowerCase()),
    ) ?? [];
  const reader = useReader(groups.map((g) => g.ideaId));
  return (
    <main className="reader live-reader">
      <div className="readerlayout">
        <section className="feed" aria-label="Unread changes">
          <label className="reader-search">
            <Search />
            <input
              id="library-search"
              aria-label="Search changes on this page"
              placeholder="Search changes on this page"
              value={q}
              onChange={(e) => search(e.target.value)}
            />
          </label>
          <FeedNav />
          <div className="reader-tools">
            <h1>{data?.total ? "Catch up" : "All caught up"}</h1>
            <button className="link" onClick={() => void refetch()}>
              <RefreshCw />
              Refresh
            </button>
          </div>
          {error && <p role="alert">{error.message}</p>}
          {data && (
            <>
              <small>{counts(data)}</small>
              {groups.map((g) => (
                <article
                  key={g.ideaId}
                  className={
                    "change-entry " + (reader.id === g.ideaId ? "current" : "")
                  }
                >
                  <Link
                    className="reader-entry"
                    to="/ideas/$ideaId"
                    params={{ ideaId: g.ideaId }}
                    search={{ tab: "activity" }}
                    onClick={(e) => {
                      if (
                        reader.choose &&
                        !e.metaKey &&
                        !e.ctrlKey &&
                        !e.shiftKey
                      ) {
                        e.preventDefault();
                        reader.choose(g.ideaId);
                      }
                    }}
                  >
                    <ChangeTitle group={g} />
                  </Link>
                  <details>
                    <summary>Preview edits</summary>
                    {g.activities.map((e) => (
                      <Event key={e.id} event={e} />
                    ))}
                  </details>
                </article>
              ))}
              {!groups.length && (
                <p>
                  {data.total
                    ? "No matches on this page."
                    : "New agent edits will appear here."}
                </p>
              )}
              <Pages
                page={page}
                size={data.size}
                total={data.total}
                set={set}
              />
            </>
          )}
        </section>
        <Preview
          reader={reader}
          update={groups.find((g) => g.ideaId === reader.id)}
        />
      </div>
    </main>
  );
}
