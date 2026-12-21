import { useId, useRef, useState } from "react";
import {
  ChevronDown,
  Search,
  Laptop,
  Smartphone,
  Cloud,
  Database,
  Bot,
  Cpu,
  Bug,
  Shield,
  Lock,
  KeyRound,
  Wifi,
  Wrench,
  CalendarDays,
  ListChecks,
  Folder,
  Mail,
  MessageCircle,
  Users,
  Store,
  ShoppingCart,
  Wallet,
  Target,
  TrendingUp,
  Trophy,
  Film,
  Mic,
  Headphones,
  PenTool,
  Image,
  GraduationCap,
  Plane,
  MapPin,
  Dumbbell,
  Coffee,
  House,
  Sun,
  BookOpen,
  Box,
  Camera,
  ChartNoAxesColumn,
  Check,
  CodeXml,
  FileText,
  FlaskConical,
  Gamepad2,
  Globe,
  Heart,
  Leaf,
  Lightbulb,
  Music,
  Palette,
  Puzzle,
  Rocket,
  Terminal,
  Timer,
} from "lucide-react";
type Idea = { id: string; icon?: IdeaIcon };

const icons = {
  document: [FileText, "Document", "plum"],
  book: [BookOpen, "Book", "plum"],
  terminal: [Terminal, "Terminal", "green"],
  timer: [Timer, "Timer", "orange"],
  flask: [FlaskConical, "Flask", "blue"],
  puzzle: [Puzzle, "Puzzle", "pink"],
  lightbulb: [Lightbulb, "Lightbulb", "orange"],
  rocket: [Rocket, "Rocket", "pink"],
  globe: [Globe, "Globe", "blue"],
  code: [CodeXml, "Code", "green"],
  palette: [Palette, "Palette", "plum"],
  chart: [ChartNoAxesColumn, "Chart", "blue"],
  music: [Music, "Music", "pink"],
  camera: [Camera, "Camera", "orange"],
  gamepad: [Gamepad2, "Gamepad", "plum"],
  leaf: [Leaf, "Leaf", "green"],
  heart: [Heart, "Heart", "pink"],
  box: [Box, "Box", "orange"],
  laptop: [Laptop, "Laptop", "blue"],
  phone: [Smartphone, "Phone", "green"],
  cloud: [Cloud, "Cloud", "blue"],
  database: [Database, "Database", "plum"],
  bot: [Bot, "Bot", "orange"],
  chip: [Cpu, "Chip", "green"],
  bug: [Bug, "Bug", "pink"],
  shield: [Shield, "Shield", "blue"],
  lock: [Lock, "Lock", "orange"],
  key: [KeyRound, "Key", "plum"],
  wifi: [Wifi, "Wifi", "green"],
  tools: [Wrench, "Tools", "blue"],
  calendar: [CalendarDays, "Calendar", "orange"],
  tasks: [ListChecks, "Tasks", "green"],
  folder: [Folder, "Folder", "orange"],
  mail: [Mail, "Mail", "blue"],
  chat: [MessageCircle, "Chat", "pink"],
  people: [Users, "People", "plum"],
  store: [Store, "Store", "blue"],
  cart: [ShoppingCart, "Cart", "orange"],
  wallet: [Wallet, "Wallet", "green"],
  target: [Target, "Target", "pink"],
  trend: [TrendingUp, "Trend", "green"],
  award: [Trophy, "Award", "orange"],
  film: [Film, "Film", "plum"],
  microphone: [Mic, "Microphone", "pink"],
  headphones: [Headphones, "Headphones", "blue"],
  writing: [PenTool, "Writing", "green"],
  photo: [Image, "Photo", "plum"],
  education: [GraduationCap, "Education", "orange"],
  travel: [Plane, "Travel", "blue"],
  map: [MapPin, "Map", "pink"],
  fitness: [Dumbbell, "Fitness", "green"],
  coffee: [Coffee, "Coffee", "orange"],
  home: [House, "Home", "plum"],
  sun: [Sun, "Sun", "orange"],
} as const;
export type IdeaIcon = keyof typeof icons;
const catalog = Object.keys(icons) as IdeaIcon[];

