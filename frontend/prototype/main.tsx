/// <reference types="vite/client" />
// Three temporary library designs on one route, selected by ?variant=A, B or C.
import { createRoot } from "react-dom/client";
import { createContext, useContext, useState, useEffect, useRef } from "react";
import { Modal } from "./modal";
import { FilePicker, FindingFiles } from "./finding-files";
import { motion, MotionConfig } from "motion/react";
import {
  House,
  HardDrive,
  Keyboard,
  Info,
  NotebookText,
  ListChecks,
  CircleX,
  CircleHelp,
  UserRound,
  Clock3,
  FlaskConical,
  Tag,
  Monitor,
  Moon,
  Sun,
  Trash2,
  ArrowLeft,
  ArrowRight,
  ArrowUpRight,
  CalendarCheck,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  CircleCheck,
  Columns2,
  BookOpen,
  BookOpenText,
  CodeXml,
  Link2,
  ChartNoAxesColumn,
  CircleAlert,
  Scale,
  Compass,
  ShieldQuestion,
  Images,
  Filter,
  Folder,
  History,
  Menu,
  NotebookPen,
  Pencil,
  Pin,
  Plus,
  Search,
  Settings2,
  Sparkles,
  Star,
  X,
  ClockArrowUp,
  ArrowDownUp,
  LibraryBig,
} from "lucide-react";
import "@fontsource-variable/dm-sans";
import "@fontsource-variable/newsreader";
import "@fontsource-variable/space-grotesk";
import {
  assessments,
  reviewLabel,
  stages,
  sampleIds,
  countNew,
  titleFor,
  evidence,
  newId,
  searchText,
  type Idea,
  type Finding,
} from "./data";
import {
  initial,
  useWorkspace,
  useStored,
  variants,
  comparingDesigns,
  type Workspace,
} from "./workspace";
import { Glyph, IconPicker, iconFor } from "./idea-icons";
import { Mark, Illustration, Mock, Status } from "./art";
import { Gallery, UploadedImage, deleteUpload } from "./uploads";
import { Reorderable, LibraryEntry } from "./sortable";
import { ideaLink } from "./navigation";
import { Trash, DeleteIdea } from "./trash";
import { ImplementationTab } from "./implementation";
import { Checklist } from "./checklist";
import { Home, About } from "./home";
import "./style.css";
import "./journal.css";
import { Account, SignedOut } from "./account";
import { TagEditor, tagTone } from "./tags";
import "./color.css";
import "./browse.css";
import "./research.css";
import "./delivery.css";

const Context = createContext<Workspace>(null!);
const useApp = () => useContext(Context);
function Brand() {
  const w = useApp();
  return (
    <button
      className="brand"
      aria-label="Idea Journal"
      onClick={() => {
        if (w.view.page !== "home") w.go({ page: "home" });
      }}
    >
      <Mark reverse={w.variant === "B"} symbol={w.variant === "A"} />
    </button>
  );
}
function CaptureButton() {
  const w = useApp();
  return (
    <motion.button
      whileTap={{ scale: 0.97 }}
      className="primary"
      onClick={w.quick}
    >
      <Plus />
      New idea
    </motion.button>
  );
}
function CompareButton() {
  const w = useApp();
  return (
    <button
      className="subtle compare"
      onClick={() =>
        w.selected.length >= 2
          ? w.go({ page: "compare" })
          : w.show({ type: "picker" })
      }
    >
      <Columns2 />
      Compare{w.selected.length ? " (" + w.selected.length + ")" : ""}
    </button>
  );
}
function SearchBox() {
  const w = useApp();
  return (
    <div className="searchbox">
      <Search />
      <input
        ref={w.search}
        aria-label="Search ideas"
        value={w.filter.q}
        onChange={(e) => w.apply({ q: e.target.value })}
        placeholder="Search ideas, tags, research…"
      />
      {w.filter.q ? (
        <button aria-label="Clear search" onClick={() => w.apply({ q: "" })}>
          <X />
        </button>
      ) : (
        <kbd>/</kbd>
      )}
    </div>
  );
}
function Groups({ inline = false }: { inline?: boolean }) {
  const w = useApp();
  const icons = [LibraryBig, ClockArrowUp, Star, CalendarCheck];
  return (
    <nav aria-label={inline ? "Filter by group" : "Library"}>
      {Object.entries(w.groups).map(([name, list], n) => {
        const Icon = icons[n];
        return (
          <button
            key={name}
            aria-pressed={name === w.filter.group}
            onClick={() => {
              if (inline) w.apply({ group: name });
              else {
                w.apply({ ...initial, group: name });
                w.show(undefined);
              }
            }}
          >
            <Icon />
            {name}
            <span>{list.length}</span>
          </button>
        );
      })}
    </nav>
  );
}
function Tags() {
  const w = useApp();
  return (
    <div className="taglist">
      <h3>Tags</h3>
      {w.tags.map((t, n) => (
        <button
          key={t}
          className={tagTone(t)}
          aria-pressed={w.filter.include.includes(t)}
          onClick={() => {
            w.apply({
              ...initial,
              include: w.filter.include.includes(t) ? [] : [t],
            });
            w.show(undefined);
          }}
        >
          <i
            style={{
              background: ["#f28a52", "#7867e1", "#38967a", "#5389da"][n % 4],
            }}
          />
          {t}
          <span>{w.ideas.filter((i) => i.tags.includes(t)).length}</span>
        </button>
      ))}
    </div>
  );
}
function FilterOptions({
  close,
  inline = false,
}: {
  close: (detail: number) => void;
  inline?: boolean;
}) {
  const w = useApp();
  const Actions = inline ? "div" : "footer";
  const f = w.filter;
  function toggle(t: string, key: "include" | "exclude") {
    const other = key === "include" ? "exclude" : "include";
    w.apply({
      [key]: f[key].includes(t)
        ? f[key].filter((x) => x !== t)
        : [...f[key], t],
      [other]: f[other].filter((x) => x !== t),
    });
  }
  return (
    <>
      <div className="stack">
        {inline && <Groups inline />}
        <label>
          Status
          <select
            value={f.status}
            onChange={(e) => w.apply({ status: e.target.value })}
          >
            <option value="">All statuses</option>
            {stages.map((s) => (
              <option key={s}>{s}</option>
            ))}
          </select>
        </label>
        <div className={inline ? "match-options" : "tabs"}>
          {["Match all", "Match any"].map((m, n) => (
            <button
              key={m}
              aria-pressed={f.any === !!n}
              onClick={() => w.apply({ any: !!n })}
            >
              {m}
            </button>
          ))}
        </div>
        {(["include", "exclude"] as const).map((k) => (
          <div key={k}>
            <h3>{k === "include" ? "Include tags" : "Exclude tags"}</h3>
            <div className="inline wrap">
              {w.tags.map((t) => (
                <button
                  className={
                    inline ? "filter-tag " + k + " " + tagTone(t) : "outlined"
                  }
                  key={t}
                  aria-pressed={f[k].includes(t)}
                  onClick={() => toggle(t, k)}
                >
                  {f[k].includes(t) &&
                    (k === "exclude" && inline ? <X /> : <Check />)}
                  {t}
                  {inline && k === "include" && (
                    <span>
                      {w.ideas.filter((idea) => idea.tags.includes(t)).length}
                    </span>
                  )}
                </button>
              ))}
            </div>
          </div>
        ))}
      </div>
      <Actions className={inline ? "between filter-actions" : undefined}>
        <button
          onClick={() =>
            w.apply(inline ? { ...initial, q: f.q, sort: f.sort } : initial)
          }
        >
          Reset
        </button>
        <button className="primary" onClick={(e) => close(e.detail)}>
          Show {w.matches.length} {w.matches.length === 1 ? "idea" : "ideas"}
        </button>
      </Actions>
    </>
  );
}

