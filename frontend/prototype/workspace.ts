import { archiveActivity, type Archive } from "./activity";
import { comparisonIds, useNavigation } from "./navigation";
import { mergeTags } from "./tags";
import { clearUploads, saveFindingFiles, deleteUpload } from "./uploads";
import { useEffect, useRef, useState } from "react";
import {
  blank,
  calendarDate,
  reviewSamples,
  sampleIds,
  workTime,
  countNew,
  newId,
  searchText,
  seed,
  titleFor,
  topics,
  type Implementation,
  type ResearchTask,
  type Idea,
  type Finding,
  type UploadedMockup,
} from "./data";
export const variants = { A: "Catalogue", B: "Reader", C: "Board" };
export type Variant = keyof typeof variants;
const prefix = "idea-journal-m0-";
function read<T>(key: string, initial: () => T): T {
  const value = localStorage.getItem(prefix + key);
  return value ? JSON.parse(value) : initial();
}
function store(key: string, value: unknown) {
  localStorage.setItem(prefix + key, JSON.stringify(value));
}
export function useStored<T>(key: string, initial: () => T) {
  const [state, set] = useState<T>(() => read(key, initial));
  function update(value: T) {
    store(key, value);
    set(value);
  }
  useEffect(() => {
    function sync(e: StorageEvent) {
      if (e.key === prefix + key && e.newValue) set(JSON.parse(e.newValue));
    }
    window.addEventListener("storage", sync);
    return () => window.removeEventListener("storage", sync);
  }, [key]);
  return [state, update] as const;
}

export function useTheme() {
  const [theme, saveTheme] = useStored<"system" | "dark" | "light">(
    "theme",
    () => "system",
  );
  const skipFade = useRef(true);
  function setTheme(next: typeof theme, keyboard = false) {
    if (next === theme) return;
    skipFade.current = keyboard;
    saveTheme(next);
  }
  useEffect(() => {
    const media = matchMedia("(prefers-color-scheme: dark)");
    const root = document.documentElement;
    function applyTheme() {
      const palette =
        theme === "system" ? (media.matches ? "dark" : "light") : theme;
      const immediate = skipFade.current;
      skipFade.current = false;
      if (root.dataset.theme === palette) return;
      const update = () => {
        root.dataset.theme = palette;
      };
      if (immediate || !document.startViewTransition) update();
      else document.startViewTransition(update);
    }
    applyTheme();
    if (theme === "system") media.addEventListener("change", applyTheme);
    return () => media.removeEventListener("change", applyTheme);
  }, [theme]);
  return { theme, setTheme };
}

export const initial = {
  q: "",
  group: "All ideas",
  include: [] as string[],
  exclude: [] as string[],
  any: false,
  status: "",
  sort: "Manual",
};
export type Filter = typeof initial;
type Editor =
  | { type: "idea"; base: Idea; value: Idea; tagQuery?: string }
  | { type: "finding"; id: string; base?: Finding; value: Finding };
type Popup =
  | { type: "filters" | "picker" | "demo" | "menu" }
  | { type: "source"; item: Finding }
  | {
      type: "mock";
      ideaId: string;
      index: number;
      deleting?: boolean;
      imageId?: string;
      caption?: string;
    };
type Capture = {
  icon?: Idea["icon"];
  title: string;
  source: string;
  id: string;
};
export const comparingDesigns =
  import.meta.env.DEV && new URLSearchParams(location.search).has("variant");
function currentVariant() {
  const k = new URLSearchParams(location.search).get("variant");
  return k === "A" || k === "C" ? k : "B";
}
const emptyCapture = (): Capture => ({ title: "", source: "", id: newId() });
function useToday() {
  const [today, setToday] = useState(() => calendarDate());
  useEffect(() => {
    let timer: number;
    function refresh() {
      setToday(calendarDate());
      const midnight = new Date();
      midnight.setHours(24, 0, 0, 0);
      window.clearTimeout(timer);
      timer = window.setTimeout(refresh, midnight.getTime() - Date.now());
    }
    refresh();
    window.addEventListener("focus", refresh);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("focus", refresh);
    };
  }, []);
  return today;
}

