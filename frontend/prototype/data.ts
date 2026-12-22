import type { IdeaIcon } from "./idea-icons";
import { randomUUID } from "../shared/uuid";

export const stages = [
  "Initial",
  "Exploring",
  "Shortlisted",
  "Committed",
  "Built",
  "Shelved",
  "Rejected",
] as const;
export const assessments = [
  "Supports",
  "Contradicts",
  "Neutral",
  "Inconclusive",
] as const;
export type FindingFile = {
  id: string;
  name: string;
  bytes: number;
  caption: string;
  preview: "image" | "pdf" | "none";
};
export type Finding = {
  files?: FindingFile[];
  id: string;
  title: string;
  body: string;
  source: string;
  side: (typeof assessments)[number];
  pin: boolean;
  by: string;
  when: string;
};
export type Change = {
  id: string;
  text: string;
  by: string;
  when: string;
  unseen: boolean;
  finding?: string;
  workedAt?: number;
  deletedAt?: number;
};
export type UploadedMockup = { id: string; name: string; caption: string };
export type ResearchTask = { id: string; title: string; done: boolean };
export type Implementation = {
  scope?: string;
  approach?: string;
  acceptance?: string;
  dependencies?: string;
  milestone?: string;
  targetDate?: string;
  repository?: string;
  liveUrl?: string;
};
export type Idea = {
  icon?: IdeaIcon;
  trashedAt?: number;
  implementation?: Implementation;
  researchTasks?: ResearchTask[];
  createdAt?: number;
  id: string;
  title: string;
  tags: string[];
  status: (typeof stages)[number];
  summary: string;
  source: string;
  why: string;
  risk: string;
  against: string;
  competition: string;
  volume?: number;
  note: string;
  findings: Finding[];
  log: Change[];
  favorite: boolean;
  when: string;
  review?: string;
  lastWorkedAt?: number;
  mocks?: number | number[];
  uploads?: UploadedMockup[];
};
export const day = 86400000;
export function sampleIds(i: Idea) {
  return Array.isArray(i.mocks)
    ? i.mocks
    : Array.from({ length: i.mocks ?? 0 }, (_, n) => n);
}
export const topics = ["Rust", "CLI", "open source", "web"];
export const newId = randomUUID;
export function titleFor(text: string) {
  const raw = text.trim();
  try {
    const u = new URL(raw);
    if (["https:", "http:"].includes(u.protocol)) return u.hostname;
  } catch {
    /* quotation */
  }
  return raw.split(/\s+/).slice(0, 7).join(" ").slice(0, 240);
}
export function blank(title: string): Idea {
  return {
    id: newId(),
    title,
    tags: [],
    status: "Initial",
    summary: "",
    source: "",
    why: "",
    risk: "",
    against: "",
    competition: "",
    note: "",
    findings: [],
    log: [],
    favorite: false,
    when: "Just now",
    lastWorkedAt: Date.now(),
  };
}
export function evidence(i: Idea) {
  return assessments.slice(0, 2).flatMap((side) => {
    const all = i.findings.filter((f) => f.side === side),
      pins = all.filter((f) => f.pin);
    return pins.length ? pins : all.slice(0, 1);
  });
}
const sampleAge: Record<string, number> = { e1: 2.3, e2: 2.29, e3: 1.2, e4: 1 };

// Libraries saved by the earlier demo have no timestamps. Only the original
// sample log entries have known ages. Keep undated changes out of edit counts.
export function editTime(change: Change) {
  return (
    change.workedAt ??
    (sampleAge[change.id] ? Date.now() - sampleAge[change.id] * day : undefined)
  );
}
export function workTime(i: Idea) {
  return (
    i.lastWorkedAt ??
    (i.when === "Just now"
      ? Date.now()
      : (i.log.map(editTime).find(Boolean) ??
        Date.now() - (i.id === "tests" ? 46 : 7) * day))
  );
}
function change(
  id: string,
  text: string,
  by: string,
  when: string,
  finding?: string,
): Change {
  return {
    id,
    text,
    by,
    when,
    finding,
    unseen: true,
    workedAt: Date.now() - sampleAge[id] * day,
  };
}
const research = "Research assistant",
  scout = "Tool scout";
