import { useEffect, useState } from "react";
import { Link, useNavigate } from "@tanstack/react-router";
import { useMutation } from "@tanstack/react-query";
import { Trash2, Undo2, X, Check, ArchiveRestore } from "lucide-react";
import {
  type Summary,
  type Model,
  api,
  result,
  newKey,
  refresh,
  revision,
  useTags,
  useIdeas,
  priorities,
  statuses,
} from "./api";
import { Modal } from "../shared/modal";
import { Glyph } from "../shared/idea-icons";
import { useSelection } from "./selection";

export function TrashAction({
  idea,
  mode,
}: {
  idea: Summary;
  mode: "trash" | "restore" | "purge";
}) {
  const [open, set] = useState(false);
  const { items, set: select } = useSelection();
  const navigate = useNavigate();
  const danger = mode === "purge";
  const label = danger
    ? "Delete permanently"
    : mode === "restore"
      ? "Restore"
      : "Move to Trash";
  const Icon = mode === "restore" ? Undo2 : Trash2;
  const [key] = useState(newKey);
  const save = useMutation({
    mutationFn: async () => {
      const params = {
        path: { ideaId: idea.id },
        header: revision(idea.revision),
      };
      if (mode === "trash")
        await result(api.DELETE("/ideas/{ideaId}", { params }));
      else if (danger)
        await result(
          api.DELETE("/ideas/{ideaId}/permanent", {
            params: { ...params, query: { confirm: "permanent" } },
          }),
        );
      else
        await result(
          api.POST("/ideas/{ideaId}/restore", {
            params: { ...params, header: { ...params.header, ...key } },
          }),
        );
    },
    onSuccess: async () => {
      set(false);
      if (mode !== "restore") select(items.filter((i) => i.id !== idea.id));
      if (mode === "trash") await navigate({ to: "/browse" });
      refresh();
    },
  });
  return (
    <>
      <button
        aria-label={label}
        title={label}
        className={
          danger
            ? "link danger"
            : mode === "trash"
              ? "icon trash-icon"
              : "subtle"
        }
        disabled={save.isPending}
        onClick={() => (mode === "restore" ? save.mutate() : set(true))}
      >
        <Icon />
        {mode !== "trash" && label}
      </button>
      {open ? (
        <Modal
          title={label}
          close={() => {
            if (!save.isPending) set(false);
          }}
        >
          <p>
            <strong>{idea.title}</strong>
          </p>
          <p>
            {danger
              ? "This permanently removes the idea, its research, files and history. You cannot undo this."
              : "You can restore this idea and all its research from Trash in the footer."}
          </p>
          {save.error && <p role="alert">{save.error.message}</p>}
          <div className="page-actions">
            <button
              className="subtle"
              disabled={save.isPending}
              onClick={() => set(false)}
            >
              Cancel
            </button>
            <button
              className="primary danger"
              disabled={save.isPending}
              onClick={() => save.mutate()}
            >
              {label}
            </button>
          </div>
        </Modal>
      ) : (
        save.error && <p role="alert">{save.error.message}</p>
      )}
    </>
  );
}

