import { editTime, type Idea } from "./data";
type Counts = { created: number; edited: number; deleted: number };
export type Archive = Partial<Record<string, Counts>>;

// Bucket local calendar dates rather than fixed 24-hour windows across DST.
export function dailyActivity(
  ideas: Idea[],
  now: number,
  period: number,
  archive: Archive,
) {
  const days = Array.from({ length: period }, (_, idx) => {
    const date = new Date(now);
    date.setDate(date.getDate() + 1 + idx - period);
    return {
      date,
      created: 0,
      edited: 0,
      deleted: 0,
      ...archive[date.toDateString()],
    };
  });
  const index = new Map(days.map((d) => [d.date.toDateString(), d]));
  for (const idea of ideas) {
    // Older captures predate createdAt. Never use lastWorkedAt as creation time.
    const created =
      idea.createdAt ??
      idea.log.find((event) => event.text === "Captured idea")?.workedAt;
    if (created) {
      const bucket = index.get(new Date(created).toDateString());
      if (bucket) bucket.created++;
    }
    for (const entry of idea.log) {
      if (entry.deletedAt) {
        const bucket = index.get(new Date(entry.deletedAt).toDateString());
        if (bucket) bucket.deleted++;
        continue;
      }
      if (entry.text === "Captured idea") continue;
      const time = editTime(entry);
      if (!time) continue;
      const bucket = index.get(new Date(time).toDateString());
      if (bucket) bucket.edited++;
    }
  }
  return days;
}

// Purging removes identifying details. Only counters inside the longest
// chart window are carried forward, together with the remaining records.
export function archiveActivity(idea: Idea, archive: Archive) {
  const totals: Archive = {};
  for (const { date, ...counts } of dailyActivity(
    [idea],
    Date.now(),
    14,
    archive,
  )) {
    if (counts.created + counts.edited + counts.deleted)
      totals[date.toDateString()] = counts;
  }
  return totals;
}