// Keep dates as local calendar days. UTC conversion can shift a chosen date.
export function calendarDate(offset = 0) {
  const d = new Date();
  d.setDate(d.getDate() + offset);
  return [
    d.getFullYear(),
    String(d.getMonth() + 1).padStart(2, "0"),
    String(d.getDate()).padStart(2, "0"),
  ].join("-");
}

export function reviewLabel(date: string, today: string) {
  if (date === today) return "Review today";
  const label = new Date(date + "T12:00:00").toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
    ...(date.slice(0, 4) !== today.slice(0, 4) && { year: "numeric" }),
  });
  return date < today ? "Overdue · " + label : "Review " + label;
}

export function reviewSamples(): Idea[] {
  function sample(
    id: string,
    title: string,
    icon: Idea["icon"],
    daysAgo: number,
    summary: string,
  ): Idea {
    return {
      ...blank(title),
      id,
      icon,
      summary,
      createdAt: Date.now() - (daysAgo + 4) * day,
      lastWorkedAt: Date.now() - daysAgo * day,
      when: daysAgo + " days ago",
    };
  }
  return [
    {
      ...sample(
        "trails",
        "Trail notes",
        "map",
        35,
        "Save offline waypoints with a voice memo for the hike back.",
      ),
      status: "Shortlisted",
      review: calendarDate(-1),
      note: "Compare the two offline maps after the weekend hike.",
    },
    {
      ...sample(
        "quiet",
        "Quiet hours",
        "headphones",
        41,
        "Group notifications into a single digest between meetings.",
      ),
      status: "Initial",
      review: calendarDate(-3),
      note: "Check whether the team still wants a lunch break digest.",
    },
    sample(
      "pantry",
      "Pantry scan",
      "cart",
      38,
      "Suggest dinner from the ingredients that expire first.",
    ),
    {
      ...sample(
        "reading",
        "Reading queue",
        "book",
        53,
        "Turn saved articles into a playlist for the morning commute.",
      ),
      status: "Shortlisted",
    },
    {
      ...sample(
        "garden",
        "Window garden",
        "leaf",
        42,
        "Plan watering around the light each windowsill gets.",
      ),
      review: calendarDate(7),
    },
  ];
}

