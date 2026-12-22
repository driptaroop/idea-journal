import {
  createContext,
  useContext,
  useLayoutEffect,
  useRef,
  useState,
  lazy,
  Suspense,
} from "react";
import {
  createStore,
  del,
  entries,
  get,
  promisifyRequest,
  set,
} from "idb-keyval";
import { useQuery } from "@tanstack/react-query";
import { NotebookPen, HardDrive, Trash2 } from "lucide-react";
import { randomUUID } from "../shared/uuid";
import { type Idea, type Model, queries, newKey } from "./api";

const storage = createStore("idea-journal-local-drafts", "drafts");

type Extra = {
  icon?: Model["IdeaIcon"];
  selected?: string[];
  query?: string;
  text?: string;
  topic?: Model["Topic"];
  metrics?: {
    id: ReturnType<typeof randomUUID>;
    metric: Model["Metric"] | undefined;
  }[];
  primary?: boolean;
  alternative?: string;
  files?: {
    pending: { file: File; key: ReturnType<typeof newKey>; caption: string }[];
    removed: Model["Attachment"][];
  };
  key?: ReturnType<typeof newKey>;
  link?: ReturnType<typeof newKey>;
};
type Kind = "idea" | "findings" | "sections" | "observations" | "competition";
export type Input = {
  kind: Kind;
  idea?: Idea;
  item?: { id: string; revision: number };
  extra?: Extra;
};
export type Draft = {
  key: string;
  kind: Kind;
  ideaId?: string;
  itemId?: string;
  revision?: number;
  name: string;
  when: number;
  values: Record<string, string[]>;
  extra: Extra;
};
export const ResumeContext = createContext<Draft | undefined>(undefined);
export const useResume = () => useContext(ResumeContext);
const ownerScope = () =>
  ":draft:" +
  encodeURIComponent(
    queries.getQueryData<Model["Session"]>(["session"])!.username,
  ) +
  ":";
const prefix = () => "idea-journal" + ownerScope();

// Earlier releases used a short namespace. Copy only this signed-in owner's
// drafts, including File objects. Never write to the source or import twice.
async function importDrafts(scope: string) {
  const marker = "imported:" + scope;
  if (!indexedDB.databases || (await get(marker, storage))) return;
  const previous = (await indexedDB.databases()).filter(
    (d) => d.version === 1 && /^[a-z]{3}-local-drafts$/.test(d.name ?? ""),
  );
  if (previous.length !== 1) return;
  const name = previous[0].name!;
  const oldScope = name.split("-")[0] + ownerScope();
  const source = createStore(name, "drafts");
  const drafts = await source<Draft[]>("readonly", (store) =>
    promisifyRequest(
      store.getAll(IDBKeyRange.bound(oldScope, oldScope + "\uffff")),
    ),
  );
  await storage("readwrite", async (store) => {
    if (await promisifyRequest(store.get(marker))) return;
    for (const draft of drafts) {
      if (
        !draft?.key?.startsWith(oldScope) ||
        !Object.hasOwn(labels, draft.kind) ||
        !draft.values
      )
        continue;
      const key = scope + draft.key.slice(oldScope.length);
      if ((await promisifyRequest(store.getKey(key))) === undefined)
        store.put({ ...draft, key }, key);
    }
    store.put(true, marker);
    await promisifyRequest(store.transaction);
  });
}

const invalidate = () =>
  void queries.invalidateQueries({ queryKey: ["drafts"] });
const labels: Record<Kind, string> = {
  idea: "Idea",
  findings: "Finding",
  sections: "Finding",
  observations: "Search demand",
  competition: "Competition",
};