type Mode = Model["BulkEdit"]["action"] | "trash" | "restore";
export function useBulk(items: Summary[], trash = false) {
  const restoring = useState<Summary[]>([]);
  const shared = useSelection();
  const [selected, set] = trash
    ? restoring
    : ([shared.items, shared.set] as const);
  const [expanded, expand] = useState(false);
  const active = selected.length > 0;
  const [mode, choose] = useState<Mode>(trash ? "restore" : "favorite");
  const [confirmation, confirm] = useState<Summary[]>();
  const confirmed = confirmation === selected;
  function ask(value: boolean) {
    confirm(value ? selected : undefined);
  }
  const [message, tell] = useState("");

  const tags = useTags();
  const key = selected.map((t) => t.id);
  const matches = items.filter((i) => key.includes(i.id));
  const save = useMutation({
    mutationFn: async (f: FormData) => {
      const targets = selected.map(({ id, revision }) => ({ id, revision }));
      const params = { header: newKey() };
      if (mode === "restore")
        return result(
          api.POST("/ideas/bulk/restore", { params, body: { targets } }),
        );
      if (mode === "trash")
        return result(
          api.POST("/ideas/bulk/trash", { params, body: { targets } }),
        );
      const value = String(f.get("value"));
      const body: Model["BulkEdit"] = { targets, action: mode };
      if (mode === "favorite") body.favorite = value === "yes";
      else if (mode === "priority")
        body.priority = (value || null) as Model["Priority"] | null;
      else if (mode === "status") body.status = value as Model["Status"];
      else body.tagIds = [value];
      return result(api.POST("/ideas/bulk/edit", { params, body }));
    },
    onSuccess: (rows) => {
      const errors = rows.filter((v) => v.error);
      const ok = rows.filter((v) => !v.error).map((v) => v.id);

      tell(
        ok.length +
          " of " +
          rows.length +
          " saved. " +
          errors
            .map(
              (e) =>
                (selected.find((i) => i.id === e.id)?.title ?? "Idea") +
                " — " +
                e.error?.detail,
            )
            .join(" "),
      );
      set([]);
      expand(false);
      ask(false);
      refresh();
    },
  });
  function clear() {
    set([]);
    tell("");
    ask(false);
    save.reset();
    expand(false);
  }
  function show(action: Mode) {
    expand(!expanded || mode !== action);
    choose(action);
    ask(false);
    save.reset();
  }
  const checkbox = (item: Summary) => (
    <input
      type="checkbox"
      className="select-idea"
      aria-label={"Select " + item.title}
      checked={key.includes(item.id)}
      disabled={
        save.isPending || (!key.includes(item.id) && selected.length >= 100)
      }
      onChange={() => {
        ask(false);
        tell("");
        if (key.length === 1 && key.includes(item.id)) expand(false);
        set(
          key.includes(item.id)
            ? selected.filter((v) => v.id !== item.id)
            : [...selected, item],
        );
      }}
    />
  );
  const controls = !active ? (
    message && <p role="status">{message}</p>
  ) : (
    <form
      className="batch-bar"
      aria-label="Selection actions"
      onSubmit={(e) => {
        e.preventDefault();
        if (save.isPending) return;
        if (mode === "trash" && !confirmed) {
          ask(true);
          return;
        }
        save.mutate(new FormData(e.currentTarget));
      }}
    >
      <div className="batch-choices">
        <strong>{selected.length} selected</strong>
        {!trash && (
          <>
            {selected.length >= 2 && selected.length <= 4 && (
              <button
                type="button"
                className="link"
                aria-label={"Compare (" + selected.length + ")"}
                onClick={shared.compare}
              >
                Compare<span className="batch-count"> ({selected.length})</span>
              </button>
            )}
            <button
              type="button"
              className="link"
              aria-expanded={expanded && mode === "add_tags"}
              onClick={() => show("add_tags")}
            >
              Tag
            </button>
            <button
              type="button"
              className="link"
              aria-expanded={expanded && mode === "status"}
              onClick={() => show("status")}
            >
              Status
            </button>
            <button
              type="button"
              className="link"
              aria-expanded={
                expanded && mode !== "status" && mode !== "add_tags"
              }
              onClick={() => show("favorite")}
            >
              More
            </button>
          </>
        )}
        <button
          type="button"
          onClick={clear}
          aria-label="Clear selection"
          title="Clear selection"
          className="icon"
        >
          <X />
        </button>
      </div>
      {(expanded || trash) && (
        <>
          <label>
            <input
              type="checkbox"
              checked={!!items.length && matches.length === items.length}
              disabled={save.isPending}
              onChange={(e) => {
                ask(false);
                const other = selected.filter(
                  (v) => !items.some((i) => i.id === v.id),
                );
                set(
                  e.target.checked ? [...other, ...items].slice(0, 100) : other,
                );
              }}
            />{" "}
            This page
          </label>
          {!trash && (
            <>
              <select
                aria-label="Bulk action"
                value={mode}
                onChange={(e) => {
                  choose(e.target.value as Mode);
                  ask(false);
                }}
              >
                <option value="favorite">Favorites</option>
                <option value="priority">Set priority</option>
                <option value="status">Set status</option>
                <option value="add_tags">Add tag</option>
                <option value="remove_tags">Remove tag</option>
                <option value="trash">Move to Trash</option>
              </select>
              {mode !== "trash" && (
                <select
                  key={mode}
                  aria-label="Action value"
                  name="value"
                  required={mode !== "priority"}
                >
                  {mode === "favorite" ? (
                    <>
                      <option value="yes">Add to favorites</option>
                      <option value="no">Remove from favorites</option>
                    </>
                  ) : mode === "priority" ? (
                    <>
                      <option value="">None</option>
                      {priorities.map((v) => (
                        <option key={v}>{v}</option>
                      ))}
                    </>
                  ) : mode === "status" ? (
                    statuses.map((v) => <option key={v}>{v}</option>)
                  ) : (
                    <>
                      <option value="">Choose tag</option>
                      {tags.data?.map((v) => (
                        <option key={v.id} value={v.id}>
                          {v.name}
                        </option>
                      ))}
                    </>
                  )}
                </select>
              )}
            </>
          )}
          <button
            type="submit"
            className={confirmed ? "primary danger" : "primary"}
            disabled={save.isPending || !selected.length}
          >
            <Check />
            {trash
              ? "Restore selected"
              : confirmed
                ? "Confirm move to Trash"
                : "Apply"}
          </button>
        </>
      )}
      {save.error && <span role="alert">{save.error.message}</span>}
    </form>
  );
  return { active, controls, checkbox };
}

