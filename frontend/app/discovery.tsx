import { useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import { useMutation, useQuery, hashKey } from "@tanstack/react-query";
import { BookmarkPlus, Trash2, Shuffle, Ellipsis } from "lucide-react";
import {
  api,
  refresh,
  result,
  newKey,
  revision,
  priorities,
  purposes,
  statuses,
  type Model,
  type Filters,
} from "./api";
import { scores, dimensions } from "./selection";
import { Modal } from "../shared/modal";
import { tagTone } from "../shared/tags";

export type SearchState = Omit<Filters, "size"> & {
  view?: string;
};
type Change = (patch: SearchState) => void;
const sortKeys = [
  "manual",
  "updatedAt",
  "title",
  "createdAt",
  "priority",
  "monthlySearches",
  "researchedAt",
  "lastWorkedAt",
  "edits30d",
  ...scores,
] as const;
const ranges = ["created", "updated", "researched"] as const;
const numeric = [...scores, "monthlySearches"] as const;
const bools = [
  "favorite",
  "reviewDue",
  "hasReviewDate",
  "hasResearch",
  "hasCompetition",
  "hasMockup",
  "trashed",
  "unseen",
] as const;
function multiple<T extends string>(choices: T[], value: unknown) {
  const list = choices.filter((t) =>
    Array.isArray(value) ? value.includes(t) : t === value,
  );
  return list.length ? list : undefined;
}
export function validate(raw: Record<string, unknown>): SearchState {
  const state: SearchState = {
    q: typeof raw.q === "string" ? raw.q : undefined,
    status: multiple(statuses, raw.status),
    priority: multiple(priorities, raw.priority),
    purpose: multiple(purposes, raw.purpose),
    tagMatch: raw.tagMatch === "any" ? "any" : undefined,
    order: raw.order === "asc" || raw.order === "desc" ? raw.order : undefined,
    sort: sortKeys.find((k) => k === raw.sort),
    view: typeof raw.view === "string" ? raw.view : undefined,
  };
  for (const key of bools)
    if (typeof raw[key] === "boolean") state[key] = raw[key];
  for (const key of ["tag", "excludeTag"] as const) {
    const ids = raw[key];
    if (Array.isArray(ids) && ids.length)
      state[key] = ids.filter(
        (id) => typeof id === "string" && /^[a-f0-9-]{36}$/i.test(id),
      );
  }
  for (const key of ["untouchedDays", "page"] as const) {
    const n = raw[key];
    if (typeof n === "number" && Number.isSafeInteger(n) && n >= 1)
      state[key] = n;
  }
  for (const field of numeric)
    for (const edge of ["Min", "Max"] as const) {
      const key = `${field}${edge}` as const;
      const n = raw[key];
      if (typeof n === "number" && Number.isSafeInteger(n) && n >= 0)
        state[key] = n;
    }
  for (const field of ranges)
    for (const edge of ["From", "Until"] as const) {
      const key = `${field}${edge}` as const;
      const d = raw[key];
      if (typeof d === "string" && Number.isFinite(Date.parse(d)))
        state[key] = new Date(d).toISOString();
    }
  return state;
}
export function RandomIdea() {
  const navigate = useNavigate();
  const open = useMutation({
    mutationFn: () => result(api.GET("/ideas/random")),
    onSuccess: (i) =>
      navigate({ to: "/ideas/$ideaId", params: { ideaId: i.id } }),
  });
  return (
    <>
      <button
        className="icon random-idea"
        aria-label="Random idea"
        title="Random idea"
        disabled={open.isPending}
        onClick={() => open.mutate()}
      >
        <Shuffle />
      </button>
      {open.error && (
        <span role="alert">No idea available. {open.error.message}</span>
      )}
    </>
  );
}
type View = Model["SavedView"];
function SaveDialog({
  current: selected,
  filters,
  close,
  choose,
  removing,
}: {
  current?: View;
  filters: Filters;
  close: () => void;
  choose: (v?: View) => void;
  removing: boolean;
}) {
  const [current] = useState(selected);
  const [key] = useState(newKey);
  const save = useMutation({
    mutationFn: async (form: FormData) => {
      if (removing && current) {
        await result(
          api.DELETE("/views/{id}", {
            params: {
              path: { id: current.id },
              header: revision(current.revision),
              query: { confirm: "permanent" },
            },
          }),
        );
        return;
      }
      const body = {
        name: String(form.get("name")).trim(),
        filters: {
          ...filters,
          tagMatch: filters.tagMatch ?? ("all" as const),
          trashed: filters.trashed ?? false,
        },
      };
      return current
        ? result(
            api.PATCH("/views/{id}", {
              params: {
                path: { id: current.id },
                header: revision(current.revision),
              },
              body,
            }),
          )
        : result(api.POST("/views", { params: { header: key }, body }));
    },
    onSuccess: (v) => {
      refresh();
      choose(v);
      close();
    },
  });
  const title = removing
    ? "Delete view"
    : current
      ? "Update view"
      : "Save view";
  return (
    <Modal title={title} close={close}>
      <form
        className="idea-form"
        onSubmit={(e) => {
          e.preventDefault();
          save.mutate(new FormData(e.currentTarget));
        }}
      >
        {removing ? (
          <p>Delete “{current?.name}”? Your ideas will stay in the library.</p>
        ) : (
          <>
            <label>
              View name
              <input
                required
                maxLength={240}
                name="name"
                defaultValue={current?.name}
              />
            </label>
            <p>
              Save the current search, filters and sort order. Matching ideas
              appear automatically.
            </p>
          </>
        )}
        {save.error && <p role="alert">{save.error.message}</p>}
        <button className="primary" disabled={save.isPending}>
          {title}
        </button>
      </form>
    </Modal>
  );
}
export function Views({
  search,
  filters,
}: {
  search: SearchState;
  filters: Filters;
}) {
  const [mode, show] = useState<"save" | "update" | "delete">();
  const navigate = useNavigate({ from: "/browse" });
  const { data, error } = useQuery({
    queryKey: ["views"],
    queryFn: async () => {
      const views: View[] = [];
      for (let page = 1; ; page++) {
        const batch = await result(
          api.GET("/views", { params: { query: { page, size: 100 } } }),
        );
        views.push(...batch.items);
        if (!batch.items.length || views.length >= batch.total) return views;
      }
    },
  });
  const current = data?.find((v) => v.id === search.view);
  function signature(value: Filters) {
    const sort = value.sort ?? "manual";
    return hashKey([
      {
        ...value,
        sort,
        order:
          value.order ??
          (sort === "manual" || sort === "title" ? "asc" : "desc"),
        tagMatch: value.tagMatch ?? "all",
        trashed: value.trashed ?? false,
      },
    ]);
  }
  const dirty = current && signature(current.filters) !== signature(filters);
  function choose(v?: View) {
    void navigate({
      search: v
        ? {
            ...v.filters,
            view: v.id,
          }
        : {},
      replace: true,
    });
  }
  return (
    <div className="view-tools">
      <select
        aria-label="Saved views"
        value={current?.id ?? ""}
        onChange={(e) => choose(data?.find((v) => v.id === e.target.value))}
      >
        <option value="">All ideas</option>
        {data?.map((v) => (
          <option key={v.id} value={v.id}>
            {v.name}
          </option>
        ))}
      </select>
      {current && (
        <details className="view-overflow" key={current.id}>
          <summary aria-label="View actions" title="View actions">
            <Ellipsis />
          </summary>
          <button
            className="link"
            onClick={(e) => {
              e.currentTarget.closest("details")!.open = false;
              show("delete");
            }}
          >
            <Trash2 />
            Delete view
          </button>
        </details>
      )}
      <div className="view-actions">
        <button className="link" onClick={() => show("save")}>
          <BookmarkPlus />
          Save as new
        </button>
        {dirty && (
          <>
            <button className="link" onClick={() => choose(current)}>
              Reapply
            </button>
            <button className="link" onClick={() => show("update")}>
              Update view
            </button>
          </>
        )}
      </div>
      {error && <span role="alert">{error.message}</span>}
      {mode && (
        <SaveDialog
          removing={mode === "delete"}
          current={mode === "save" ? undefined : current}
          filters={filters}

          close={() => show(undefined)}
          choose={choose}
        />
      )}
    </div>
  );
}

function dateValue(value: string | undefined, until: boolean) {
  if (!value) return "";
  const d = new Date(value);
  if (until) d.setDate(d.getDate() - 1);
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000)
    .toISOString()
    .slice(0, 10);
}
function boundary(value: string, until: boolean) {
  if (!value) return undefined;
  const d = new Date(value + "T00:00:00");
  if (until) d.setDate(d.getDate() + 1);
  return d.toISOString();
}
export function MoreFilters({
  search,
  change,
  tags,
}: {
  search: SearchState;
  change: Change;
  tags: Model["Tag"][];
}) {
  const [excluding, exclude] = useState(false);
  function choices(
    field: "status" | "priority" | "purpose",
    options: string[],
  ) {
    return (
      <div key={field} className="options">
        <strong>{field}</strong>
        {options.map((v) => {
          const list: string[] = search[field] ?? [];
          const selected = list.includes(v);
          const next = selected ? list.filter((t) => t !== v) : [...list, v];
          return (
            <button
              key={v}
              aria-pressed={selected}
              onClick={() =>
                change({ [field]: next.length ? next : undefined })
              }
            >
              {v}
            </button>
          );
        })}
      </div>
    );
  }
  return (
    <>
      {choices("status", statuses)}
      {!!tags.length && (
        <div className="options">
          <strong>Tags</strong>
          <select
            aria-label="Match tags"
            value={search.tagMatch ?? "all"}
            onChange={(e) =>
              change({ tagMatch: e.target.value === "any" ? "any" : undefined })
            }
          >
            <option value="all">Match all</option>
            <option value="any">Match any</option>
          </select>
          <label>
            <input
              type="checkbox"
              checked={excluding}
              onChange={(e) => exclude(e.target.checked)}
            />
            Exclude tags
          </label>
          {tags.map((t) => {
            const chosen = search.tag?.includes(t.id);
            const omitted = search.excludeTag?.includes(t.id);
            function changeTag() {
              const next = (key: "tag" | "excludeTag", add: boolean) => {
                const ids = (search[key] ?? []).filter((id) => id !== t.id);
                if (add) ids.push(t.id);
                return ids.length ? ids : undefined;
              };
              change({
                tag: next("tag", !excluding && !chosen && !omitted),
                excludeTag: next(
                  "excludeTag",
                  excluding && !omitted && !chosen,
                ),
              });
            }
            return (
              <button
                key={t.id}
                className={"tag-chip " + tagTone(t.name)}
                style={
                  t.color ? { borderLeft: "5px solid " + t.color } : undefined
                }
                aria-pressed={!!chosen || !!omitted}
                onClick={changeTag}
              >
                {omitted ? "Exclude · " : ""}
                {t.name}
                <small aria-hidden="true"> {t.usageCount}</small>
              </button>
            );
          })}
        </div>
      )}
      <details className="advanced-filters">
        <summary>Priority, purpose and content</summary>
        {choices("priority", priorities)}
        {choices("purpose", purposes)}
        {(
          [
            ["hasResearch", "Has research"],
            ["hasCompetition", "Has competition"],
            ["hasMockup", "Has mockup"],
          ] as const
        ).map(([field, label]) => (
          <label key={field}>
            <input
              type="checkbox"
              checked={!!search[field]}
              onChange={(e) =>
                change({ [field]: e.target.checked || undefined })
              }
            />
            {label}
          </label>
        ))}
        <label>
          Untouched days
          <input
            min={1}
            placeholder="Any"
            type="number"
            value={search.untouchedDays ?? ""}
            onChange={(e) =>
              change({ untouchedDays: Number(e.target.value) || undefined })
            }
          />
        </label>
      </details>
      <details className="ranges">
        <summary>Scores, searches and dates</summary>
        <div>
          {numeric.map((field) => (
            <fieldset key={field}>
              <legend>
                {field === "monthlySearches"
                  ? "Monthly searches"
                  : dimensions[field]}
              </legend>
              {(["Min", "Max"] as const).map((edge) => {
                const k = `${field}${edge}` as const;
                return (
                  <label key={k}>
                    {edge}
                    <input
                      type="number"
                      aria-label={field + " " + edge}
                      min={field === "monthlySearches" ? 0 : 1}
                      max={field === "monthlySearches" ? undefined : 5}
                      value={search[k] ?? ""}
                      onChange={(e) =>
                        change({
                          [k]: e.target.value
                            ? Number(e.target.value)
                            : undefined,
                        })
                      }
                    />
                  </label>
                );
              })}
            </fieldset>
          ))}
          {ranges.map((field) => (
            <fieldset key={field}>
              <legend>
                {field === "researched" ? "Last researched" : field}
              </legend>
              {(["From", "Until"] as const).map((edge) => {
                const k = `${field}${edge}` as const;
                return (
                  <label key={k}>
                    {edge === "From" ? "From" : "Through"}
                    <input
                      type="date"
                      value={dateValue(search[k], edge === "Until")}
                      onChange={(e) =>
                        change({
                          [k]: boundary(e.target.value, edge === "Until"),
                        })
                      }
                    />
                  </label>
                );
              })}
            </fieldset>
          ))}
        </div>
      </details>
    </>
  );
}