type FilterControl = { expanded: boolean; toggle: (detail: number) => void };
function Tools({ control }: { control?: FilterControl }) {
  const w = useApp();
  const count =
    w.filter.include.length +
    w.filter.exclude.length +
    Number(!!w.filter.status) +
    Number(!!control && w.filter.group !== initial.group);
  return (
    <div className="tools">
      <button
        onClick={(e) =>
          control ? control.toggle(e.detail) : w.show({ type: "filters" })
        }
        className="outlined"
        aria-controls={control ? "filter-panel" : undefined}
        aria-expanded={control?.expanded}
      >
        <Filter />
        Filters
        {count > 0 && <span className="filter-count">{count}</span>}
      </button>
      <label className="sort outlined">
        <ArrowDownUp />
        <span>
          {w.filter.sort === "Manual" && w.variant !== "B"
            ? "Sort"
            : w.filter.sort}
        </span>
        <ChevronDown />
        <select
          aria-label="Sort ideas"
          value={w.filter.sort}
          onChange={(e) => w.apply({ sort: e.target.value })}
        >
          {["Manual", "Title", "Monthly searches"].map((s) => (
            <option key={s}>{s}</option>
          ))}
        </select>
      </label>
    </div>
  );
}
function Subhead({ control }: { control?: FilterControl }) {
  const w = useApp();
  return (
    <>
      <div className="between heading">
        <h2>
          {w.query ? "Results" : w.filter.group}{" "}
          <small>{w.matches.length}</small>
        </h2>
        <Tools control={control} />
      </div>
      {w.filtered && !control?.expanded && (
        <div className="filters">
          {w.filter.include.length > 0 && (
            <span>
              {w.filter.any ? "Any" : "All"} · {w.filter.include.join(", ")}
            </span>
          )}
          {w.filter.exclude.length > 0 && (
            <span>Exclude {w.filter.exclude.join(", ")}</span>
          )}
          {w.filter.status}
          {control && w.query && w.filter.group !== initial.group && (
            <span>{w.filter.group}</span>
          )}
          <button
            className="link"
            onClick={() =>
              w.apply(control ? { ...initial, sort: w.filter.sort } : initial)
            }
          >
            Clear filters <X />
          </button>
        </div>
      )}
    </>
  );
}
function Empty() {
  const w = useApp();
  return (
    <div className="empty">
      <Folder size={28} />
      <h2>{w.ideas.length ? "No matching ideas" : "Save your first idea"}</h2>
      <p>
        {w.ideas.length
          ? "Try a different search or clear the filters."
          : "Start with a title, link or quotation."}
      </p>
      {w.ideas.length ? (
        <button className="outlined" onClick={() => w.apply(initial)}>
          Clear filters
        </button>
      ) : (
        <CaptureButton />
      )}
    </div>
  );
}
function Labels({ i }: { i: Idea }) {
  return (
    <span className="tags">
      {i.tags.map((t) => (
        <span key={t} className={tagTone(t)}>
          <Tag />
          {t}
        </span>
      ))}
    </span>
  );
}
function Favorite({ i }: { i: Idea }) {
  const w = useApp();
  return (
    <button
      className="icon favorite"
      aria-label={"Favorite " + i.title}
      aria-pressed={i.favorite}
      onClick={() => w.favorite(i)}
    >
      <Star fill={i.favorite ? "currentColor" : "none"} />
    </button>
  );
}
function Pick({ i }: { i: Idea }) {
  const w = useApp();
  return (
    <label className="pick">
      <input
        type="checkbox"
        aria-label={"Compare " + i.title + " · " + i.status}
        checked={w.chosen.includes(i.id)}
        onChange={() => w.toggle(i.id)}
      />
    </label>
  );
}
function Match({ i }: { i: Idea }) {
  const { query } = useApp();
  if (!query) return null;
  const text = searchText(i, query),
    at = text.toLowerCase().indexOf(query.toLowerCase());
  if (at < 0 || text === i.title) return null;
  return (
    <span className="match">
      {i.findings.some((f) => f.source === text) ? "Source · " : ""}
      {text.slice(Math.max(0, at - 20), at)}
      <mark>{text.slice(at, at + query.length)}</mark>
      {text.slice(at + query.length, at + query.length + 24)}
    </span>
  );
}
function CatchCount() {
  const w = useApp();
  return (
    <span className="catchcount">
      {w.changed.length} {w.changed.length === 1 ? "idea" : "ideas"} ·{" "}
      {w.updates} {w.updates === 1 ? "edit" : "edits"}
    </span>
  );
}
function CatchUp() {
  const w = useApp();
  return (
    <section className="catch">
      <div className="between">
        <h1>{w.updates ? "Catch up" : "All caught up"}</h1>
        {!!w.updates && <CatchCount />}
      </div>
      <div className="news">
        {w.changed.slice(0, 3).map((i) => {
          const changes = i.log.filter((c) => c.unseen),
            first = changes[0];
          return (
            <button
              data-update={i.id}
              className={"story " + i.id}
              key={i.id}
              onClick={() => w.open(i)}
            >
              <span className="by">
                <i className="dot" />
                {first.by}
              </span>
              <strong>
                <Glyph idea={i} />
                {i.title}
              </strong>
              <span>
                {first.text}
                {changes.length > 1
                  ? " +" + (changes.length - 1) + " more"
                  : ""}
              </span>
              <span className="time">
                {first.when} <ArrowUpRight />
              </span>
              <Illustration id={i.id} />
            </button>
          );
        })}
      </div>
      {w.changed.length > 3 && (
        <button className="link" onClick={() => w.apply({ group: "Updates" })}>
          See all updates <ArrowRight />
        </button>
      )}
    </section>
  );
}
export function VariantA() {
  const w = useApp();
  return (
    <div className="catalogue">
      <aside>
        <Brand />
        <h3>Workspace</h3>
        <Groups />
        <Tags />
      </aside>
      <div className="desk">
        <header>
          <button
            className="icon mobile"
            aria-label="Menu"
            onClick={() => w.show({ type: "menu" })}
          >
            <Menu />
          </button>
          <SearchBox />
          <CompareButton />
          <CaptureButton />
        </header>
        <div className="catalogue-content">
          {!w.filtered && !!w.ideas.length && <CatchUp />}
          <Subhead />
          {w.matches.length ? (
            <div className="list">
              <div className="listhead">
                <span>Idea</span>
                <span>Status</span>
                <span>Tags</span>
                <span>Updated</span>
              </div>
              {w.matches.map((i) => (
                <div key={i.id} className="line">
                  <Pick i={i} />
                  <button className="row" onClick={() => w.open(i)}>
                    <span className="rowtitle">
                      <Glyph idea={i} />
                      <span>
                        <b>{i.title}</b>
                        <Match i={i} />
                        {i.review && (
                          <small>{reviewLabel(i.review, w.today)}</small>
                        )}
                      </span>
                      {!!countNew(i) && (
                        <i className="dot" aria-label="New updates" />
                      )}
                    </span>
                    <Status i={i} />
                    <Labels i={i} />
                    <span className="when">{i.when}</span>
                  </button>
                  <Favorite i={i} />
                </div>
              ))}
            </div>
          ) : (
            <Empty />
          )}
        </div>
      </div>
    </div>
  );
}
function ThemeControl() {
  const w = useApp();
  const keyboard = useRef(false);
  const Icon = { system: Monitor, dark: Moon, light: Sun }[w.theme];
  return (
    <label className="theme-control" title={"Theme · " + w.theme}>
      <Icon />
      <span>{w.theme}</span>
      <ChevronDown />
      <select
        aria-label="Theme"
        value={w.theme}
        onKeyDown={() => {
          keyboard.current = true;
        }}
        onPointerDown={() => {
          keyboard.current = false;
        }}
        onChange={(e) =>
          w.setTheme(e.target.value as typeof w.theme, keyboard.current)
        }
      >
        <option value="light">Light</option>
        <option value="dark">Dark</option>
        <option value="system">System</option>
      </select>
    </label>
  );
}
function JournalHeader() {
  const w = useApp();
  return (
    <header className="journal-header">
      <Brand />
      <nav aria-label="Main">
        {(["home", "browse", "about"] as const).map((page) => (
          <a
            key={page}
            href={page === "home" ? "/" : "/" + page}
            aria-current={
              w.view.page === page ||
              (w.view.page === "trash" && page === "browse")
                ? "page"
                : undefined
            }
            onClick={(e) => {
              if (
                e.metaKey ||
                e.ctrlKey ||
                e.shiftKey ||
                e.altKey ||
                e.button !== 0
              )
                return;
              e.preventDefault();
              if (page === "browse") {
                if (w.view.page !== "browse") w.browse();
              } else if (w.view.page !== page) w.go({ page });
            }}
          >
            {page === "home" ? (
              <House />
            ) : page === "browse" ? (
              <LibraryBig />
            ) : (
              <Info />
            )}
            {page[0].toUpperCase() + page.slice(1)}
          </a>
        ))}
      </nav>
      <ThemeControl />
      <CompareButton />
      <CaptureButton />
      <Account logout={w.logout} tools={() => w.show({ type: "demo" })} />
    </header>
  );
}
function WorkspaceLinks() {
  const w = useApp();
  return (
    <div className="menu-links">
      {import.meta.env.DEV && (
        <button className="link" onClick={() => w.show({ type: "demo" })}>
          <Settings2 />
          Prototype tools
        </button>
      )}
    </div>
  );
}
// Measure the inner content even while collapsed so long tag lists and
// changes in available width can retarget the same transition.
function InlinePanel({
  id,
  open,
  children,
}: {
  id: string;
  open: boolean;
  children: React.ReactNode;
}) {
  const content = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const inner = content.current!;
    const observer = new ResizeObserver(() =>
      inner.parentElement?.style.setProperty(
        "--panel-height",
        inner.offsetHeight + "px",
      ),
    );
    observer.observe(inner);
    return () => observer.disconnect();
  }, []);
  return (
    <div id={id} className="inline-panel" inert={!open}>
      <div ref={content}>{children}</div>
    </div>
  );
}

