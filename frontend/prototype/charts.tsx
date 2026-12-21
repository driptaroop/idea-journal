import { useState } from "react";
import { ChartPie, ChevronRight } from "lucide-react";
import { stages } from "./data";
import { dailyActivity } from "./activity";
import { Status } from "./art";
import type { Workspace } from "./workspace";
import "./charts.css";

import { DailyChart } from "../shared/daily-chart";
export function ActivityChart({ w, now }: { w: Workspace; now: number }) {
  const [period, setPeriod] = useState(7);
  const days = dailyActivity([...w.ideas, ...w.trash], now, period, w.archive);
  return <DailyChart days={days} period={period} setPeriod={setPeriod} />;
}

export function StatusChart({ w }: { w: Workspace }) {
  const groups = stages
    .map((status) => ({
      status,
      items: w.ideas.filter((i) => i.status === status),
    }))
    .filter((group) => group.items.length);
  const [highlight, setHighlight] = useState<string>();
  return (
    <section className="distribution">
      <h2>
        <ChartPie />
        Ideas by status
      </h2>
      <div className="distribution-bar" aria-hidden="true">
        {groups.map(({ status, items }) => (
          <span
            className={status}
            key={status}
            data-dim={!!highlight && highlight !== status}
            style={{ flex: items.length }}
          />
        ))}
      </div>
      <div onPointerLeave={() => setHighlight(undefined)}>
        {groups.map(({ status, items }) => (
          <button
            key={status}
            onClick={() => w.browse(false, { status })}
            onPointerEnter={(e) => {
              if (e.pointerType === "mouse") setHighlight(status);
            }}
            onFocus={() => setHighlight(status)}
            onBlur={() => setHighlight(undefined)}
          >
            <Status i={items[0]} />
            <small>{Math.round((items.length / w.ideas.length) * 100)}%</small>
            <b>{items.length}</b>
            <ChevronRight />
          </button>
        ))}
      </div>
    </section>
  );
}