export function seed(): Idea[] {
  return [
    {
      ...blank("Pocket ledger"),
      id: "ledger",
      icon: "book",
      researchTasks: [
        {
          id: newId(),
          title: "Compare a week of manual entry with bank imports",
          done: false,
        },
        {
          id: newId(),
          title: "Ask how people handle a backlog of receipts",
          done: false,
        },
        {
          id: newId(),
          title: "Interview a developer about logging expenses",
          done: true,
        },
      ],
      createdAt: Date.now() - day * 6,
      status: "Exploring",
      tags: ["Rust", "CLI"],
      favorite: true,
      volume: 0,
      when: "Monday",
      lastWorkedAt: Date.now() - sampleAge.e2 * day,
      summary:
        "A keyboard-first expense tracker that lives in your terminal. Log a purchase in a single line and keep the data in a plain text file.",
      why: "Record expenses without breaking your flow or handing data to a bank integration.",
      risk: "Receipts pile up when manual logging becomes a chore.",
      against: "A spreadsheet and a weekly reminder may be enough.",
      competition: "Ledger CLI, spreadsheets and paper receipts.",
      findings: [
        {
          id: "interview",
          title: "People want control over entry",
          body: "In a developer interview, entering a purchase by hand helped the participant notice unnecessary subscriptions. They preferred a short command to an automated bank feed.",
          source: "Interview · Developer 04",
          side: "Supports",
          pin: false,
          by: research,
          when: "Mon 09:15",
        },
        {
          id: "backlog",
          title: "A weekly backlog leads to gaps",
          body: "“I only enter receipts on Fridays. By then I’ve lost a few and forgotten which project they belonged to.” A quick command may still be too far from the point of purchase.",
          source: "Receipt backlog",
          side: "Contradicts",
          pin: false,
          by: research,
          when: "Mon 09:00",
        },
      ],
      log: [
        change(
          "e2",
          "Interview on manual entry",
          research,
          "Mon 09:15",
          "interview",
        ),
        change(
          "e1",
          "Receipt backlog challenges manual entry",
          research,
          "Mon 09:00",
          "backlog",
        ),
      ],
    },
    {
      ...blank("Log scrubber"),
      id: "logs",
      icon: "terminal",
      implementation: {
        scope:
          "Redact sensitive fields in nested JSON logs before sharing them in a public issue.",
        approach:
          "Stream one record at a time through a Rust CLI. Read field names from a local configuration file.",
        dependencies: "Collect representative log formats from support.",
        acceptance:
          "Nested tokens and passwords are removed. The output remains valid JSON and preserves unrelated fields.",
        milestone: "Test a release candidate on sample logs",
      },
      createdAt: Date.now() - day * 4,
      mocks: 2,
      status: "Shortlisted",
      favorite: true,
      tags: ["Rust", "CLI", "open source"],
      when: "Tuesday",
      lastWorkedAt: Date.now() - sampleAge.e3 * day,
      summary:
        "Redact private fields from structured logs before sharing them in a public issue or support ticket.",
      why: "Preserve the structure of JSON logs while removing secrets.",
      risk: "An overlooked nested field can expose credentials.",
      against: "Teams with a logging pipeline may already filter their data.",
      competition:
        "A community script strips tokens from plain text. It cannot traverse nested JSON.",
      log: [
        change("e3", "New alternative for plain text logs", scout, "Tue 11:30"),
      ],
    },
    {
      ...blank("Build timer"),
      id: "timer",
      icon: "timer",
      createdAt: Date.now() - day * 3,
      status: "Shelved",
      tags: ["Rust", "web"],
      when: "Tuesday",
      lastWorkedAt: Date.now() - sampleAge.e4 * day,
      review: calendarDate(),
      summary:
        "Find slow steps in a build and see how much time each change saves.",
      note: "Wait for the new compiler and repeat the benchmark.",
      why: "Help teams target the slowest parts of their build.",
      risk: "The new compiler may already have removed the bottleneck.",
      against:
        "Maintaining integrations for multiple build systems could cost more time than this saves.",
      findings: [
        {
          id: "bench",
          title: "Compiler update cuts build time",
          body: "The same clean build completed in 42 seconds instead of 78. Incremental builds still need a separate comparison.",
          source: "Local compiler benchmark",
          side: "Contradicts",
          pin: false,
          by: scout,
          when: "Tue 16:00",
        },
      ],
      log: [
        change(
          "e4",
          "Faster compiler benchmark added",
          scout,
          "Tue 16:00",
          "bench",
        ),
      ],
    },
    {
      ...blank("Highlight slow tests"),
      id: "tests",
      icon: "flask",
      createdAt: Date.now() - day * 46,
      when: "46 days ago",
      lastWorkedAt: Date.now() - 46 * day,
    },
    {
      ...blank("Build timer"),
      id: "plugin",
      icon: "puzzle",
      createdAt: Date.now() - day * 7,
      tags: ["CLI"],
      status: "Rejected",
      when: "Last week",
      lastWorkedAt: Date.now() - 7 * day,
      note: "An existing plugin already reports the time for each task.",
      summary:
        "A command that ranks tasks by elapsed time after every local build.",
    },
    ...reviewSamples(),
  ];
}
export const countNew = (idea: Idea) => idea.log.filter((c) => c.unseen).length;
export function searchText(i: Idea, q: string) {
  if (!q) return "";
  return (
    [
      i.title,
      i.status,
      i.summary,
      i.tags.join(" "),
      i.source,
      i.competition,
      i.note,
      i.why,
      i.against,
      i.risk,
      ...(i.researchTasks ?? []).map((t) => t.title),
      ...Object.values(i.implementation ?? {}),
      ...i.findings.flatMap((f) => [f.source, f.title, f.body]),
      ...i.log.map((l) => l.text),
    ].find((s) => s.toLowerCase().includes(q.toLowerCase())) || ""
  );
}