function BrowseControls({ all }: { all: boolean }) {
  const w = useApp();
  const [expanded, setExpanded] = useState(false);
  const controls = useRef<HTMLDivElement>(null);
  function toggle(open: boolean, detail: number) {
    controls.current!.classList.toggle("pointer-toggle", detail > 0);
    setExpanded(open);
  }
  function close(detail: number) {
    controls.current
      ?.querySelector<HTMLButtonElement>('[aria-controls="filter-panel"]')
      ?.focus();
    toggle(false, detail);
  }
  return (
    <div
      ref={controls}
      className="browse-controls"
      onKeyDown={(e) => {
        if (expanded && e.key === "Escape" && !w.popup) {
          e.preventDefault();
          close(0);
        }
      }}
    >
      <div className="tabs">
        <button
          aria-pressed={all}
          onClick={(e) => {
            w.setFeed(false);
            toggle(false, e.detail);
          }}
        >
          <LibraryBig />
          Library
        </button>
        <button
          aria-pressed={!all}
          onClick={(e) => {
            w.apply(initial);
            w.setFeed(true);
            toggle(false, e.detail);
          }}
        >
          <History />
          Changes
        </button>
        <a
          href="/trash"
          className="trash-link"
          aria-label="Trash"
          onClick={(e) => {
            if (
              e.metaKey ||
              e.ctrlKey ||
              e.shiftKey ||
              e.altKey ||
              e.button !== 0
            )
              return;
            e.preventDefault();
            w.go({ page: "trash" });
          }}
        >
          <Trash2 />
          Trash{!!w.trash.length && <span>{w.trash.length}</span>}
        </a>
      </div>
      {all && (
        <>
          <Subhead
            control={{
              expanded,
              toggle: (detail) => toggle(!expanded, detail),
            }}
          />
          <InlinePanel id="filter-panel" open={expanded}>
            <div className="filter-fields">
              <FilterOptions inline close={close} />
            </div>
          </InlinePanel>
        </>
      )}
    </div>
  );
}
export function VariantB() {
  const w = useApp();
  const { feed, setFeed } = w;
  const all = !feed || w.filtered || !w.ideas.length;
  const list = all
    ? w.matches
    : [...w.changed]
        .reverse()
        .sort(
          (a, b) =>
            Number(b.log.some((l) => l.unseen && l.when === "Just now")) -
            Number(a.log.some((l) => l.unseen && l.when === "Just now")),
        );
  const current = list.find((i) => i.id === w.preview) || list[0];
  const index = list.indexOf(current);
  const reorderable = all && list.length > 1 && w.filter.sort === "Manual";
  // A new edit elsewhere must not replace the first preview while it is being read.
  const { setPreview } = w;
  useEffect(() => {
    if (current) setPreview(current.id);
  }, [current?.id, setPreview]);
  function step(delta: number) {
    const target = list[index + delta];
    if (!target) return;
    w.readPreview(target.id);
    document
      .querySelectorAll(".feeditem")
      [index + delta]?.scrollIntoView({ block: "nearest" });
  }
  return (
    <div className="reader">
      <JournalHeader />
      <div className="readerlayout">
        <section className="feed" aria-label="Idea library">
          <SearchBox />
          <BrowseControls all={all} />
          {!all && (
            <div className="feedheading">
              <h2>Catch up</h2>
              <CatchCount />
            </div>
          )}
          {!list.length &&
            (all ? (
              <Empty />
            ) : (
              <div className="empty">
                <CircleCheck />
                <h2>All caught up</h2>
                <button className="outlined" onClick={() => setFeed(false)}>
                  Browse library
                </button>
              </div>
            ))}
          <Reorderable enabled={reorderable} items={list} onMove={w.reorder}>
            {list.map((i) => (
              <LibraryEntry
                item={i}
                enabled={reorderable}
                active={current.id === i.id}
                key={i.id}
              >
                <Pick i={i} />
                <button
                  data-update={i.id}
                  className="feeditem"
                  aria-current={current.id === i.id ? "true" : undefined}
                  onClick={() => {
                    if (matchMedia("(max-width: 840px)").matches) w.open(i);
                    else w.readPreview(i.id);
                  }}
                >
                  <b>
                    <Glyph idea={i} />
                    {i.title}
                  </b>
                  <Match i={i} />
                  {!all ? (
                    i.log
                      .filter((c) => c.unseen)
                      .map((c) => (
                        <span className="feed-update" key={c.id}>
                          {c.text}
                          <small>
                            <i aria-hidden="true" />
                            {c.by} · {c.when}
                          </small>
                        </span>
                      ))
                  ) : (
                    <Status i={i} />
                  )}
                </button>
                <a
                  href={ideaLink(i.id)}
                  aria-label={"Open " + i.title}
                  className="icon open-entry"
                  onClick={(event) => {
                    if (
                      event.ctrlKey ||
                      event.metaKey ||
                      event.shiftKey ||
                      event.altKey
                    )
                      return;
                    event.preventDefault();
                    w.open(i);
                  }}
                >
                  <ArrowUpRight />
                </a>
              </LibraryEntry>
            ))}
          </Reorderable>
        </section>
        {!current && (
          <section className="preview empty">
            <BookOpenText />
            <h2>
              {!all
                ? "Nothing left to review"
                : w.ideas.length
                  ? "No preview available"
                  : "Your library is ready"}
            </h2>
            <p>
              {!all
                ? "Open the library to continue reading."
                : w.ideas.length
                  ? "Change the filters to find another idea."
                  : "Start with a link, a quote or a title."}
            </p>
          </section>
        )}
        {current && (
          <section className="preview" key={current.id}>
            <div className="between">
              <div className="preview-index">
                <button
                  className="icon"
                  aria-label="Previous preview"
                  disabled={index === 0}
                  onClick={() => step(-1)}
                >
                  <ChevronLeft />
                </button>
                <span>
                  Preview {index + 1} of {list.length}
                </span>
                <button
                  className="icon"
                  aria-label="Next preview"
                  disabled={index === list.length - 1}
                  onClick={() => step(1)}
                >
                  <ChevronRight />
                </button>
              </div>
              <button className="link" onClick={() => w.open(current)}>
                <BookOpen /> Open idea <ArrowUpRight />
              </button>
            </div>
            <Report i={current} preview />
          </section>
        )}
      </div>
    </div>
  );
}
export function VariantC() {
  const w = useApp();
  return (
    <div className="board">
      <header>
        <Brand />
        <SearchBox />
        <CompareButton />
        <CaptureButton />
      </header>
      <div className="boardcontent">
        <Groups />
        <div className="boardheading">
          <h1>{w.filtered ? w.filter.group : "On the desk"}</h1>
          {!w.filtered && (
            <button
              className="tally"
              onClick={() => w.apply({ group: "Updates" })}
            >
              <Sparkles /> <CatchCount /> to review
            </button>
          )}
          <Tools />
        </div>
        {w.filtered && (
          <div className="filters">
            {w.matches.length} results{" "}
            {w.filter.include.join(w.filter.any ? " or " : " + ")}{" "}
            {w.filter.exclude.map((t) => " − " + t)} {w.filter.status}
            <button className="link" onClick={() => w.apply(initial)}>
              Clear filters <X />
            </button>
          </div>
        )}
        {!w.matches.length ? (
          <Empty />
        ) : (
          <div className="files">
            {w.matches.map((i, n) => {
              const edit = i.log.find((c) => c.unseen);
              return (
                <article className={"file " + i.id} key={i.id}>
                  <div className="filetab">
                    <Pick i={i} /> No. {String(n + 1).padStart(2, "0")}
                  </div>
                  <div className="folder">
                    <div className="between">
                      <Status i={i} />
                      <Favorite i={i} />
                    </div>
                    <button
                      data-update={edit ? i.id : undefined}
                      className="filebody"
                      onClick={() => w.open(i)}
                    >
                      <strong>
                        <Glyph idea={i} />
                        {i.title}
                      </strong>
                      <Match i={i} />
                      {sampleIds(i).length ? (
                        <Mock index={sampleIds(i)[0]} />
                      ) : (
                        <span className="filedesc">
                          {i.note || i.summary || "No notes yet"}
                        </span>
                      )}
                      {edit ? (
                        <span className="stamp">
                          <span>
                            <i className="dot" />
                            {countNew(i)} new · {edit.by} · {edit.when}
                          </span>
                          {edit.text}
                        </span>
                      ) : (
                        <Labels i={i} />
                      )}
                      <ArrowUpRight />
                    </button>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
function Assessment({ side }: { side: Finding["side"] }) {
  const Icon = {
    Supports: CircleCheck,
    Contradicts: CircleX,
    Neutral: Scale,
    Inconclusive: CircleHelp,
  }[side];
  return (
    <b className={"assessment " + side}>
      <Icon />
      {side}
    </b>
  );
}
function Evidence({
  i,
  f,
  compact = false,
}: {
  i: Idea;
  f: Finding;
  compact?: boolean;
}) {
  const w = useApp();
  return (
    <div className="finding" data-side={f.side}>
      <div className="between">
        <Assessment side={f.side} />
        <div>
          {!compact && (
            <button
              className="icon"
              aria-label={"Edit " + f.title}
              onClick={() => w.start(i, "finding", f)}
            >
              <Pencil />
            </button>
          )}
          <button
            aria-label={"Pin " + f.title}
            aria-pressed={f.pin}
            onClick={() => w.pin(i, f)}
            className="icon"
          >
            <Pin fill={f.pin ? "currentColor" : "none"} />
          </button>
        </div>
      </div>
      <strong>{f.title}</strong>
      {!compact && <p>{f.body}</p>}
      {!compact && <FindingFiles files={f.files} />}
      <button className="link source" onClick={() => w.inspect(f)}>
        {f.source || "Read finding"} <ArrowUpRight />
      </button>
      {!compact && (
        <small className="finding-credit">
          <UserRound />
          {f.by} <Clock3 />
          {f.when}
        </small>
      )}
    </div>
  );
}
function Findings({ i, compact = false }: { i: Idea; compact?: boolean }) {
  const first = evidence(i),
    rest = i.findings.filter((f) => !first.includes(f));
  const entry = (f: Finding) => (
    <Evidence i={i} f={f} compact={compact} key={f.id} />
  );
  return (
    <>
      {first.map(entry)}
      {!!rest.length && (
        <details open={!compact}>
          <summary>Other findings ({rest.length})</summary>
          {rest.map(entry)}
        </details>
      )}
    </>
  );
}
function ReaderChanges({ i }: { i: Idea }) {
  const w = useApp();
  const edits = i.log.filter((l) => l.unseen);
  if (!edits.length) return null;
  return (
    <section className="reader-changes">
      <h2>
        {edits.length === 1 ? "What changed" : "What changed · " + edits.length}
      </h2>
      {edits.map((change) => {
        const f = i.findings.find((f) => f.id === change.finding);
        return (
          <div key={change.id} className="change-body">
            <div className="change-meta">
              {f && <Assessment side={f.side} />}
              <small>
                {change.by} · {change.when}
              </small>
            </div>
            <h3>{f?.title || change.text}</h3>
            {f ? (
              <>
                <p>{f.body}</p>
                <FindingFiles files={f.files} />
                <button className="link" onClick={() => w.inspect(f)}>
                  {f.source || "Read finding"}
                  <ArrowUpRight />
                </button>
              </>
            ) : null}
          </div>
        );
      })}
    </section>
  );
}

function LatestActivity({ i }: { i: Idea }) {
  const w = useApp();
  return (
    <div className="latest">
      <span className="kicker">Latest activity</span>
      {i.log.slice(0, 2).map((l) => (
        <div key={l.id}>
          {l.finding && i.findings.some((f) => f.id === l.finding) ? (
            <button
              className="link"
              onClick={() =>
                w.inspect(i.findings.find((f) => f.id === l.finding)!)
              }
            >
              {l.text}
              <ArrowUpRight />
            </button>
          ) : (
            l.text
          )}
          <small>
            {l.by} · {l.when}
          </small>
        </div>
      ))}
    </div>
  );
}

function IdeaGallery({ i }: { i: Idea }) {
  const w = useApp();
  return (
    <Gallery
      item={i}
      save={(images) => w.addMockups(i, images)}
      inspect={(index, image, deleting) =>
        w.show({
          type: "mock",
          ideaId: i.id,
          index,
          deleting,
          imageId: image?.id,
          caption: image?.caption,
        })
      }
    />
  );
}

function DetailPage({ i }: { i: Idea }) {
  return (
    <div className="detail">
      <Report key={i.id} i={i} />
      <div className="detail-rail" id="idea-materials">
        <IdeaGallery key={i.id} i={i} />
        {i.volume !== undefined && (
          <section className="metric">
            <ChartNoAxesColumn />
            <span>Monthly searches</span>
            <strong>{i.volume.toLocaleString()}</strong>
          </section>
        )}
        {!!i.log.length && <LatestActivity i={i} />}
      </div>
    </div>
  );
}

function CopyIdeaLink({ i }: { i: Idea }) {
  const w = useApp();
  const [manual, setManual] = useState(false);
  const url = ideaLink(i.id);
  return (
    <>
      <button
        className="icon copy-link"
        title="Copy idea link"
        aria-label="Copy idea link"
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(url);
            w.notify("Idea link copied");
          } catch {
            setManual(true);
          }
        }}
      >
        <Link2 />
      </button>
      {manual && (
        <Modal title="Copy idea link" close={() => setManual(false)}>
          <input
            className="manual-link"
            aria-label="Idea URL"
            value={url}
            readOnly
            onFocus={(e) => e.currentTarget.select()}
          />
        </Modal>
      )}
    </>
  );
}
function Report({
  i: incoming,
  preview = false,
}: {
  i: Idea;
  preview?: boolean;
}) {
  const w = useApp();
  // Keep the text and source controls stationary until the reader loads new evidence.
  const [snapshot, refresh] = useState(incoming);
  const pending =
    preview &&
    incoming.log.some(
      (l) => l.unseen && !snapshot.log.some((old) => old.id === l.id),
    );
  useEffect(() => {
    if (!pending) refresh(incoming);
  }, [incoming, pending]);
  const i = pending ? snapshot : incoming;
  const current = w.ideas.find((x) => x.id === i.id);
  const taskIdea = current ?? i;
  const pendingTasks =
    taskIdea.researchTasks?.filter((task) => !task.done).length ?? 0;
  const others = w.changed.filter((x) => x.id !== i.id);
  const [tab, changeTab] = useState("Overview");
  const isJournal = w.variant === "B";
  const showingChanges = preview && !!countNew(i) && tab === "Overview";
  const q = w.query.toLowerCase();
  const hits = i.findings.filter(
    (f) =>
      q && [f.title, f.body, f.source].some((t) => t.toLowerCase().includes(q)),
  );
  return (
    <article className="report">
      {current && (pending || (!preview && !!countNew(current))) && (
        <button
          className="incoming"
          onClick={() => {
            changeTab("Overview");
            if (preview) refresh(current);
            else w.open(current);
          }}
        >
          New update · Load latest
        </button>
      )}
      <div className="between">
        <div className="inline">
          <Glyph idea={i} />
          <Status i={i} />
          {i.review && (
            <span className="review-due">
              <CalendarCheck />
              <time dateTime={i.review}>{reviewLabel(i.review, w.today)}</time>
            </span>
          )}
        </div>
        <div className="inline">
          {!preview && <CopyIdeaLink i={i} />}
          <Favorite i={i} />
          {!preview && <DeleteIdea w={w} idea={i} />}
          {!preview && (
            <button className="outlined" onClick={() => w.start(i, "idea")}>
              <Pencil />
              Edit idea
            </button>
          )}
        </div>
      </div>
      <h1>{i.title}</h1>
      {preview ? (
        i.tags.length > 0 && <Labels i={i} />
      ) : (
        <div className={"idea-meta" + (i.tags.length === 0 ? " no-tags" : "")}>
          {i.tags.length > 0 && <Labels i={i} />}
          <button
            className="link jump-mockups"
            onClick={() => {
              const rail = document.getElementById("idea-materials");
              rail?.scrollIntoView();
              rail
                ?.querySelector<HTMLButtonElement>(".gallery button")
                ?.focus({ preventScroll: true });
            }}
          >
            <Images /> Mockups ({sampleIds(i).length + (i.uploads?.length ?? 0)}
            )
          </button>
        </div>
      )}
      {i.summary && <p className="intro">{i.summary}</p>}
      {i.source && <blockquote>{i.source}</blockquote>}
      {i.note && (!isJournal || tab === "Overview") && (
        <blockquote className="decision">
          <b>Decision note</b>
          <p>{i.note}</p>
        </blockquote>
      )}
      {hits.map((f) => (
        <button key={f.id} className="link" onClick={() => w.inspect(f)}>
          Search match · {f.source || f.title} <ArrowUpRight />
        </button>
      ))}
      <div className="tabs">
        {["Overview", "Research", "To-do", "Implementation", "History"].map(
          (t) => (
            <button
              key={t}
              aria-pressed={tab === t}
              onClick={() => changeTab(t)}
            >
              {isJournal &&
                (t === "Overview" ? (
                  <NotebookText />
                ) : t === "Research" ? (
                  <FlaskConical />
                ) : t === "To-do" ? (
                  <ListChecks />
                ) : t === "Implementation" ? (
                  <CodeXml />
                ) : (
                  <History />
                ))}
              {t}
              {t === "To-do" && pendingTasks > 0 && (
                <span className="tab-count">{pendingTasks}</span>
              )}
              {isJournal && t === "Research" && (
                <span className="tab-count">{i.findings.length}</span>
              )}
            </button>
          ),
        )}
      </div>
      {tab === "Implementation" ? (
        <ImplementationTab idea={current ?? i} save={w.saveImplementation} />
      ) : tab === "To-do" ? (
        <Checklist idea={taskIdea} save={w.saveTask} />
      ) : tab === "History" ? (
        <div className="history">
          {!i.log.length && <p>No changes yet.</p>}
          {i.log.map((l) => (
            <div key={l.id}>
              <History />
              <div>
                {l.text}
                <small>
                  {l.by} · {l.when}
                </small>
              </div>
            </div>
          ))}
        </div>
      ) : (
        <>
          {showingChanges && <ReaderChanges i={i} />}
          {tab === "Overview" && i.log.length > 0 && preview && !isJournal && (
            <LatestActivity i={i} />
          )}
          {tab === "Overview" && (
            <div className="rationale">
              {[
                ["Why build", i.why],
                ["Why pass", i.against],
                ["Risks", i.risk],
                ["Competition", i.competition],
              ].map(([label, value], n) => {
                const Icon = [Compass, ShieldQuestion, CircleAlert, Scale][n];
                return (
                  value && (
                    <section key={label} className={"reason reason-" + n}>
                      <h3>
                        {(!preview || isJournal) && <Icon />}
                        {label}
                      </h3>
                      <p>{value}</p>
                    </section>
                  )
                );
              })}
            </div>
          )}
          {showingChanges && i.findings.length ? (
            <button className="link" onClick={() => changeTab("Research")}>
              Read all findings ({i.findings.length}) <ArrowRight />
            </button>
          ) : (
            <>
              <div className="between">
                <h2>
                  Findings <small>{i.findings.length}</small>
                </h2>
                <button
                  className="outlined"
                  onClick={() => w.start(i, "finding")}
                >
                  <Plus />
                  Add finding
                </button>
              </div>
              {!i.findings.length && (
                <p>Add a source and what you learned from it.</p>
              )}
              <Findings i={i} />
            </>
          )}
          {preview && i.volume !== undefined && (
            <p>Monthly searches · {i.volume}</p>
          )}
          {preview && <IdeaGallery i={incoming} />}
        </>
      )}
      {!preview && !!others.length && (
        <button
          className="link"
          onClick={() => {
            changeTab("Overview");
            w.open(others[0]);
          }}
        >
          Next update · <Glyph idea={others[0]} />
          {others[0].title} <ArrowRight />
        </button>
      )}
    </article>
  );
}
function Comparison() {
  const w = useApp();

  const fields = [
    "Why build",
    "Risks",
    "Why pass",
    "Evidence",
    "Competition",
    "Monthly searches",
    "Status",
    "Source",
  ] as const;
  return (
    <div className="comparison">
      <div className="between">
        <h1>Compare ideas</h1>
        <button className="subtle" onClick={w.clearComparison}>
          <X />
          Clear comparison
        </button>
        <button className="outlined" onClick={() => w.show({ type: "picker" })}>
          <Settings2 />
          Choose ideas
        </button>
      </div>
      <label className="jump">
        Jump to{" "}
        <select
          value=""
          onChange={(e) =>
            document.getElementById(e.target.value)?.scrollIntoView()
          }
        >
          <option disabled value="">
            Comparison field
          </option>
          {fields.map((field) => (
            <option key={field}>{field}</option>
          ))}
        </select>
      </label>
      {fields.map((field) => (
        <section key={field} id={field}>
          <h2>{field}</h2>
          <div
            className="cells"
            style={{
              gridTemplateColumns:
                "repeat(" + w.selected.length + ",minmax(0,1fr))",
            }}
          >
            {w.selected.map((i) => {
              const content = {
                "Why build": i.why,
                "Why pass": i.against,
                Risks: i.risk,
                Competition: i.competition,
                "Monthly searches": i.volume ?? "Unknown",
                Status: <Status i={i} />,
                Source: i.source,
                Evidence: i.findings.length ? (
                  <Findings compact i={i} />
                ) : (
                  i.competition || "No evidence yet"
                ),
              };
              return (
                <div key={i.id}>
                  <button className="link" onClick={() => w.open(i)}>
                    <Glyph idea={i} />
                    {i.title}
                    {w.ideas.some(
                      (other) => other.id !== i.id && other.title === i.title,
                    )
                      ? " · " + i.status
                      : ""}
                    <ArrowUpRight />
                  </button>
                  <div>
                    {content[field] === "" ? "Not recorded" : content[field]}
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      ))}
    </div>
  );
}
function Popup() {
  const w = useApp(),
    p = w.popup;
  const [id, choose] = useState(
    w.view.page === "detail" ? w.view.item.id : w.ideas[0]?.id,
  );
  const [deleteError, setDeleteError] = useState("");
  const [selected, setSelected] = useState(w.selected.map((i) => i.id));
  const close = () =>
    p?.type === "source" ? w.dismissSource() : w.show(undefined);
  if (!p) return null;
  if (p.type === "menu")
    return (
      <Modal title="Workspace" close={close}>
        <Groups />
        <Tags />
        <WorkspaceLinks />
      </Modal>
    );
  if (p.type === "source")
    return (
      <Modal title={p.item.source || "Finding"} close={close}>
        <div className="stack">
          <b>{p.item.title}</b>
          <p>{p.item.body}</p>
          <FindingFiles files={p.item.files} />
          <small>
            {p.item.by} · {p.item.when}
          </small>
          <button className="outlined" onClick={close}>
            Back to reading
          </button>
        </div>
      </Modal>
    );
  if (p.type === "mock" && p.deleting)
    return (
      <Modal title="Delete mockup?" close={close}>
        <p>
          “{p.caption || "Mockup " + (p.index + 1)}” will be permanently removed
          from this idea.
        </p>
        {deleteError && <p role="alert">{deleteError}</p>}
        <footer>
          <button className="outlined" onClick={close}>
            Cancel
          </button>
          <button
            className="primary"
            onClick={async () => {
              try {
                w.removeMockup(p.ideaId, p.index, p.imageId);
              } catch (error) {
                setDeleteError(
                  error instanceof Error
                    ? error.message
                    : "Could not delete the mockup.",
                );
                return;
              }
              close();
              if (p.imageId) {
                try {
                  await deleteUpload(p.imageId);
                } catch {
                  w.notify(
                    "Mockup removed, but the browser could not clear its file.",
                  );
                  return;
                }
              }
              w.notify("Mockup deleted");
            }}
          >
            <Trash2 />
            Delete mockup
          </button>
        </footer>
      </Modal>
    );
  if (p.type === "mock")
    return (
      <Modal
        wide={!!p.imageId}
        title={p.caption || "Mockup " + (p.index + 1)}
        close={close}
      >
        {p.imageId ? (
          <UploadedImage id={p.imageId} caption={p.caption || "Mockup"} />
        ) : (
          <Mock index={p.index} />
        )}
        <footer>
          <button
            className="link"
            onClick={() => w.show({ ...p, deleting: true })}
          >
            <Trash2 />
            Delete mockup
          </button>
        </footer>
      </Modal>
    );
  if (p.type === "picker")
    return (
      <Modal title="Choose 2–4 ideas" close={close}>
        <div className="stack">
          {w.ideas.map((i) => (
            <label key={i.id} className="choice">
              <input
                type="checkbox"
                checked={selected.includes(i.id)}
                disabled={selected.length >= 4 && !selected.includes(i.id)}
                onChange={(e) =>
                  setSelected(
                    e.target.checked
                      ? [...selected, i.id]
                      : selected.filter((s) => s !== i.id),
                  )
                }
              />
              <Glyph idea={i} />
              <span>{i.title}</span> <Status i={i} />
            </label>
          ))}
        </div>
        <footer>
          {(w.selected.length > 0 || selected.length > 0) && (
            <button className="subtle" onClick={w.clearComparison}>
              Clear comparison
            </button>
          )}
          <button
            className="primary"
            disabled={selected.length < 2}
            onClick={() => {
              w.select(selected);
              close();
              if (w.view.page !== "compare")
                w.go({ page: "compare" }, selected);
            }}
          >
            Compare {selected.length} ideas
          </button>
        </footer>
      </Modal>
    );
  if (p.type === "filters")
    return (
      <Modal title="Filter ideas" close={close}>
        <FilterOptions close={close} />
      </Modal>
    );
  return (
    <Modal title="Prototype tools" close={close}>
      <div className="stack">
        <small>
          Fictional data stored in this browser. Use another tab to try
          concurrent edits.
        </small>
        <label className="choice">
          <input
            type="checkbox"
            checked={w.offline}
            onChange={(e) => {
              w.warn("");
              w.disconnect(e.target.checked);
            }}
          />
          Simulate offline
        </label>
        <label className="choice">
          <input
            type="checkbox"
            checked={w.fail}
            onChange={(e) => w.failNext(e.target.checked)}
          />
          Fail the next save
        </label>
        {id && (
          <>
            <label>
              Agent target
              <select value={id} onChange={(e) => choose(e.target.value)}>
                {w.ideas.map((i) => (
                  <option key={i.id} value={i.id}>
                    {i.title} · {i.status}
                  </option>
                ))}
              </select>
            </label>
            <div className="inline wrap">
              {(["finding", "mock", "tags"] as const).map((k) => (
                <button
                  className="outlined"
                  key={k}
                  onClick={() => {
                    w.simulate(id, k);
                    close();
                  }}
                >
                  {k === "tags"
                    ? "Reorganize tags"
                    : k === "mock"
                      ? "Add mockup"
                      : "Add finding"}
                </button>
              ))}
            </div>
          </>
        )}
        <h3>Replace demo data and drafts</h3>
        <div className="inline wrap">
          {["Sample", "Empty", "Long"].map((s) => (
            <button key={s} onClick={() => w.reset(s)} className="outlined">
              {s === "Sample" ? "Reset samples" : s + " library"}
            </button>
          ))}
        </div>
      </div>
    </Modal>
  );
}
function Editor({ capture = false }: { capture?: boolean }) {
  const w = useApp(),
    d = w.draft,
    c = w.capture;
  const title = c.title.trim() || titleFor(c.source);
  const close = () => {
    if (!w.busy) {
      w.warn("");
      if (capture) w.add(false);
      else w.edit(false);
    }
  };
  const label = capture
    ? "New idea"
    : d?.type === "idea"
      ? "Edit idea"
      : d?.base
        ? "Edit finding"
        : "New finding";
  const save = capture
    ? "Save idea"
    : d?.type === "finding"
      ? "Save finding"
      : "Save changes";
  const valid = capture
    ? title
    : d?.value.title.trim() ||
      (d?.type === "finding" && (d.value.body.trim() || d.value.files?.length));
  return (
    <Modal title={label} close={close}>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (!w.busy && valid) capture ? w.create() : w.commit();
        }}
      >
        <fieldset className="stack" disabled={w.busy}>
          {capture ? (
            <>
              <label>
                Link or quotation
                <textarea
                  value={c.source}
                  placeholder="Paste what sparked the idea…"
                  onChange={(e) => w.write({ ...c, source: e.target.value })}
                />
              </label>
              <label>
                Title
                <input
                  maxLength={240}
                  value={c.title}
                  placeholder={title || "Or start with just a title"}
                  onFocus={() => {
                    if (!c.title && title) w.write({ ...c, title });
                  }}
                  onChange={(e) => w.write({ ...c, title: e.target.value })}
                />
              </label>
              <IconPicker
                value={iconFor(c)}
                onChange={(icon) => w.write({ ...c, icon })}
              />
              {c.source && !c.title && (
                <small>
                  Will save as <b>{title}</b>. Your original source stays with
                  the idea.
                </small>
              )}
              {w.ideas.some(
                (i) => i.title.toLowerCase() === title.toLowerCase(),
              ) && (
                <p role="status">
                  An idea with this title already exists. You can still save
                  another.
                </p>
              )}
            </>
          ) : d?.type === "finding" ? (
            <>
              <label>
                Finding title
                <input
                  maxLength={240}
                  placeholder="Optional with notes or a file"
                  value={d.value.title}
                  onChange={(e) =>
                    w.setDraft({
                      ...d,
                      value: { ...d.value, title: e.target.value },
                    })
                  }
                />
              </label>
              <label>
                Notes
                <textarea
                  rows={4}
                  value={d.value.body}
                  onChange={(e) =>
                    w.setDraft({
                      ...d,
                      value: { ...d.value, body: e.target.value },
                    })
                  }
                />
              </label>
              <label>
                Source
                <input
                  placeholder="Name, quote or link"
                  value={d.value.source}
                  onChange={(e) =>
                    w.setDraft({
                      ...d,
                      value: { ...d.value, source: e.target.value },
                    })
                  }
                />
              </label>
              <FilePicker
                files={d.value.files ?? []}
                add={w.attachFiles}
                change={(files) =>
                  w.setDraft({ ...d, value: { ...d.value, files } })
                }
              />
              <label>
                Assessment
                <select
                  value={d.value.side}
                  onChange={(e) =>
                    w.setDraft({
                      ...d,
                      value: {
                        ...d.value,
                        side: e.target.value as Finding["side"],
                      },
                    })
                  }
                >
                  {assessments.map((s) => (
                    <option key={s}>{s}</option>
                  ))}
                </select>
              </label>
              {d.base && !w.conflict && (
                <button
                  type="button"
                  className="link"
                  onClick={() => w.simulate(d.id, "conflict")}
                >
                  Simulate an agent edit
                </button>
              )}
              {w.conflict && w.remote && (
                <div className="conflict" role="alert">
                  <b>Another edit arrived from {w.remote.by}</b>
                  <p>
                    {w.remote.title} · {w.remote.side}
                  </p>
                  <p>{w.remote.body}</p>
                  <p>{w.remote.source}</p>
                  <p>
                    Your draft is above. Save it as a separate finding to keep
                    both versions.
                  </p>
                  <button
                    className="outlined"
                    type="button"
                    onClick={() => {
                      w.setDraft({
                        ...d,
                        base: undefined,
                        value: { ...d.value, id: newId() },
                      });
                      w.warn("");
                    }}
                  >
                    Keep both as separate findings
                  </button>
                </div>
              )}
            </>
          ) : d?.type === "idea" ? (
            <>
              <label>
                Title
                <input
                  maxLength={240}
                  value={d.value.title}
                  onChange={(e) =>
                    w.setDraft({
                      ...d,
                      value: { ...d.value, title: e.target.value },
                    })
                  }
                />
              </label>
              <IconPicker
                value={iconFor(d.value)}
                onChange={(icon) =>
                  w.setDraft({ ...d, value: { ...d.value, icon } })
                }
              />
              <div className="review-fields">
                <label>
                  Status
                  <select
                    value={d.value.status}
                    onChange={(e) =>
                      w.setDraft({
                        ...d,
                        value: {
                          ...d.value,
                          status: e.target.value as Idea["status"],
                        },
                      })
                    }
                  >
                    {stages.map((s) => (
                      <option key={s}>{s}</option>
                    ))}
                  </select>
                </label>
                <div className="review-date">
                  <label>
                    Review date
                    <input
                      type="date"
                      max="9999-12-31"
                      aria-describedby="review-hint"
                      value={d.value.review ?? ""}
                      onChange={(e) =>
                        w.setDraft({
                          ...d,
                          value: {
                            ...d.value,
                            review: e.target.value || undefined,
                          },
                        })
                      }
                    />
                  </label>
                  <button
                    type="button"
                    className="link"
                    aria-label={
                      d.value.review
                        ? "Clear review date"
                        : "Set review date to today"
                    }
                    onClick={() =>
                      w.setDraft({
                        ...d,
                        value: {
                          ...d.value,
                          review: d.value.review ? undefined : w.today,
                        },
                      })
                    }
                  >
                    {d.value.review ? "Clear" : "Today"}
                  </button>
                </div>
                <small id="review-hint">
                  <CalendarCheck />
                  Show this idea in Due for review on Home from this date.
                </small>
              </div>
              <TagEditor
                known={w.tags}
                selected={d.value.tags}
                query={d.tagQuery ?? ""}
                onChange={(tags, tagQuery) =>
                  w.setDraft({ ...d, tagQuery, value: { ...d.value, tags } })
                }
              />
              {(
                [
                  "note",
                  "summary",
                  "source",
                  "why",
                  "against",
                  "risk",
                  "competition",
                ] as const
              ).map((field, n) => (
                <label key={field}>
                  {
                    [
                      "Decision note",
                      "Summary",
                      "Original source",
                      "Why build",
                      "Why pass",
                      "Risks",
                      "Competition",
                    ][n]
                  }
                  <textarea
                    value={d.value[field]}
                    onChange={(e) =>
                      w.setDraft({
                        ...d,
                        value: { ...d.value, [field]: e.target.value },
                      })
                    }
                  />
                </label>
              ))}
            </>
          ) : null}
          <label className="choice">
            <input
              type="checkbox"
              checked={w.offline}
              onChange={(e) => {
                w.warn("");
                w.disconnect(e.target.checked);
              }}
            />
            Simulate offline
          </label>
        </fieldset>
        <footer>
          <div aria-live="polite" className="feedback">
            {w.error ||
              (w.offline
                ? "Offline · Draft kept on this device"
                : "Draft kept in this browser")}
          </div>
          {!capture && (
            <button
              type="button"
              className="link"
              onClick={w.quick}
              disabled={w.busy}
            >
              <Plus />
              New idea
            </button>
          )}
          <button
            type="button"
            disabled={w.busy}
            onClick={() => {
              if (capture) w.write({ title: "", source: "", id: newId() });
              else w.setDraft(null);
              close();
            }}
          >
            Discard
          </button>
          <button
            type="submit"
            className="primary"
            disabled={!valid || w.busy || (!capture && !!w.conflict)}
          >
            {w.busy ? "Saving…" : save}
          </button>
        </footer>
      </form>
    </Modal>
  );
}
function Switcher() {
  const w = useApp();
  return (
    <div className="switcher">
      <button aria-label="Previous design" onClick={() => w.cycle(-1)}>
        <ChevronLeft />
      </button>
      <span>
        {w.variant} · {variants[w.variant]}
      </span>
      <button aria-label="Next design" onClick={() => w.cycle(1)}>
        <ChevronRight />
      </button>
      <button
        aria-label="Prototype tools"
        onClick={() => w.show({ type: "demo" })}
      >
        <Settings2 />
      </button>
    </div>
  );
}
function AppFooter() {
  const [shortcuts, setShortcuts] = useState(false);
  return (
    <footer className="app-footer">
      <span className="footer-brand">
        Idea Journal <small>M0 preview</small>
      </span>
      <span>
        <HardDrive />
        Data stays in this browser
      </span>
      <button onClick={() => setShortcuts(true)}>
        <Keyboard />
        Keyboard shortcuts
      </button>
      {shortcuts && (
        <Modal title="Keyboard shortcuts" close={() => setShortcuts(false)}>
          <dl className="key-list">
            <dt>Capture a new idea</dt>
            <dd>
              <kbd>N</kbd>
            </dd>
            <dt>Search in Browse</dt>
            <dd>
              <kbd>/</kbd>
            </dd>
            <dt>Move through ideas in Browse</dt>
            <dd>
              <kbd>↑</kbd> <kbd>↓</kbd>
            </dd>
            <dt>Pick up or drop a focused drag handle</dt>
            <dd>
              <kbd>Space</kbd>
            </dd>
            <dt>Close a dialog or cancel a drag</dt>
            <dd>
              <kbd>Esc</kbd>
            </dd>
          </dl>
        </Modal>
      )}
    </footer>
  );
}
function App() {
  const [signedIn, setSignedIn] = useStored("demo-session", () => true);
  return signedIn ? (
    <Journal logout={() => setSignedIn(false)} />
  ) : (
    <SignedOut login={() => setSignedIn(true)} />
  );
}
function Journal({ logout }: { logout: () => void }) {
  const w = useWorkspace(logout);
  document.body.dataset.variant = w.variant;
  const page = w.view;
  return (
    <Context.Provider value={w}>
      <MotionConfig reducedMotion="user">
        <main tabIndex={-1}>
          {page.page === "home" ||
          page.page === "about" ||
          page.page === "trash" ? (
            <div className="journal">
              <JournalHeader />
              {page.page === "home" ? (
                <Home w={w} />
              ) : page.page === "trash" ? (
                <Trash w={w} />
              ) : (
                <About />
              )}
            </div>
          ) : page.page === "browse" ? (
            w.variant === "A" ? (
              <VariantA />
            ) : w.variant === "B" ? (
              <VariantB />
            ) : (
              <VariantC />
            )
          ) : (
            <>
              <header className="readingbar">
                <button className="subtle" onClick={w.back}>
                  <ArrowLeft />
                  {w.fromCompare
                    ? "Comparison"
                    : w.parent === "home"
                      ? "Home"
                      : w.parent === "about"
                        ? "About"
                        : w.parent === "detail"
                          ? "Back"
                          : "Library"}
                </button>
                {page.page === "detail" && !w.fromCompare && <CompareButton />}
                <ThemeControl />
                <CaptureButton />
                <Account
                  logout={w.logout}
                  tools={() => w.show({ type: "demo" })}
                />
              </header>
              {page.page === "compare" ? (
                <Comparison />
              ) : page.page === "missing" ? (
                <div className="empty">
                  <h1>Idea unavailable</h1>
                  <p>This link doesn’t match the library in this browser.</p>
                  <button
                    className="link"
                    onClick={() => w.go({ page: "trash" })}
                  >
                    Check Trash
                  </button>
                  <button className="primary" onClick={() => w.browse()}>
                    Go to library
                  </button>
                </div>
              ) : (
                <DetailPage i={page.item} />
              )}
            </>
          )}
        </main>
        <AppFooter />
        <div className="shelf">
          {w.offline && (
            <button onClick={() => w.disconnect(false)}>
              Offline · Reconnect
            </button>
          )}
          {w.draft && !w.target && page.page !== "trash" && (
            <button onClick={() => w.go({ page: "trash" })}>
              <Trash2 />
              Draft in Trash
            </button>
          )}
          {w.draft && w.target && !w.editing && (
            <button onClick={() => w.edit(true)}>
              <NotebookPen />
              Resume draft
            </button>
          )}
          {(w.capture.source || w.capture.title || w.capture.icon) &&
            !w.adding && <button onClick={w.quick}>Resume capture</button>}
          {w.selected.length > 0 &&
            (page.page === "browse" || page.page === "home") && (
              <>
                <CompareButton />
                <button
                  aria-label="Clear comparison"
                  title="Clear comparison"
                  onClick={w.clearComparison}
                >
                  <X />
                </button>
              </>
            )}
        </div>
        {comparingDesigns && <Switcher />}
        {w.popup && <Popup />}
        {w.editing && w.draft && w.target && <Editor />}
        {w.adding && <Editor capture />}
        <div role="status" className={w.toast ? "toast" : ""}>
          {w.toast}
        </div>
      </MotionConfig>
    </Context.Provider>
  );
}
createRoot(document.getElementById("root")!).render(<App />);
