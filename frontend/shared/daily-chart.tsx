import { useState } from "react";
import { ChartColumn } from "lucide-react";
import "../prototype/charts.css";

function totals(created: number, edited: number, deleted: number) {
  return (
    created +
    " created, " +
    edited +
    (edited === 1 ? " edit" : " edits") +
    ", " +
    deleted +
    " deleted"
  );
}
const label = new Intl.DateTimeFormat("en-US", {
  weekday: "short",
  month: "short",
  day: "numeric",
});
type Day = { date: Date; created: number; edited: number; deleted: number };
export function DailyChart({
  days,
  period,
  setPeriod,
}: {
  days: Day[];
  period: number;
  setPeriod: (n: number) => void;
}) {
  const [selected, select] = useState<number>();
  const [hovered, hover] = useState<number>();
  const latest = days.reduce(
    (last, d, idx) => (d.created + d.edited + d.deleted ? idx : last),
    -1,
  );
  const current = selected ?? (latest < 0 ? days.length - 1 : latest);
  const shown = hovered ?? current;
  const active = days[shown];
  const max = Math.max(1, ...days.map((d) => d.created + d.edited + d.deleted));
  const created = days.reduce((a, d) => a + d.created, 0);
  const deleted = days.reduce((a, d) => a + d.deleted, 0);
  const edited = days.reduce((a, d) => a + d.edited, 0);
  return (
    <section className="daily">
      <div className="between">
        <h2>
          <ChartColumn />
          Daily activity
        </h2>
        <select
          aria-label="Activity period"
          value={period}
          onChange={(e) => {
            select(undefined);
            hover(undefined);
            setPeriod(Number(e.target.value));
          }}
        >
          <option value="7">Last 7 days</option>
          <option value="14">Last 14 days</option>
        </select>
      </div>
      <div className="legend">
        <span>{created} created</span>
        <span>
          {edited} {edited === 1 ? "edit" : "edits"}
        </span>
        <span>{deleted} deleted</span>
      </div>
      {created + edited + deleted === 0 ? (
        <p>No activity recorded in this period.</p>
      ) : (
        <>
          <div
            className="daily-plot"
            role="group"
            aria-label="Activity by day"
            onPointerLeave={() => hover(undefined)}
          >
            {days.map(({ date, created, edited, deleted }, idx) => {
              const total = created + edited + deleted;
              const tick =
                period === 7
                  ? date.toLocaleDateString("en-US", { weekday: "short" })
                  : date.getDate();
              return (
                <button
                  key={date.toDateString()}
                  aria-description={
                    label.format(date) + ", " + totals(created, edited, deleted)
                  }
                  tabIndex={idx === current ? 0 : -1}
                  aria-pressed={idx === current}
                  data-highlight={shown === idx}
                  onPointerEnter={(e) => {
                    if (e.pointerType === "mouse") hover(idx);
                  }}
                  onFocus={() => {
                    hover(undefined);
                    select(idx);
                  }}
                  onClick={() => select(idx)}
                  onKeyDown={(e) => {
                    if (e.key !== "ArrowRight" && e.key !== "ArrowLeft") return;
                    e.preventDefault();
                    const step = e.key === "ArrowRight" ? 1 : -1;
                    e.currentTarget
                      .parentElement!.querySelectorAll("button")
                      [(idx + step + period) % period].focus();
                  }}
                >
                  <span className="column">
                    {!!total && <b>{total}</b>}
                    <span
                      className="bar"
                      style={{ height: (total / max) * 75 + "%" }}
                    >
                      {!!deleted && (
                        <span className="deleted" style={{ flex: deleted }} />
                      )}
                      {!!edited && <span style={{ flex: edited }} />}
                      {!!created && (
                        <span className="created" style={{ flex: created }} />
                      )}
                    </span>
                  </span>
                  <span>{tick}</span>
                </button>
              );
            })}
          </div>
          <div className="daily-detail">
            <strong>{label.format(active.date)}</strong>
            {totals(active.created, active.edited, active.deleted)}
          </div>
        </>
      )}
    </section>
  );
}
