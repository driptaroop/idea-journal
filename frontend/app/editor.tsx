import { useDraft, useResume } from "./drafts";
import { useRef, useState, useEffect } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { Check } from "lucide-react";
import { Modal } from "../shared/modal";
import { IconPicker } from "../shared/idea-icons";
import { TagEditor, mergeTags } from "../shared/tags";
import {
  api,
  result,
  newKey,
  refresh,
  revision,
  useTags,
  priorities,
  purposes,
  statuses,
  type Idea,
  type Model,
  type Source,
} from "./api";

function spark(text: string) {
  const trimmed = text.trim();
  try {
    const url = new URL(trimmed);
    if (["https:", "http:"].includes(url.protocol) && !/\s/.test(trimmed))
      return { title: url.hostname, source: { url: trimmed } };
  } catch {
    /* Plain text is preserved as a quotation. */
  }
  return {
    title: Array.from(trimmed.split("\n")[0]).slice(0, 100).join(""),
    source: { quote: text },
  };
}

type Props = { idea?: Idea; close: () => void };
const detailFields = [
  "description",
  "problem",
  "audience",
  "solution",
  "gap",
  "differentiation",
  "whyBuild",
  "whyNotBuild",
  "risks",
  "notes",
] as const;
const labels = {
  description: "Description",
  problem: "Problem",
  audience: "Audience",
  solution: "Solution",
  gap: "Gap",
  differentiation: "Differentiation",
  whyBuild: "Why build it?",
  whyNotBuild: "Why not?",
  risks: "Risks",
  notes: "Notes",
};
export { detailFields, labels };

export function Editor({ idea, close }: Props) {
  const navigate = useNavigate();
  const tags = useTags();
  if (!tags.data)
    return (
      <Modal title="Idea" close={close}>
        {tags.error ? (
          <p role="alert">{tags.error.message}</p>
        ) : (
          "Loading tags…"
        )}
      </Modal>
    );
  return (
    <IdeaForm
      idea={idea}
      tags={tags.data}
      close={close}
      saved={(id) => {
        close();
        void navigate({ to: "/ideas/$ideaId", params: { ideaId: id } });
      }}
    />
  );
}

