"use client";

import { Users } from "lucide-react";
import { YearPicker } from "@/components/ui/year-picker";
import { currentYear } from "@/lib/central-time";
import type { TeamYearStats } from "@/lib/team-stats";

function formatCompactCurrency(value: number): string {
  if (!Number.isFinite(value) || value <= 0) return "$0";
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    notation: value >= 1_000_000 ? "compact" : "standard",
    maximumFractionDigits: value >= 1_000_000 ? 1 : 0,
  }).format(value);
}

function StatCard({
  label,
  value,
  hint,
}: {
  label: string;
  value: string;
  hint?: string;
}) {
  return (
    <div className="rounded-[20px] border border-line bg-surface p-5 shadow-card">
      <p className="text-[11px] font-semibold uppercase tracking-wider text-ink-mute">
        {label}
      </p>
      <p className="mt-2 text-[28px] font-semibold leading-none tracking-tight text-ink tabular-nums">
        {value}
      </p>
      {hint ? <p className="mt-2 text-xs text-ink-soft">{hint}</p> : null}
    </div>
  );
}

export function TeamYearStatsPanel({
  stats,
  year,
  availableYears,
  onYearChange,
}: {
  stats: TeamYearStats;
  year: number;
  availableYears: number[];
  onYearChange: (year: number) => void;
}) {
  const now = currentYear();
  const closedOnly = stats.closedOnly;
  const maxCount = Math.max(1, ...stats.agents.map((a) => a.count));
  const averagePrice =
    stats.volumeDealCount > 0 ? stats.volume / stats.volumeDealCount : 0;

  return (
    <section className="mb-8 space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-wider text-ink-mute">
            Team Steady · {stats.year}
          </p>
          <h2 className="mt-1 text-lg font-semibold tracking-tight text-ink">
            {stats.year === now ? "Year-to-date production" : `${stats.year} production`}
          </h2>
        </div>
        <div className="flex items-center gap-3">
          <p className="hidden text-xs text-ink-mute sm:block">
            Dual-side closings count as 2
          </p>
          <YearPicker year={year} availableYears={availableYears} onChange={onYearChange} />
        </div>
      </div>

      <div
        aria-busy={stats.year !== year}
        className={stats.year !== year ? "space-y-4 opacity-50 transition-opacity" : "space-y-4 transition-opacity"}
      >
      <div
        className={
          closedOnly
            ? "grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4"
            : "grid grid-cols-1 gap-4 sm:grid-cols-3"
        }
      >
        <StatCard
          label={closedOnly ? "Closed transactions" : "Transactions"}
          value={String(stats.transactionCount)}
          hint={
            closedOnly
              ? `Deals closed in ${stats.year}`
              : stats.pendingCount > 0
              ? `${stats.closedCount} closed · ${stats.pendingCount} pending`
              : `Closed and pending deals in ${stats.year}`
          }
        />
        <StatCard
          label={closedOnly ? "Closed sales volume" : "Sales volume"}
          value={formatCompactCurrency(stats.volume)}
          hint={
            stats.volumeDealCount > 0
              ? `Sale prices across ${stats.volumeDealCount} ${closedOnly ? "closed" : stats.year} ${stats.volumeDealCount === 1 ? "property" : "properties"}`
              : closedOnly && stats.closedCount === 0
                ? "No closed deals yet"
                : "No sale prices recorded yet"
          }
        />
        <StatCard
          label="Average price"
          value={formatCompactCurrency(averagePrice)}
          hint={
            closedOnly
              ? "Across closed properties with a sale price"
              : `Across ${stats.year} properties with a sale price`
          }
        />
        {closedOnly && (
          <StatCard
            label="Pending"
            value={String(stats.pendingCount)}
            hint={
              stats.pendingCount > 0
                ? `${formatCompactCurrency(stats.pendingVolume)} in sales, not included in totals`
                : "No pending deals"
            }
          />
        )}
      </div>

      <div className="rounded-[20px] border border-line bg-surface p-5 shadow-card">
        <div className="mb-4 flex items-center gap-2">
          <Users className="h-4 w-4 text-brand" />
          <h3 className="text-sm font-semibold text-ink">
            Transactions by agent · {stats.year}
          </h3>
        </div>

        {stats.agents.length === 0 ? (
          <p className="text-sm text-ink-mute">{stats.year < now ? `No deals in ${stats.year}.` : "No deals yet this year."}</p>
        ) : (
          <ul className="grid grid-cols-1 gap-2 md:grid-cols-2">
            {stats.agents.map((agent) => {
              const width =
                agent.count === 0 ? "0%" : `${Math.max(8, (agent.count / maxCount) * 100)}%`;
              return (
                <li key={agent.agentId} className="rounded-xl px-3 py-2.5">
                  <div className="mb-1.5 flex items-center justify-between gap-3">
                    <span className="truncate text-sm font-medium text-ink">
                      {agent.displayName}
                    </span>
                    <span className="shrink-0 text-sm font-semibold tabular-nums text-ink">
                      {agent.pendingCount > 0 && (
                        <span className="mr-2 text-xs font-normal text-ink-mute">
                          {agent.pendingCount} pending
                        </span>
                      )}
                      {agent.count}
                    </span>
                  </div>
                  <div className="h-1.5 overflow-hidden rounded-full bg-line/80">
                    <div
                      className="h-full rounded-full bg-brand/70"
                      style={{ width }}
                    />
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>
      </div>
    </section>
  );
}