export function Trash() {
  const [page, set] = useState(1);
  const { data, error } = useIdeas({
    trashed: true,
    sort: "updatedAt",
    page,
    size: 20,
  });
  const bulk = useBulk(data?.items ?? [], true);
  useEffect(() => {
    if (data && !data.items.length && page > 1) set(page - 1);
  }, [page, data]);
  return (
    <main className="live-page">
      <div className="live-heading">
        <h1>
          <Trash2 /> Trash <small>{data?.total}</small>
        </h1>
        <div className="page-actions">
          <Link to="/browse">Back to library</Link>
        </div>
      </div>
      <p className="quiet">
        Ideas stay here until you restore or permanently delete them.
      </p>
      {bulk.controls}
      {error ? (
        <p role="alert">{error.message}</p>
      ) : !data ? (
        <p>Opening Trash…</p>
      ) : !data.total ? (
        <div className="welcome">
          <ArchiveRestore />
          <h2>Trash is empty</h2>
        </div>
      ) : (
        data.items.map((i) => (
          <article key={i.id} className="trash-row">
            {bulk.checkbox(i)}
            <Glyph idea={i} />
            <div>
              <h2>{i.title}</h2>
              <small>
                Moved to Trash {new Date(i.trashedAt!).toLocaleDateString()}
              </small>
            </div>
            {!bulk.active && (
              <div className="page-actions">
                <TrashAction idea={i} mode="restore" />
                <TrashAction idea={i} mode="purge" />
              </div>
            )}
          </article>
        ))
      )}
      {data && data.total > data.size && (
        <div className="page-actions">
          <button disabled={page <= 1} onClick={() => set(page - 1)}>
            Previous
          </button>
          <span>Page {page}</span>
          <button
            disabled={page * data.size >= data.total}
            onClick={() => set(page + 1)}
          >
            Next
          </button>
        </div>
      )}
    </main>
  );
}
