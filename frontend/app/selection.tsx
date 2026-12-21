import { createContext, useContext, useState, type ReactNode } from "react";
import {
  Link,
  useLocation,
  useNavigate,
  useCanGoBack,
  useRouter,
} from "@tanstack/react-router";
import { Columns2, ChevronLeft, ChevronRight, X } from "lucide-react";
import { useIdeas, type Summary } from "./api";
import { Modal } from "../shared/modal";
import { Glyph } from "../shared/idea-icons";

export const dimensions = {
  interest: "Personal interest",
  severity: "Problem severity",
  feasibility: "Feasibility",
  impact: "Potential impact",
  confidence: "Research confidence",
  effort: "Required effort",
};
export const scores = Object.keys(dimensions) as (keyof typeof dimensions)[];
export function comparisonSearch(raw: Record<string, unknown>): {
  ids?: string[];
} {
  const ids = raw.ids;
  return {
    ids:
      Array.isArray(ids) &&
      ids.length >= 2 &&
      ids.length <= 4 &&
      new Set(ids).size === ids.length &&
      ids.every(
        (id) =>
          typeof id === "string" &&
          /^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(id),
      )
        ? ids
        : undefined,
  };
}
type Selection = {
  items: Summary[];
  set: (items: Summary[]) => void;
  pick: () => void;
  compare: () => void;
};
const context = createContext<Selection | null>(null);
export function useSelection() {
  return useContext(context)!;
}
function toggle(items: Summary[], item: Summary) {
  return items.some((i) => i.id === item.id)
    ? items.filter((i) => i.id !== item.id)
    : [...items, item];
}
export function SelectIdea({ item }: { item: Summary }) {
  const { items, set } = useSelection();
  const checked = items.some((i) => i.id === item.id);
  return (
    <input
      type="checkbox"
      className="select-idea"
      aria-label={"Compare " + item.title}
      checked={checked}
      disabled={!checked && items.length >= 4}
      onChange={() => set(toggle(items, item))}
    />
  );
}
export function CompareButton() {
  const { pick, items } = useSelection();
  const comparing = useLocation({ select: (l) => l.pathname === "/compare" });
  if (comparing) return null;
  return (
    <button
      className="subtle compare"
      disabled={items.length > 4}
      title={
        items.length > 4 ? "Select up to four ideas to compare" : undefined
      }
      onClick={pick}
    >
      <Columns2 /> Compare
    </button>
  );
}
export function IdeaPicker({
  selected,
  onPick,
  exclude,
}: {
  selected: string[];
  onPick: (idea: Summary) => void;
  exclude?: string;
}) {
  const [q, setQ] = useState("");
  const [page, setPage] = useState(1);
  const { data, error } = useIdeas({
    q: q.trim() || undefined,
    page,
    size: 8,
    sort: "lastWorkedAt",
  });
  const items = data?.items.filter((item) => item.id !== exclude);
  return (
    <div className="idea-choices">
      <input
        aria-label="Find an idea"
        type="search"
        placeholder="Search the library"
        value={q}
        onChange={(e) => {
          setQ(e.target.value);
          setPage(1);
        }}
      />
      {error && <p role="alert">{error.message}</p>}
      {items?.map((item) => (
        <button
          type="button"
          className="idea-choice"
          key={item.id}
          disabled={selected.length >= 4 && !selected.includes(item.id)}
          aria-pressed={selected.includes(item.id)}
          onClick={() => onPick(item)}
        >
          <Glyph idea={item} />
          <span>{item.title}</span>
          <small>{selected.includes(item.id) ? "Selected" : item.status}</small>
        </button>
      ))}
      {items?.length === 0 && <p>No other ideas found.</p>}
      {data && data.total > data.size && (
        <div className="between">
          <button
            type="button"
            aria-label="Previous results"
            disabled={page === 1}
            onClick={() => setPage(page - 1)}
          >
            <ChevronLeft />
          </button>
          Page {page}
          <button
            type="button"
            aria-label="Next results"
            disabled={page * data.size >= data.total}
            onClick={() => setPage(page + 1)}
          >
            <ChevronRight />
          </button>
        </div>
      )}
    </div>
  );
}
export function SelectionProvider({ children }: { children: ReactNode }) {
  const [items, set] = useState<Summary[]>([]);
  const inLibrary = useLocation({ select: (l) => l.pathname === "/browse" });
  const [pending, stage] = useState<Summary[]>();
  const open = pending !== undefined;
  const navigate = useNavigate();
  const back = useCanGoBack();
  const router = useRouter();
  const comparing = useLocation({ select: (l) => l.pathname === "/compare" });
  const selected = pending ?? items;
  const compare = () => {
    if (selected.length < 2 || selected.length > 4) return;
    stage(undefined);
    set(selected);
    void navigate({
      to: "/compare",
      search: { ids: selected.map((i) => i.id) },
      replace: comparing,
    });
  };
  const clear = () => {
    set([]);
    stage(undefined);
    if (comparing && back) router.history.back();
    else if (comparing) void navigate({ to: "/browse", replace: true });
  };
  const controls = (
    <>
      {selected.length <= 4 && (
        <button
          className="primary"
          disabled={selected.length < 2}
          onClick={compare}
        >
          Compare ({selected.length})
        </button>
      )}
      <button className="link" onClick={clear}>
        <X />
        Clear selection
      </button>
    </>
  );
  return (
    <context.Provider value={{ items, set, compare, pick: () => stage(items) }}>
      {children}
      {!inLibrary && !comparing && !!items.length && !open && (
        <div
          className="selection-bar"
          role="region"
          aria-label="Comparison selection"
        >
          {items.length > 4 ? (
            <Link to="/browse">{items.length} selected · Bulk actions</Link>
          ) : (
            <button className="link" onClick={() => stage(items)}>
              Edit selection
            </button>
          )}
          {controls}
        </div>
      )}
      {open && (
        <Modal title="Compare ideas" close={() => stage(undefined)}>
          <p>Choose two to four ideas.</p>
          <IdeaPicker
            selected={selected.map((i) => i.id)}
            onPick={(i) => stage(toggle(selected, i))}
          />
          <div className="pick-footer">{controls}</div>
        </Modal>
      )}
    </context.Provider>
  );
}
