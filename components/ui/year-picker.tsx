"use client";

import { ChevronLeft, ChevronRight } from "lucide-react";

const arrowCls =
  "rounded-lg p-2 text-ink-mute hover:text-ink hover:bg-line/60 transition-colors disabled:opacity-30 disabled:hover:bg-transparent disabled:hover:text-ink-mute";

export function YearPicker({
  year,
  availableYears,
  onChange,
}: {
  year: number;
  availableYears: number[];
  onChange: (year: number) => void;
}) {
  const first = Math.min(year, ...availableYears);
  const last = Math.max(year, ...availableYears);

  return (
    <div
      role="group"
      aria-label="Year"
      className="flex shrink-0 items-center gap-2 rounded-xl border border-line bg-surface px-2 py-1.5 shadow-card"
    >
      <button
        type="button"
        onClick={() => onChange(year - 1)}
        disabled={year <= first}
        className={arrowCls}
        aria-label="Previous year"
      >
        <ChevronLeft className="h-4 w-4" />
      </button>
      <span
        aria-live="polite"
        className="min-w-[4rem] text-center text-sm font-semibold text-ink tabular-nums"
      >
        {year}
      </span>
      <button
        type="button"
        onClick={() => onChange(year + 1)}
        disabled={year >= last}
        className={arrowCls}
        aria-label="Next year"
      >
        <ChevronRight className="h-4 w-4" />
      </button>
    </div>
  );
}
