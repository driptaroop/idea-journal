import { useDraft, useResume, type Input } from "../drafts";
import { lazy, Suspense, useState, type ReactNode } from "react";
import { useMutation } from "@tanstack/react-query";
import { Trash2, Check, Plus, X } from "lucide-react";
import Markdown from "react-markdown";
import { Modal } from "../../shared/modal";
import { randomUUID } from "../../shared/uuid";
import {
  api,
  result,
  refresh,
  revision,
  type Idea,
  type Model,
  type Source,
} from "../api";

export type Close = { close: () => void };
export const text = (f: FormData, name: string) =>
  String(f.get(name) ?? "").trim();
export const titleCase = (s: string) =>
  s[0].toUpperCase() + s.slice(1).replaceAll("_", " ");
export const params = (
  ideaId: string,
  item: { id: string; revision: number },
) => ({ path: { ideaId, id: item.id }, header: revision(item.revision) });
export const removeParams = (
  ideaId: string,
  item: { id: string; revision: number },
) => ({ ...params(ideaId, item), query: { confirm: "permanent" as const } });
export const editIdea = (idea: Idea, body: Model["EditIdea"]) =>
  result(
    api.PATCH("/ideas/{ideaId}", {
      params: { path: { ideaId: idea.id }, header: revision(idea.revision) },
      body,
    }),
  );
