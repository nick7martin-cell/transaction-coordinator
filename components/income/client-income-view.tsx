"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { YearPicker } from "@/components/ui/year-picker";
import { currentYear } from "@/lib/central-time";
import { workspaceFetch } from "@/lib/workspace-fetch";
import { cn } from "@/lib/utils";
import { formatDate, matchesPropertyAddressSearch } from "@/lib/format";
import { CLIENT_SIDE_LABELS, billingStatusLabel, formatFee } from "@/lib/client-fees";
import type { ClientIncomeRow, ClientIncomeSummary } from "@/lib/client-income";

function deals(count: number): string {
  return `${count} ${count === 1 ? "deal" : "deals"}`;
}

export function ClientIncomeView({ addressSearch = "" }: { addressSearch?: string }) {
  const [rows, setRows] = useState<ClientIncomeRow[]>([]);
  const [summary, setSummary] = useState<ClientIncomeSummary | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [year, setYear] = useState(currentYear);
  const [availableYears, setAvailableYears] = useState<number[]>([]);

  useEffect(() => {
    let stale = false;
    setSummary(null);
    setError(null);
    void (async () => {
      try {
        const res = await workspaceFetch(`/api/income?year=${year}`, { cache: "no-store" });
        const data = await res.json();
        if (stale) return;
        if (!res.ok) {
          setError(data.error || "Could not load income");
          return;
        }
        setRows(data.rows ?? []);
        setSummary(data.summary ?? null);
        setAvailableYears(data.availableYears ?? []);
      } catch {
        if (!stale) setError("Could not load income");
      }
    })();
    return () => {
      stale = true;
    };
  }, [year]);

  const visible = rows.filter((row) => matchesPropertyAddressSearch(row.address, addressSearch));

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold text-ink">Client income</h1>
          <p className="text-sm text-ink-soft mt-1">
            Flat-fee billing for this workspace only. Deals count in the year they close.
          </p>
        </div>
        <YearPicker year={year} availableYears={availableYears} onChange={setYear} />
      </div>
      {error && <p className="text-sm text-danger-ink">{error}</p>}
      {!summary && !error && <p className="text-sm text-ink-soft">Loading income…</p>}
      {summary && (
        <>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <Stat
              label="Billed"
              value={formatFee(summary.billedTotal)}
              note={
                summary.listingDocsTotal > 0
                  ? `${deals(summary.billedCount)}, includes ${formatFee(summary.listingDocsTotal)} listing docs`
                  : deals(summary.billedCount)
              }
            />
            <Stat label="Collected" value={formatFee(summary.collectedTotal)} note="Payments received" />
            <Stat
              label="Outstanding"
              value={formatFee(summary.outstandingTotal)}
              note={`${deals(summary.outstandingCount)} awaiting payment`}
            />
            <Stat
              label="Not billed yet"
              value={formatFee(summary.unbilledTotal)}
              note={
                summary.feeNeededCount > 0
                  ? `${deals(summary.unbilledCount)}, plus ${summary.feeNeededCount} needing a fee`
                  : deals(summary.unbilledCount)
              }
            />
          </div>
          <div className="overflow-x-auto rounded-2xl border border-line bg-surface shadow-card">
            <table className="w-full text-sm">
              <thead className="bg-line/20 text-left text-xs text-ink-soft">
                <tr>
                  <th className="px-4 py-3 font-medium">Property</th>
                  <th className="px-4 py-3 font-medium">Side</th>
                  <th className="px-4 py-3 text-right font-medium">Fee</th>
                  <th className="px-4 py-3 text-right font-medium">Listing docs</th>
                  <th className="px-4 py-3 text-right font-medium">Total</th>
                  <th className="px-4 py-3 font-medium">Status</th>
                </tr>
              </thead>
              <tbody>
                {visible.map((row) => {
                  const total = row.paidAmount ?? row.billedAmount;
                  return (
                    <tr key={row.id} className="border-t border-line">
                      <td className="px-4 py-3">
                        <Link href={`/transactions/${row.id}`} className="font-medium text-ink hover:underline">
                          {row.address || "Address pending"}
                        </Link>
                        <p className="text-xs text-ink-soft">
                          {row.cancelled
                            ? "Cancelled"
                            : row.closeDate
                              ? `Closing ${formatDate(row.closeDate)}`
                              : "No closing date"}
                        </p>
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 text-ink-soft">
                        {row.side ? CLIENT_SIDE_LABELS[row.side] : "Not set"}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 text-right tabular-nums">
                        {row.tcFee == null ? (
                          <span className="text-warn-ink">Fee needed</span>
                        ) : (
                          formatFee(row.tcFee)
                        )}
                      </td>
                      <td className="px-4 py-3 text-right tabular-nums text-ink-soft">
                        {row.listingDocsFee != null ? `+${formatFee(row.listingDocsFee)}` : "—"}
                      </td>
                      <td className="px-4 py-3 text-right font-semibold tabular-nums text-ink">
                        {total == null ? "—" : formatFee(total)}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3">
                        <span
                          className={cn(
                            "rounded-full px-2.5 py-1 text-xs font-semibold",
                            row.paidAt
                              ? "bg-good text-good-ink"
                              : row.billedAt
                                ? "bg-warn text-warn-ink"
                                : "bg-line/60 text-ink-soft"
                          )}
                        >
                          {billingStatusLabel({ billed_at: row.billedAt, paid_at: row.paidAt })}
                        </span>
                      </td>
                    </tr>
                  );
                })}
                {visible.length === 0 && (
                  <tr className="border-t border-line">
                    <td colSpan={6} className="px-4 py-8 text-center text-ink-soft">
                      {rows.length === 0 ? `No deals closing in ${year}.` : "No deals match your search."}
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  );
}

function Stat({ label, value, note }: { label: string; value: string; note: string }) {
  return (
    <div data-stat={label} className="rounded-2xl border border-line bg-surface px-4 py-3 shadow-card">
      <p className="text-xs font-medium text-ink-soft">{label}</p>
      <p className="mt-1 text-2xl font-semibold tabular-nums text-ink">{value}</p>
      <p className="mt-0.5 text-xs text-ink-soft">{note}</p>
    </div>
  );
}
