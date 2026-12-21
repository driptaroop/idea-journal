import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useNavigate, Link } from "@tanstack/react-router";
import { ChartPie, ChevronRight } from "lucide-react";
import { DailyChart } from "../shared/daily-chart";
import { api, result, statuses } from "./api";

export function Charts({ distribution = false }: { distribution?: boolean }) {
  const [days, period] = useState<7 | 14>(7);
  const [highlight, set] = useState<string>();
  const navigate = useNavigate();
  const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  const { data, error } = useQuery({
    queryKey: ["summary", days, timeZone],
    queryFn: () =>
      result(
        api.GET("/activity/summary", { params: { query: { days, timeZone } } }),
      ),
    refetchInterval: 30000,
  });
  if (error) return <p role="alert">{error.message}</p>;
  if (!data) return <p>Loading activity…</p>;
  const groups = statuses
    .map((status) => ({
      status,
      count: data.byStatus.find((g) => g.status === status)?.count ?? 0,
    }))
    .filter((g) => g.count > 0);
  const total = groups.reduce((n, g) => n + g.count, 0);
  if (!total && !data.days.some((d) => d.created || d.edited || d.deleted))
    return null;
  return (
    <>
      {!distribution && (
        <div className="daily-activity">
          <DailyChart
            key={days}
            period={days}
            setPeriod={(n) => period(n === 14 ? 14 : 7)}
            days={data.days.map((d) => ({
              ...d,
              date: new Date(d.date + "T12:00:00"),
            }))}
          />
          <Link className="link activity-link" to="/activity">
            View activity <ChevronRight />
          </Link>
        </div>
      )}
      {distribution && !!total && (
        <aside className="distribution">
          <h2>
            <ChartPie />
            Ideas by status
          </h2>
          <div className="distribution-bar" aria-hidden>
            {groups.map(({ status, count }) => (
              <span
                key={status}
                className={status[0].toUpperCase() + status.slice(1)}
                data-dim={!!highlight && highlight !== status}
                style={{ flex: count }}
              />
            ))}
          </div>
          {groups.map(({ status, count }) => (
            <button
              key={status}
              onClick={() =>
                void navigate({ to: "/browse", search: { status: [status] } })
              }
              onPointerEnter={() => set(status)}
              onPointerLeave={() => set(undefined)}
              onFocus={() => set(status)}
              onBlur={() => set(undefined)}
            >
              <span className={"live-stage " + status}>{status}</span>
              <small>{Math.round((count / total) * 100)}%</small>
              <b>{count}</b>
              <ChevronRight />
            </button>
          ))}
        </aside>
      )}
    </>
  );
}