export function Sheet({
  title,
  children,
  save,
  close,
  label = "Save",
  danger = false,
  draft,
}: Close & {
  title: string;
  children: ReactNode;
  save: (f: FormData) => Promise<unknown>;
  label?: string;
  danger?: boolean;
  draft?: Input;
}) {
  const local = useDraft(draft);
  const action = useMutation({
    networkMode: "always",
    mutationFn: save,
    onSuccess: async () => {
      await local.saved();
      close();
    },
    onSettled: refresh,
  });
  return (
    <Modal
      title={title}
      close={() => {
        if (!action.isPending) close();
      }}
    >
      <form
        ref={local.ref}
        className="idea-form research-form"
        onSubmit={(e) => {
          e.preventDefault();
          action.mutate(new FormData(e.currentTarget));
        }}
      >
        <fieldset className="research-fields" disabled={action.isPending}>
          {children}
        </fieldset>
        {local.notice}
        {action.error && (
          <p role="alert">
            {action.error.message}
            {draft &&
              " Close and resume your draft on Home to check for changes."}
          </p>
        )}
        <button
          type="submit"
          className={danger ? "primary danger" : "primary"}
          disabled={action.isPending}
        >
          <Check />
          {action.isPending ? "Saving…" : label}
        </button>
      </form>
    </Modal>
  );
}
export function Remove({
  name,
  remove,
}: {
  name: string;
  remove: () => Promise<unknown>;
}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        className="icon danger"
        aria-label={"Delete " + name}
        title={"Delete " + name}
        onClick={() => setOpen(true)}
      >
        <Trash2 />
      </button>
      {open && (
        <Sheet
          title="Confirm deletion"
          label="Delete permanently"
          danger
          close={() => setOpen(false)}
          save={remove}
        >
          <p>Delete “{name}” permanently? This cannot be undone.</p>
        </Sheet>
      )}
    </>
  );
}
export function Action({
  children,
  run,
  label,
}: {
  children: ReactNode;
  run: () => Promise<unknown>;
  label?: string;
}) {
  const action = useMutation({ mutationFn: run, onSettled: refresh });
  return (
    <>
      <button
        className="subtle"
        disabled={action.isPending}
        aria-label={label}
        onClick={() => action.mutate()}
      >
        {children}
      </button>
      {action.error && <p role="alert">{action.error.message}</p>}
    </>
  );
}
export function Field({
  label,
  name,
  initial,
  required,
  type = "text",
  placeholder,
}: {
  label: string;
  name: string;
  initial?: string | number;
  type?: string;
  required?: boolean;
  placeholder?: string;
}) {
  return (
    <label>
      {label}
      <input
        type={type}
        name={name}
        defaultValue={initial}
        required={required}
        placeholder={placeholder}
        maxLength={type === "text" ? 240 : undefined}
        step={type === "number" ? "any" : undefined}
        pattern={type === "url" ? "https?://.+" : undefined}
      />
    </label>
  );
}
const RichInput = lazy(() => import("./rich-input"));
export function Rich({
  value = "",
  label = "Notes",
}: {
  value?: string;
  label?: string;
}) {
  const initial = useResume()?.values.content?.[0] ?? value;
  return (
    <Suspense
      fallback={
        <label>
          {label}
          <textarea name="content" defaultValue={value} readOnly />
        </label>
      }
    >
      <RichInput initial={initial} label={label} />
    </Suspense>
  );
}
export function Copy({ value }: { value?: string }) {
  return value ? (
    <div className="note-copy">
      <Markdown
        skipHtml
        components={{
          img: ({ alt }) => <span>{alt}</span>,
          a: ({ href, children }) =>
            href && /^https?:\/\//i.test(href) ? (
              <a href={href} target="_blank" rel="noreferrer">
                {children}
              </a>
            ) : (
              <span>{children}</span>
            ),
        }}
      >
        {value}
      </Markdown>
    </div>
  ) : null;
}
export function Citation({ source }: { source: Source }) {
  return (
    <div className="citation">
      {source.quote && <blockquote>{source.quote}</blockquote>}
      {source.url ? (
        <a href={source.url} target="_blank" rel="noreferrer">
          {source.name || source.url}
        </a>
      ) : (
        source.name
      )}
    </div>
  );
}
export function Sources({ items }: { items?: unknown[] }) {
  return (
    <>
      {(items as Source[] | undefined)?.map((source, i) => (
        <Citation key={i} source={source} />
      ))}
    </>
  );
}
export function SourceFields({ sources = [] }: { sources?: unknown[] }) {
  const saved = useResume()?.values;
  const [rows, set] = useState(() =>
    (saved
      ? (saved.sourceName ?? []).map((name, i) => ({
          name,
          url: saved.sourceUrl?.[i],
          quote: saved.sourceQuote?.[i],
        }))
      : (sources as Source[])
    ).map((s) => ({ id: randomUUID(), ...s })),
  );
  return (
    <div className="sources">
      {rows.map((src, i) => (
        <fieldset key={src.id} className="research-fields inset">
          <legend>Source {i + 1}</legend>
          <Field label="Source name" name="sourceName" initial={src.name} />
          <Field
            label="Source URL"
            name="sourceUrl"
            type="url"
            initial={src.url}
          />
          <label>
            Quotation
            <textarea name="sourceQuote" defaultValue={src.quote} />
          </label>
          <button
            type="button"
            className="link"
            onClick={() => set(rows.filter((s) => s.id !== src.id))}
          >
            <X />
            Remove source
          </button>
        </fieldset>
      ))}
      <button
        type="button"
        className="subtle"
        onClick={() => set([...rows, { id: randomUUID() }])}
      >
        <Plus />
        Add source
      </button>
    </div>
  );
}
export function sources(f: FormData) {
  const get = (k: string, i: number) =>
    String(f.getAll(k)[i]).trim() || undefined;
  return f
    .getAll("sourceName")
    .map((_, i) => ({
      name: get("sourceName", i),
      url: get("sourceUrl", i),
      quote: get("sourceQuote", i),
    }))
    .filter((s) => s.name || s.url || s.quote);
}
export async function allPages<T>(
  load: (page: number) => Promise<{ items: T[]; total: number }>,
) {
  const rows: T[] = [];
  for (let page = 1; ; page++) {
    const batch = await load(page);
    rows.push(...batch.items);
    if (!batch.items.length || rows.length >= batch.total) return rows;
  }
}