// Earlier demo libraries derived the sample icons from their IDs.
const legacy = new Map<string, IdeaIcon>([
  ["ledger", "book"],
  ["logs", "terminal"],
  ["timer", "timer"],
  ["tests", "flask"],
  ["plugin", "puzzle"],
]);

export function iconFor(idea: Pick<Idea, "id" | "icon">): IdeaIcon {
  if (idea.icon && Object.hasOwn(icons, idea.icon)) return idea.icon;
  return legacy.get(idea.id) ?? "document";
}

function SymbolTile({ icon }: { icon: IdeaIcon }) {
  const [Icon, , tone] = icons[icon];
  return (
    <span aria-hidden="true" className={"glyph tone-" + tone} data-icon={icon}>
      <Icon />
    </span>
  );
}

export function Glyph({ idea }: { idea: Idea }) {
  return <SymbolTile icon={iconFor(idea)} />;
}

export function IconPicker({
  value,
  onChange,
}: {
  value: IdeaIcon;
  onChange: (icon: IdeaIcon) => void;
}) {
  const id = useId();
  const trigger = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const choices = catalog.filter((key) =>
    icons[key][1].toLowerCase().includes(query.trim().toLowerCase()),
  );

  function close() {
    setOpen(false);
    setQuery("");
  }
  function choose(key: IdeaIcon) {
    onChange(key);
    close();
    trigger.current?.focus();
  }

  return (
    <div
      className="idea-icons"
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) close();
      }}
      onKeyDown={(e) => {
        if (!open) return;
        if (e.key === "Escape") {
          e.preventDefault();
          close();
          trigger.current?.focus();
        }
      }}
    >
      <button
        className="icon-trigger"
        type="button"
        ref={trigger}
        aria-controls={open ? id : undefined}
        aria-expanded={open}
        onClick={(e) => {
          if (open) return close();
          const keyboard = e.detail === 0;
          trigger.current?.focus({ preventScroll: true });
          setOpen(true);
          requestAnimationFrame(() => {
            if (keyboard)
              panel.current
                ?.querySelector("input")
                ?.focus({ preventScroll: true });
            panel.current
              ?.querySelector('[aria-pressed="true"]')
              ?.scrollIntoView({ block: "nearest" });
            panel.current?.scrollIntoView({ block: "nearest" });
          });
        }}
      >
        Idea icon <SymbolTile icon={value} />
        <span>{icons[value][1]}</span>
        <ChevronDown />
      </button>
      {open && (
        <div className="icon-menu" id={id} ref={panel}>
          <div className="icon-search">
            <Search />
            <input
              type="search"
              aria-label="Find an icon"
              placeholder={`Search ${catalog.length} icons`}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === "ArrowDown") {
                  e.preventDefault();
                  if (e.key === "Enter" && choices.length) choose(choices[0]);
                  else panel.current?.querySelector("button")?.focus();
                }
              }}
            />
          </div>
          {choices.length ? (
            <div
              className="icon-grid"
              role="group"
              aria-label="Choose an icon"
              onKeyDown={(e) => {
                const grid = e.currentTarget;
                const cols =
                  getComputedStyle(grid).gridTemplateColumns.split(" ").length;
                const delta: Record<string, number> = {
                  ArrowLeft: -1,
                  ArrowRight: 1,
                  ArrowUp: -cols,
                  ArrowDown: cols,
                };
                if (!Object.hasOwn(delta, e.key)) return;
                e.preventDefault();
                const buttons = Array.from(grid.querySelectorAll("button"));
                const next =
                  buttons.indexOf(e.target as HTMLButtonElement) + delta[e.key];
                if (next < 0 && e.key === "ArrowUp")
                  panel.current?.querySelector("input")?.focus();
                else buttons[next]?.focus();
              }}
            >
              {choices.map((key) => (
                <button
                  type="button"
                  key={key}
                  value={key}
                  title={icons[key][1]}
                  aria-label={icons[key][1]}
                  aria-pressed={key === value}
                  tabIndex={
                    key === (choices.includes(value) ? value : choices[0])
                      ? 0
                      : -1
                  }
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => choose(key)}
                >
                  <SymbolTile icon={key} />
                  {key === value && <Check aria-hidden="true" />}
                </button>
              ))}
            </div>
          ) : (
            <p role="status">No matching icons. Try another name.</p>
          )}
        </div>
      )}
    </div>
  );
}