function DuplicateHint({ title, id }: { title: string; id?: string }) {
  const [q, set] = useState("");
  useEffect(() => {
    const timer = setTimeout(() => set(title.trim()), 300);
    return () => clearTimeout(timer);
  }, [title]);
  const { data } = useQuery({
    queryKey: ["library", "duplicates", q],
    enabled: !!q,
    queryFn: () =>
      result(api.GET("/ideas", { params: { query: { q, size: 30 } } })),
  });
  if (
    !q ||
    q !== title.trim() ||
    !data?.items.some(
      (item) => item.id !== id && item.title.toLowerCase() === q.toLowerCase(),
    )
  )
    return null;
  return (
    <small role="status">
      An idea with this title already exists. You can still save this one.
    </small>
  );
}
function IdeaForm({
  idea,
  tags,
  close,
  saved,
}: Props & { tags: Model["Tag"][]; saved: (id: string) => void }) {
  // Keep the initial revision even if a background refetch observes a newer edit.
  const [original] = useState(idea);
  const patched = useRef<Idea | undefined>(undefined);
  const resume = useResume();
  const [icon, setIcon] = useState<Model["IdeaIcon"]>(
    resume?.extra.icon ?? original?.icon ?? "document",
  );
  const [selected, setSelected] = useState(
    resume?.extra.selected ??
      tags.filter((t) => original?.tagIds.includes(t.id)).map((t) => t.name),
  );
  const [query, setQuery] = useState(resume?.extra.query ?? "");
  const [text, setText] = useState(resume?.extra.text ?? "");
  const [title, setTitle] = useState(
    resume?.values.title?.[0] ?? original?.title ?? "",
  );
  const [key] = useState(resume?.extra.key ?? newKey);
  const draft = useDraft({
    kind: "idea",
    idea: original,
    item: original,
    extra: { icon, selected, query, text, key },
  });
  const pending = useRef(new Map<string, ReturnType<typeof newKey>>());
  function keyFor(body: unknown) {
    const key = JSON.stringify(body);
    if (!pending.current.has(key)) pending.current.set(key, newKey());
    return pending.current.get(key)!;
  }
  const save = useMutation({
    mutationFn: async (form: FormData) => {
      const get = (k: string) => String(form.get(k) ?? "");
      const title = get("title").trim() || spark(text).title;
      if (!title) throw new Error("Enter a title, link or quotation.");
      const names = mergeTags(
        selected,
        query,
        tags.map((t) => t.name),
      );
      const tagIds: string[] = [];
      for (const name of names) {
        const found = tags.find((t) => t.name === name);
        const tag =
          found ??
          (await result(
            api.POST("/tags", {
              params: { header: keyFor({ name }) },
              body: { name },
            }),
          ));
        if (!tagIds.includes(tag.id)) tagIds.push(tag.id);
      }
      const priority = get("priority") as Model["Priority"] | "";
      const fields = {
        title,
        icon,
        tagIds,
        summary: get("summary"),
        favorite: form.has("favorite"),
        purpose: form.getAll("purpose") as Model["Purpose"][],
        ...Object.fromEntries(detailFields.map((k) => [k, get(k)])),
      };
      const sources: Source[] = [];
      for (const [index, source] of (
        (original?.sources ?? []) as Source[]
      ).entries()) {
        const next = { ...source };
        for (const field of ["url", "name", "quote"] as const) {
          if (source[field] === undefined) continue;
          const value = get("source-" + index + "-" + field).trim();
          if (value) next[field] = value;
          else delete next[field];
        }
        if (Object.keys(next).length) sources.push(next);
      }
      if (text.trim()) sources.push(spark(text).source);
      if (original) {
        const body: Model["EditIdea"] = {
          ...fields,
          priority: priority || null,
          reviewDate: get("reviewDate") || null,
        };
        if (text.trim() || original.sources?.length) body.sources = sources;
        // Avoid recording unrelated content edits for a metadata-only save.
        for (const k of Object.keys(body) as (keyof typeof body)[]) {
          const initial = (patched.current ?? original)[k as keyof Idea];
          const value = body[k];
          if (
            JSON.stringify(initial) === JSON.stringify(value) ||
            (initial == null &&
              (value === "" ||
                value === null ||
                (Array.isArray(value) && value.length === 0)))
          )
            delete body[k];
        }
        let current = patched.current ?? original;
        if (Object.keys(body).length) {
          current = await result(
            api.PATCH("/ideas/{ideaId}", {
              params: {
                path: { ideaId: current.id },
                header: revision(current.revision),
              },
              body,
            }),
          );
          patched.current = current;
          refresh();
        }
        const status = get("status") as Idea["status"];
        const note = get("decision").trim();
        if (status === current.status && !note) return current;
        const decision = { status, note: note || undefined };
        try {
          return await result(
            api.POST("/ideas/{ideaId}/status", {
              params: {
                path: { ideaId: current.id },
                header: {
                  ...keyFor({ decision, revision: current.revision }),
                  ...revision(current.revision),
                },
              },
              body: decision,
            }),
          );
        } catch (error) {
          if (patched.current)
            throw Error(
              "Idea details saved. The decision could not be confirmed. " +
                (error instanceof Error ? error.message : ""),
            );
          throw error;
        }
      }
      const body: Model["NewIdea"] = {
        ...fields,
        sources,
        priority: priority || undefined,
      };
      return result(api.POST("/ideas", { params: { header: key }, body }));
    },
    networkMode: "always",
    onSuccess: async (idea) => {
      await draft.saved();
      refresh();
      saved(idea.id);
    },
  });
  return (
    <Modal
      title={original ? "Edit idea" : "New idea"}
      close={() => {
        if (!save.isPending) close();
      }}
    >
      <form
        ref={draft.ref}
        className="idea-form"
        onSubmit={(e) => {
          e.preventDefault();
          save.mutate(new FormData(e.currentTarget));
        }}
      >
        {!original && (
          <label>
            Link or quotation
            <textarea
              value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder="What sparked this idea?"
              rows={2}
            />
          </label>
        )}
        <label>
          Title
          <input
            name="title"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            maxLength={240}
            placeholder={spark(text).title || "Give it a name"}
            required={!text.trim()}
          />
        </label>
        <DuplicateHint
          id={original?.id}
          title={title.trim() || spark(text).title}
        />
        <div className="form-pair">
          <IconPicker value={icon} onChange={setIcon} />
        </div>
        <details className="capture-details" open={!!original || !!resume}>
          <summary>{original ? "Idea details" : "Add details"}</summary>
          <label className="favorite-check">
            <input
              name="favorite"
              type="checkbox"
              defaultChecked={original?.favorite}
            />
            Favorite
          </label>
          <label>
            Summary
            <textarea
              name="summary"
              defaultValue={original?.summary}
              rows={2}
            />
          </label>
          <TagEditor
            selected={selected}
            known={tags.map((t) => t.name)}
            query={query}
            onChange={(names, query) => {
              setSelected(names);
              setQuery(query);
            }}
          />
          <div className="form-pair">
            <label>
              Priority
              <select name="priority" defaultValue={original?.priority ?? ""}>
                <option value="">None</option>
                {priorities.map((p) => (
                  <option key={p}>{p}</option>
                ))}
              </select>
            </label>
            {original && (
              <label>
                Review date
                <input
                  name="reviewDate"
                  type="date"
                  defaultValue={original.reviewDate ?? ""}
                />
              </label>
            )}
          </div>
          {original && (
            <>
              <label>
                Status
                <select name="status" defaultValue={original.status}>
                  {statuses.map((st) => (
                    <option key={st}>{st}</option>
                  ))}
                </select>
              </label>
              <label>
                Decision note
                <textarea
                  name="decision"
                  placeholder="Add a note to decision history"
                  rows={2}
                />
              </label>
              <button
                type="button"
                className="link"
                onClick={() => {
                  const input =
                    draft.ref.current?.querySelector<HTMLInputElement>(
                      "[name=reviewDate]",
                    );
                  if (input) {
                    const now = new Date();
                    input.value = new Date(
                      now.valueOf() - now.getTimezoneOffset() * 60000,
                    )
                      .toISOString()
                      .slice(0, 10);
                    input.dispatchEvent(new Event("input", { bubbles: true }));
                  }
                }}
              >
                Review today
              </button>
              {((original.sources ?? []) as Source[]).map((src, i) => (
                <fieldset key={i}>
                  <legend>Original source {i + 1}</legend>
                  {(["name", "quote", "url"] as const).map(
                    (field) =>
                      src[field] !== undefined && (
                        <label key={field}>
                          {field === "url"
                            ? "URL"
                            : field === "quote"
                              ? "Quotation"
                              : "Name"}
                          {field === "quote" ? (
                            <textarea
                              name={"source-" + i + "-" + field}
                              defaultValue={src[field]}
                            />
                          ) : (
                            <input
                              type={field === "url" ? "url" : "text"}
                              name={"source-" + i + "-" + field}
                              defaultValue={src[field]}
                            />
                          )}
                        </label>
                      ),
                  )}
                </fieldset>
              ))}
            </>
          )}
          <details open={!!original}>
            <summary>Purpose and details</summary>
            <fieldset>
              <legend>Purpose</legend>
              {purposes.map((p) => (
                <label key={p}>
                  <input
                    type="checkbox"
                    name="purpose"
                    value={p}
                    defaultChecked={original?.purpose?.includes(p)}
                  />
                  {p}
                </label>
              ))}
            </fieldset>
            {original && (
              <label>
                Add a link or quotation
                <textarea
                  value={text}
                  onChange={(e) => setText(e.target.value)}
                />
              </label>
            )}
            {detailFields.map((k) => (
              <label key={k}>
                {labels[k]}
                <textarea name={k} defaultValue={original?.[k]} rows={2} />
              </label>
            ))}
          </details>
        </details>
        {draft.notice}
        {!original && (
          <button
            type="button"
            disabled={save.isPending}
            className="link"
            onClick={async () => {
              await draft.saved();
              close();
            }}
          >
            Discard
          </button>
        )}
        {save.error && (
          <p role="alert">
            {save.error.message} Close and resume the local draft on Home to
            check for changes.
          </p>
        )}
        <button type="submit" className="primary" disabled={save.isPending}>
          <Check />
          {original ? "Save changes" : "Save idea"}
        </button>
      </form>
    </Modal>
  );
}

export function StatusForm({ idea, close }: Required<Props>) {
  const [original] = useState(idea);
  const [key] = useState(newKey);
  const save = useMutation({
    mutationFn: (form: FormData) =>
      result(
        api.POST("/ideas/{ideaId}/status", {
          params: {
            path: { ideaId: original.id },
            header: { ...key, ...revision(original.revision) },
          },
          body: {
            status: form.get("status") as Idea["status"],
            note: String(form.get("note") || "") || undefined,
          },
        }),
      ),
    onSuccess: () => {
      refresh();
      close();
    },
  });
  return (
    <Modal title="Change status" close={close}>
      <form
        className="idea-form"
        onSubmit={(e) => {
          e.preventDefault();
          save.mutate(new FormData(e.currentTarget));
        }}
      >
        <label>
          Status
          <select name="status" defaultValue={original.status}>
            {statuses.map((status) => (
              <option key={status}>{status}</option>
            ))}
          </select>
        </label>
        <label>
          Decision note
          <textarea name="note" />
        </label>
        {save.error && <p role="alert">{save.error.message}</p>}
        <button className="primary" disabled={save.isPending}>
          Save decision
        </button>
      </form>
    </Modal>
  );
}