export function useDraft(input?: Input) {
  const resume = useResume();
  const [key] = useState(() => resume?.key ?? prefix() + randomUUID());
  const ref = useRef<HTMLFormElement>(null);
  const latest = useRef(input);
  latest.current = input;
  const [state, show] = useState(resume ? "Saved on this device" : "");
  const finished = useRef(false);
  const pending = useRef(Promise.resolve());
  useLayoutEffect(() => {
    const form = ref.current;
    if (!input || !form) return;
    if (resume) {
      const offsets: Record<string, number> = {};
      for (const el of form.elements) {
        if (
          !(
            el instanceof HTMLInputElement ||
            el instanceof HTMLTextAreaElement ||
            el instanceof HTMLSelectElement
          ) ||
          !el.name ||
          el.name === "content" ||
          el.type === "file"
        )
          continue;
        const values = resume.values[el.name] ?? [];
        if (el instanceof HTMLInputElement && el.type === "checkbox") {
          el.checked = values.includes(el.value);
          continue;
        }
        const n = offsets[el.name] ?? 0;
        offsets[el.name] = n + 1;
        if (values[n] !== undefined) el.value = values[n];
      }
    }
    let queued = false;
    function schedule(e: Event) {
      if (
        e.type === "click" &&
        !(e.target as Element).closest("button[type=button]")
      )
        return;
      if (queued) return;
      queued = true;
      setTimeout(() => {
        queued = false;
        if (
          finished.current ||
          !ref.current ||
          !latest.current ||
          ref.current.querySelector("fieldset[disabled]")
        )
          return;
        const { idea, kind, item, extra = {} } = latest.current;
        const values: Record<string, string[]> = {};
        for (const [k, v] of new FormData(ref.current))
          if (typeof v === "string") (values[k] ??= []).push(v);
        const name =
          values.title?.[0] ||
          values.name?.[0] ||
          values.keyword?.[0] ||
          extra.text ||
          idea?.title ||
          "Untitled";
        const draft: Draft = {
          key,
          kind,
          name: name.slice(0, 120),
          when: Date.now(),
          ideaId: idea?.id,
          itemId: item?.id,
          revision: resume?.revision ?? item?.revision,
          values,
          extra,
        };
        show("Saving on this device…");
        pending.current = set(key, draft, storage)
          .then(() => {
            show("Saved on this device");
            invalidate();
          })
          .catch(() => show("Could not save locally. Keep this editor open."));
      });
    }
    for (const type of ["input", "change", "click", "draftchange"])
      form.addEventListener(type, schedule);
    return () => {
      for (const type of ["input", "change", "click", "draftchange"])
        form.removeEventListener(type, schedule);
    };
  }, [key]);
  async function saved() {
    if (!input) return;
    finished.current = true;
    await pending.current;
    try {
      await del(key, storage);
    } catch {
      // A local storage failure must not turn a confirmed write into a retry.
      show("Library saved. Discard the local draft if it remains on Home.");
    } finally {
      invalidate();
    }
  }
  return {
    ref,
    saved,
    notice: state && (
      <small className="draft-status" role="status">
        <HardDrive /> {state}
        {state === "Saved on this device" &&
          " · Submit to save to the library."}
      </small>
    ),
  };
}

const Resume = lazy(() => import("./resume"));
export function DraftShelf() {
  const [draft, open] = useState<Draft>();
  const [discard, ask] = useState<string>();
  const scope = prefix();
  const [importFailed, setImportFailed] = useState(false);
  const { data, error } = useQuery({
    queryKey: ["drafts", scope],
    networkMode: "always",
    queryFn: async () => {
      try {
        await importDrafts(scope);
        setImportFailed(false);
      } catch {
        setImportFailed(true);
      }
      return (await entries<string, Draft>(storage))
        .filter(([k]) => typeof k === "string" && k.startsWith(scope))
        .map(([, d]) => d)
        .sort((a, b) => b.when - a.when);
    },
  });
  if (error)
    return <p role="alert">Local drafts are unavailable in this browser.</p>;
  if (!data?.length && !draft && !importFailed) return null;
  return (
    <section className="draft-list">
      {importFailed && (
        <p role="alert">Could not copy earlier drafts. Reload to try again.</p>
      )}
      <h2>
        <NotebookPen />
        On this device
      </h2>
      {data?.map((d) => (
        <div key={d.key} className="draft-row">
          <div>
            <strong>{d.name}</strong>
            <small>
              {labels[d.kind]} draft · {new Date(d.when).toLocaleString()}
            </small>
          </div>
          {discard === d.key ? (
            <>
              <button className="subtle" onClick={() => ask(undefined)}>
                Cancel
              </button>
              <button
                className="primary danger"
                onClick={async () => {
                  await del(d.key, storage);
                  invalidate();
                  ask(undefined);
                }}
              >
                Discard draft
              </button>
            </>
          ) : (
            <>
              <button className="subtle" onClick={() => open(d)}>
                Resume draft
              </button>
              <button
                className="icon danger"
                aria-label={"Discard draft " + d.name}
                onClick={() => ask(d.key)}
              >
                <Trash2 />
              </button>
            </>
          )}
        </div>
      ))}
      {draft && (
        <Suspense fallback={<p>Opening draft…</p>}>
          <Resume draft={draft} close={() => open(undefined)} />
        </Suspense>
      )}
    </section>
  );
}