export function useWorkspace(logout: () => void) {
  const [variant, setV] = useState<Variant>(currentVariant);
  // Earlier prototypes stored the array directly. Keep archived counts and
  // records in the same write so a purge cannot double-count activity.
  const today = useToday();
  type Library = {
    records: Idea[];
    archive: Archive;
    reviewSamplesAdded?: boolean;
  };
  const [stored, writeLibrary] = useStored<Idea[] | Library>("ideas", seed);
  const library: Library = Array.isArray(stored)
    ? { records: stored, archive: {} }
    : stored;
  const { archive } = library;
  // Extend old sample libraries once. Deleted examples must stay deleted.
  const [examples] = useState(reviewSamples);
  let records = library.records;
  if (!library.reviewSamplesAdded) {
    const ids = new Set(records.map((i) => i.id));
    records = records.map((i) =>
      i.review === "Today" ? { ...i, review: today } : i,
    );
    if (
      ["timer", "tests", "logs", "ledger", "plugin"].some((id) => ids.has(id))
    ) {
      records = records.concat(examples.filter((i) => !ids.has(i.id)));
    }
  }
  useEffect(() => {
    if (!library.reviewSamplesAdded && !libraryChanged()) save(records);
  }, [stored]);
  const ideas = records.filter((i) => !i.trashedAt);
  const trash = records
    .filter((i) => i.trashedAt)
    .sort((a, b) => b.trashedAt! - a.trashedAt!);
  function save(next: Idea[], history = archive) {
    writeLibrary({ records: next, archive: history, reviewSamplesAdded: true });
  }
  function libraryChanged() {
    return (
      JSON.stringify(read("ideas", () => stored)) !== JSON.stringify(stored)
    );
  }

  const { theme, setTheme } = useTheme();
  const [inactivity, setInactivity] = useStored("inactivity", () => 30);
  const [filter, setFilter] = useState(initial);
  const [chosen, select] = useState<string[]>(() => comparisonIds(ideas));
  const [manualIds, saveOrder] = useStored<string[]>("order", () => []);
  const [popup, show] = useState<Popup>();
  const [savedDraft, persistDraft] = useStored<Editor | null>(
    "draft",
    () => null,
  );
  const draft =
    savedDraft?.type === "idea" && savedDraft.value.review === "Today"
      ? {
          ...savedDraft,
          value: {
            ...savedDraft.value,
            review:
              records.find((i) => i.id === savedDraft.base.id)?.review ?? today,
          },
        }
      : savedDraft;
  const [capture, write] = useStored("capture", emptyCapture);
  const [editing, edit] = useState(false),
    [adding, add] = useState(false);
  const [offline, disconnect] = useStored("offline", () => false);
  const [fail, failNext] = useState(false),
    [busy, saving] = useState(false);
  const [error, warn] = useState(""),
    [toast, setToast] = useState("");
  const [preview, setPreview] = useState("");
  const [feed, setFeed] = useState(
    () => new URLSearchParams(location.search).get("view") === "changes",
  );
  const navigation = useNavigation(
    ideas,
    chosen,
    !feed,
    (source) => {
      show(source ? { type: "source", item: source } : undefined);
      if (location.pathname === "/" || location.pathname === "/browse")
        setFeed(new URLSearchParams(location.search).get("view") === "changes");
      edit(false);
      add(false);
    },
    (i) => open(i, true),
    select,
  );
  const { view, setView, go, back, inspect, parent } = navigation;
  useEffect(() => {
    // Another tab can remove the Idea while its snapshot is still open.
    if (view.page === "detail" && !ideas.some((i) => i.id === view.item.id)) {
      show(undefined);
      edit(false);
      setView({ page: "missing" });
    }
    const available = chosen.filter((id) => ideas.some((i) => i.id === id));
    if (available.length !== chosen.length) {
      select(available);
      if (view.page === "compare" && available.length < 2) resetLibrary();
    }
  }, [stored]);

  function dismissSource() {
    if (history.state?.source) history.back();
    else show(undefined);
  }
  const search = useRef<HTMLInputElement>(null);
  const timer = useRef<number>(undefined);
  const lock = useRef(false);
  function notify(message: string) {
    setToast(message);
    clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setToast(""), 3400);
  }
  function switchTo(v: Variant) {
    const url = new URL(location.href);
    url.searchParams.set("variant", v);
    history.replaceState(history.state, "", url);
    setV(v);
  }
  function cycle(delta: number) {
    const keys = Object.keys(variants) as Variant[];
    switchTo(keys[(keys.indexOf(variant) + delta + keys.length) % keys.length]);
  }
  function quick() {
    warn("");
    add(true);
  }
  useEffect(() => {
    function key(e: KeyboardEvent) {
      if (
        e.ctrlKey ||
        e.altKey ||
        e.metaKey ||
        e.defaultPrevented ||
        document.querySelector("[role=dialog],[role=menu]") ||
        (e.target as HTMLElement).closest(
          "textarea,input,select,[contenteditable],[data-drag-handle]",
        )
      )
        return;
      if (comparingDesigns && ["ArrowLeft", "ArrowRight"].includes(e.key))
        cycle(e.key === "ArrowRight" ? 1 : -1);
      if (e.key === "/" && search.current) {
        e.preventDefault();
        search.current.focus();
      }
      if (["ArrowUp", "ArrowDown"].includes(e.key) && view.page === "browse") {
        const items = Array.from(
          document.querySelectorAll<HTMLButtonElement>("[data-update]"),
        );
        if (items.length) {
          e.preventDefault();
          const current = items.indexOf(
            document.activeElement as HTMLButtonElement,
          );
          const index =
            current === -1
              ? e.key === "ArrowDown"
                ? 0
                : items.length - 1
              : (current + (e.key === "ArrowDown" ? 1 : -1) + items.length) %
                items.length;
          const item = items[index];
          item.focus();
          if (variant === "B") readPreview(item.dataset.update!);
        }
      }
      if (e.key === "n") quick();
      if (e.key === "Escape" && view.page !== "home" && view.page !== "browse")
        back();
    }
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  });
  const selected = chosen
    .map((id) => ideas.find((i) => i.id === id))
    .filter((i): i is Idea => !!i);
  const tags = [...new Set([...topics, ...ideas.flatMap((i) => i.tags)])];
  const changed = ideas.filter((i) => countNew(i) > 0);
  const updates = changed.reduce((sum, i) => sum + countNew(i), 0);
  const ranks = new Map(manualIds.map((id, n) => [id, n]));
  const ordered = [...ideas].sort(
    (a, b) => (ranks.get(a.id) ?? -1) - (ranks.get(b.id) ?? -1),
  );
  const groups = {
    "All ideas": ideas,
    Updates: changed,
    Favorites: ideas.filter((i) => i.favorite),
    "Review due": ideas.filter((i) => i.review && i.review <= today),
  };
  const { q, group, include, exclude, status, any, sort } = filter;
  const query = q.trim();
  const matches = groups[group as keyof typeof groups].filter(
    (i) =>
      (!query || searchText(i, query)) &&
      (!status || i.status === status) &&
      (!include.length ||
        include[any ? "some" : "every"]((t) => i.tags.includes(t))) &&
      !exclude.some((t) => i.tags.includes(t)),
  );
  if (sort === "Manual")
    matches.sort((a, b) => (ranks.get(a.id) ?? -1) - (ranks.get(b.id) ?? -1));
  function reorder(id: string, anchor: string) {
    if (id === anchor || sort !== "Manual") return;
    const ids = ordered.map((i) => i.id);
    const source = ids.indexOf(id),
      destination = ids.indexOf(anchor);
    if (source < 0 || destination < 0) return;
    ids.splice(source, 1);
    ids.splice(destination, 0, id);
    saveOrder(ids);
    record(ordered[source], "Reordered in library", { organizationOnly: true });
  }
  if (sort === "Title") matches.sort((a, b) => a.title.localeCompare(b.title));
  if (sort === "Monthly searches")
    matches.sort((a, b) => (b.volume ?? -1) - (a.volume ?? -1));
  const filtered = !!(
    query ||
    include.length ||
    exclude.length ||
    status ||
    group !== "All ideas"
  );
  function apply(p: Partial<Filter>) {
    setFilter({ ...filter, ...p });
    setPreview("");
  }
  function toggle(id: string) {
    if (chosen.includes(id)) select(chosen.filter((k) => k !== id));
    else if (chosen.length < 4) select([...chosen, id]);
    else notify("Select up to four ideas.");
  }
  function clearComparison() {
    select([]);
    show(undefined);
    if (view.page === "compare") back();
  }
  function browse(changes = false, filters: Partial<Filter> = {}) {
    setFeed(changes);
    setFilter({ ...initial, ...filters });
    setPreview("");
    go({ page: "browse" });
  }
  function resetLibrary() {
    navigation.toBrowse();
    setFilter(initial);
    setFeed(false);
    setPreview("");
    show(undefined);
    window.scrollTo(0, 0);
  }
  function put(i: Idea) {
    save(
      records.some((x) => x.id === i.id)
        ? records.map((x) => (x.id === i.id ? i : x))
        : [i, ...records],
    );
  }
  function readPreview(id: string) {
    setPreview(id);
    if (window.scrollY > 0) window.scrollTo(0, 0);
  }
  function open(i: Idea, restoring = false) {
    const item = { ...i, log: i.log.map((l) => ({ ...l, unseen: false })) };
    if (countNew(i)) put(item);
    setPreview(i.id);
    if (restoring || (view.page === "detail" && view.item.id === i.id)) {
      setView({ page: "detail", item });
    } else go({ page: "detail", item });
  }
  function record(
    i: Idea,
    text: string,
    {
      by = "You",
      unseen = false,
      finding,
      organizationOnly = false,
    }: {
      by?: string;
      unseen?: boolean;
      finding?: string;
      organizationOnly?: boolean;
    } = {},
  ) {
    const workedAt = organizationOnly ? undefined : Date.now();
    const next = {
      ...i,
      lastWorkedAt: workedAt ?? workTime(i),
      when: "Just now",
      log: [
        { id: newId(), text, by, when: "Just now", unseen, finding, workedAt },
        ...i.log,
      ],
    };
    put(next);
    if (by === "You" && view.page === "detail" && view.item.id === i.id) {
      const snapshot = view.item;
      setView({
        page: "detail",
        item: {
          ...next,
          log: [next.log[0], ...snapshot.log],
          findings: next.findings.filter(
            (f) =>
              f.by === "You" || snapshot.findings.some((s) => s.id === f.id),
          ),
        },
      });
    }
  }
  function update(
    i: Idea,
    patch: Partial<Idea>,
    text: string,
    options?: { organizationOnly: boolean },
  ) {
    const latest = ideas.find((x) => x.id === i.id)!;
    record({ ...latest, ...patch }, text, options);
  }
  function addMockups(i: Idea, images: UploadedMockup[]) {
    const latest = ideas.find((x) => x.id === i.id);
    if (!latest || libraryChanged())
      throw new Error("The library changed. Please select your images again.");
    if (offline) throw new Error("Reconnect before adding mockups.");
    update(
      latest,
      { uploads: [...images, ...(latest.uploads ?? [])] },
      images.length === 1
        ? "Added mockup · " + images[0].name
        : "Added " + images.length + " mockups",
    );
    notify(
      images.length === 1 ? "Mockup saved" : images.length + " mockups saved",
    );
  }
  function removeMockup(ideaId: string, index: number, imageId?: string) {
    if (offline) throw Error("Reconnect before deleting a mockup.");
    const latest = ideas.find((x) => x.id === ideaId);
    if (!latest || libraryChanged())
      throw Error("The library changed. Reopen this idea before deleting.");
    const file = latest.uploads?.find((m) => m.id === imageId);
    if (imageId ? !file : !sampleIds(latest).includes(index))
      throw Error("This mockup has already been removed. Reopen this idea.");
    update(
      latest,
      imageId
        ? { uploads: latest.uploads?.filter((m) => m.id !== imageId) }
        : { mocks: sampleIds(latest).filter((id) => id !== index) },
      "Deleted mockup · " + (file?.name ?? index + 1),
    );
  }
  function saveImplementation(i: Idea, implementation: Implementation) {
    if (offline) return "Reconnect to save the implementation plan.";
    const latest = ideas.find((item) => item.id === i.id);
    if (
      !latest ||
      libraryChanged() ||
      JSON.stringify(latest.implementation) !== JSON.stringify(i.implementation)
    )
      return "The plan changed in another tab. Copy your edits before reloading.";
    update(latest, { implementation }, "Updated implementation plan");
    notify("Implementation saved");
  }

  function changeTrash(i: Idea, action: "trash" | "restore" | "purge") {
    if (offline) return "Reconnect to make changes to Trash.";
    const latest = records.find((item) => item.id === i.id);
    if (
      !latest ||
      libraryChanged() ||
      latest.trashedAt !== i.trashedAt ||
      (action === "trash") === !!latest.trashedAt
    )
      return "This idea changed. Reload the page and try again.";
    if (action === "purge") {
      const remaining = records.filter((item) => item.id !== i.id);
      const uploadsOf = (item: Idea) =>
        [
          ...(item.uploads ?? []),
          ...item.findings.flatMap((finding) => finding.files ?? []),
        ].map((file) => file.id);
      const discarded = new Set(uploadsOf(latest));
      if (draft?.type === "finding" && draftOwner === i.id) {
        draft.value.files?.forEach((file) => discarded.add(file.id));
      }
      for (const item of remaining)
        for (const id of uploadsOf(item)) discarded.delete(id);
      save(remaining, archiveActivity(latest, archive));
      if (draftOwner === i.id) persistDraft(null);
      saveOrder(manualIds.filter((id) => id !== i.id));
      if (discarded.size)
        void deleteUpload(...discarded).catch(() =>
          notify(
            "Idea removed, but some files could not be cleared from this browser.",
          ),
        );
      notify("Idea permanently deleted");
      return;
    }
    const moving = action === "trash";
    const now = Date.now();
    const text = moving ? "Moved to Trash" : "Restored from Trash";
    const change = {
      id: newId(),
      by: "You",
      text,
      unseen: false,
      when: new Date(now).toLocaleString(),
      deletedAt: moving ? now : undefined,
    };
    put({
      ...latest,
      trashedAt: change.deletedAt,
      log: [change, ...latest.log],
    });
    if (moving) {
      select(chosen.filter((id) => id !== i.id));
      resetLibrary();
    }
    notify(text);
  }

  function saveTask(i: Idea, previous?: ResearchTask, next?: ResearchTask) {
    if (offline) return "Reconnect to save this task.";
    const latest = ideas.find((x) => x.id === i.id);
    const tasks = latest?.researchTasks ?? [];
    const current = tasks.find((task) => task.id === previous?.id);
    if (
      !latest ||
      (previous &&
        (!current ||
          current.title !== previous.title ||
          current.done !== previous.done)) ||
      libraryChanged()
    ) {
      return "The library changed. Reopen this idea before editing the checklist.";
    }
    const researchTasks = previous
      ? tasks.flatMap((task) =>
          task.id === previous.id ? (next ? [next] : []) : [task],
        )
      : [next!, ...tasks];
    const action = !previous
      ? "Added"
      : !next
        ? "Removed"
        : previous.done === next.done
          ? "Edited"
          : next.done
            ? "Completed"
            : "Reopened";
    update(
      latest,
      { researchTasks },
      action + " research task · " + (next ?? previous)!.title,
    );
  }
  function favorite(i: Idea) {
    update(
      i,
      { favorite: !i.favorite },
      i.favorite ? "Removed favorite" : "Marked as favorite",
      { organizationOnly: true },
    );
  }
  function pin(i: Idea, f: Finding) {
    const latest = ideas.find((x) => x.id === i.id)!;
    update(
      i,
      {
        findings: latest.findings.map((x) =>
          x.id === f.id ? { ...x, pin: !x.pin } : x,
        ),
      },
      (f.pin ? "Unpinned " : "Pinned ") + f.title,
      { organizationOnly: true },
    );
  }
  // Draft removals become permanent only after save. Keep files still used by
  // a saved finding (including the other version of a resolved conflict).
  function setDraft(next: Editor | null) {
    persistDraft(next);
    if (draft?.type !== "finding" || next === draft) return;
    if (next?.type === "finding" && next.value.files === draft.value.files)
      return;
    const candidates = new Set(
      [...(draft.base?.files ?? []), ...(draft.value.files ?? [])].map(
        (file) => file.id,
      ),
    );
    if (next?.type === "finding")
      next.value.files?.forEach((file) => candidates.delete(file.id));
    if (!candidates.size) return;
    const saved = read("ideas", () => stored);
    for (const idea of Array.isArray(saved) ? saved : saved.records) {
      for (const finding of idea.findings)
        finding.files?.forEach((file) => candidates.delete(file.id));
    }
    if (candidates.size)
      void deleteUpload(...candidates).catch(() =>
        notify("Some unused files could not be cleared from this browser."),
      );
  }
  async function attachFiles(files: File[]) {
    if (lock.current || draft?.type !== "finding" || !files.length) return;
    lock.current = true;
    saving(true);
    warn("");
    try {
      const entries = await saveFindingFiles(files);
      try {
        if (JSON.stringify(read("draft", () => null)) !== JSON.stringify(draft))
          throw Error("The draft changed. Please select your files again.");
        setDraft({
          ...draft,
          value: {
            ...draft.value,
            files: [...(draft.value.files ?? []), ...entries],
          },
        });
      } catch (error) {
        await deleteUpload(...entries.map((file) => file.id));
        throw error;
      }
    } catch (error) {
      warn(
        error instanceof Error && !(error instanceof DOMException)
          ? error.message
          : "Could not store these files. Check your browser storage and try again.",
      );
    } finally {
      lock.current = false;
      saving(false);
    }
  }
  function start(i: Idea, kind: "idea" | "finding", f?: Finding) {
    if (
      draft &&
      (draft.type !== kind ||
        (draft.type === "idea"
          ? draft.base.id !== i.id
          : draft.id !== i.id || draft.base?.id !== f?.id))
    ) {
      notify(
        target
          ? "Resume or discard your existing draft first."
          : "Restore the idea with your draft from Trash first.",
      );
      return;
    }
    if (!draft)
      setDraft(
        kind === "idea"
          ? { type: "idea", base: i, value: i }
          : {
              type: "finding",
              id: i.id,
              base: f,
              value: f || {
                id: newId(),
                title: "",
                body: "",
                source: "",
                side: "Neutral",
                pin: false,
                by: "You",
                when: "Just now",
              },
            },
      );
    warn("");
    edit(true);
  }
  function simulate(
    id: string,
    kind: "finding" | "tags" | "mock" | "conflict",
  ) {
    const i = ideas.find((x) => x.id === id)!;
    const agent = "Tool scout";
    if (kind === "tags")
      record(
        {
          ...i,
          tags: i.tags.includes("web")
            ? i.tags.filter((t) => t !== "web")
            : [...i.tags, "web"],
        },
        "Reorganized tags",
        { by: agent, organizationOnly: true },
      );
    if (kind === "mock") {
      const ids = sampleIds(i);
      record(
        { ...i, mocks: [...ids, (ids.at(-1) ?? -1) + 1] },
        "Added a mockup",
        { by: agent, unseen: true },
      );
    }
    if (kind === "finding") {
      const f: Finding = {
        id: newId(),
        title: "Trial " + (i.findings.length + 1) + " · A shorter workflow",
        body: "One trial participant completed the task in half the time. A second trial is pending.",
        side: "Supports",
        source: "Session notes",
        pin: false,
        when: "Just now",
        by: agent,
      };
      record({ ...i, findings: [f, ...i.findings] }, "Added " + f.title, {
        by: agent,
        unseen: true,
        finding: f.id,
      });
    }
    if (kind === "conflict" && draft?.type === "finding" && draft.base) {
      const f = draft.base;
      record(
        {
          ...i,
          findings: i.findings.map((x) =>
            x.id === f.id
              ? {
                  ...x,
                  by: agent,
                  when: "Just now",
                  body:
                    x.body +
                    " The follow-up interview raised a concern about daily use.",
                }
              : x,
          ),
        },
        "Revised " + f.title,
        { by: agent, unseen: true, finding: f.id },
      );
    }
  }
  const draftOwner = draft?.type === "idea" ? draft.base.id : draft?.id;
  const target = draft && ideas.find((i) => i.id === draftOwner);
  const remote =
    target && draft?.type === "finding"
      ? target.findings.find((f) => f.id === draft.value.id)
      : undefined;
  const conflict =
    draft?.type === "finding" &&
    draft.base &&
    JSON.stringify(remote) !== JSON.stringify(draft.base);
  function submit(action: () => void) {
    if (lock.current) return;
    if (offline) {
      warn("Offline. Your draft is saved on this browser. Reconnect to retry.");
      return;
    }
    lock.current = true;
    saving(true);
    warn("");
    window.setTimeout(() => {
      lock.current = false;
      saving(false);
      if (read("offline", () => false)) {
        warn("Offline. Your draft is here. Reconnect to retry.");
        return;
      }
      if (fail) {
        failNext(false);
        warn("Save failed. Your draft is here. Try again.");
        return;
      }
      if (libraryChanged()) {
        warn("The library changed. Review before retrying.");
        return;
      }
      if (
        draft &&
        JSON.stringify(read("draft", () => null)) !== JSON.stringify(draft)
      ) {
        warn("The draft changed in another tab. Review before retrying.");
        return;
      }
      action();
    }, 400);
  }
  function create() {
    const title = capture.title.trim() || titleFor(capture.source);
    if (!title) return;
    submit(() => {
      record(
        {
          ...blank(title),
          id: capture.id,
          icon: capture.icon ?? "document",
          source: capture.source,
          createdAt: Date.now(),
        },
        "Captured idea",
      );
      add(false);
      write(emptyCapture());
      notify("Saved “" + title + "” in Initial");
    });
  }
  function commit() {
    if (
      !draft ||
      !target ||
      !(
        draft.value.title.trim() ||
        (draft.type === "finding" &&
          (draft.value.body.trim() || draft.value.files?.length))
      )
    )
      return;
    if (conflict) {
      warn("Another edit arrived. Review both versions before saving.");
      return;
    }
    submit(() => {
      if (draft.type === "idea") {
        const {
          title,
          why,
          against,
          risk,
          source,
          summary,
          competition,
          note,
          status,
        } = draft.value;
        update(
          target,
          {
            title: title.trim(),
            icon: draft.value.icon,
            why,
            against,
            risk,
            source,
            summary,
            tags: mergeTags(draft.value.tags, draft.tagQuery ?? "", tags),
            competition,
            note,
            status,
            review: draft.value.review,
          },
          (status === target.status
            ? "Edited idea"
            : target.status + " → " + status) +
            (draft.value.review !== target.review
              ? draft.value.review
                ? " · Review scheduled for " + draft.value.review
                : " · Review date cleared"
              : "") +
            (note && note !== target.note ? " · " + note : ""),
          {
            organizationOnly:
              title.trim() === target.title &&
              why === target.why &&
              against === target.against &&
              risk === target.risk &&
              source === target.source &&
              summary === target.summary &&
              competition === target.competition &&
              note === target.note &&
              status === target.status,
          },
        );
      } else {
        const f = {
          ...draft.value,
          title:
            draft.value.title.trim() ||
            titleFor(draft.value.body) ||
            draft.value.files![0].name.slice(0, 240),
          by: "You",
          when: "Just now",
        };
        update(
          target,
          { findings: [f, ...target.findings.filter((x) => x.id !== f.id)] },
          (draft.base ? "Revised " : "Added ") + f.title,
        );
      }
      setDraft(null);
      edit(false);
      notify("Changes saved");
    });
  }
  function reset(mode: string) {
    const data = mode === "Empty" ? [] : seed();
    if (mode === "Long")
      for (let n = 1; n <= 64; n++)
        data.push({
          ...blank(
            [
              "Compiler notes",
              "Weekly planner",
              "Color sampler",
              "Test utilities",
            ][n % 4] +
              " " +
              n,
          ),
          tags: [topics[n % 4]],
          icon: (["code", "calendar", "palette", "flask"] as const)[n % 4],
        });
    save(data, {});
    saveOrder([]);
    void clearUploads();
    select([]);
    write(emptyCapture());
    setDraft(null);
    disconnect(false);
    failNext(false);
    resetLibrary();
    notify(mode + " library loaded");
  }
  return {
    variant,
    today,
    trash,
    archive,
    changeTrash,
    saveImplementation,
    logout,
    cycle,
    ideas,
    selected,
    chosen,
    toggle,
    select,
    filter,
    apply,
    matches,
    filtered,
    tags,
    query,
    groups,
    changed,
    updates,
    view,
    fromCompare: parent === "compare",
    parent,
    reorder,
    attachFiles,
    addMockups,
    removeMockup,
    browse,
    theme,
    setTheme,
    inactivity,
    setInactivity,
    clearComparison,
    back,
    open,
    go,
    feed,
    setFeed,
    inspect,
    dismissSource,
    preview,
    setPreview,
    readPreview,
    popup,
    show,
    search,
    quick,
    draft,
    setDraft,
    editing,
    edit,
    adding,
    add,
    capture,
    write,
    offline,
    disconnect,
    fail,
    failNext,
    error,
    warn,
    busy,
    create,
    commit,
    remote,
    conflict,
    target,
    draftOwner,
    start,
    favorite,
    saveTask,
    pin,
    reset,
    simulate,
    toast,
    notify,
  };
}
export type Workspace = ReturnType<typeof useWorkspace>;
