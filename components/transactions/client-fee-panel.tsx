"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { CheckCircle2, Circle, Clock, Loader2, Undo2 } from "lucide-react";
import { workspaceFetch } from "@/lib/workspace-fetch";
import { cn } from "@/lib/utils";
import type { ClientDealFees, ClientDealSide } from "@/lib/workspace-types";
import {
  CLIENT_SIDE_LABELS,
  LISTING_DOCS_FEES,
  billedAmount,
  billingStatusLabel,
  formatFee,
  formatFeeDisplay,
  listingDocsAllowed,
  listingDocsAmount,
  mapClientDealFees,
  parseNullableFee,
} from "@/lib/client-fees";

const SIDES: ClientDealSide[] = ["buyer", "seller", "dual"];

export function ClientFeePanel({
  transactionId,
  cancelled = false,
  refreshKey = 0,
}: {
  transactionId: string;
  cancelled?: boolean;
  refreshKey?: number;
}) {
  const [fees, setFees] = useState<ClientDealFees | null>(null);
  const [feeInput, setFeeInput] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const queue = useRef<Promise<unknown>>(Promise.resolve());
  // Blocks a double click from running two billing steps in a row.
  const lastAction = useRef(0);

  const apply = useCallback((next: ClientDealFees) => {
    setFees(next);
    setFeeInput(formatFeeDisplay(next.tc_fee));
  }, []);

  const load = useCallback(async () => {
    try {
      const res = await workspaceFetch(`/api/transactions/${transactionId}/meta`, {
        cache: "no-store",
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);
      apply(mapClientDealFees(data.meta));
    } catch {
      setError("Could not load the fee for this deal");
    }
  }, [transactionId, apply]);

  useEffect(() => {
    void load();
  }, [load, refreshKey]);

  /** Saves run one at a time, so a fee typed just before clicking is kept. */
  function save(body: Record<string, unknown>) {
    queue.current = queue.current.then(async () => {
      setSaving(true);
      setError(null);
      try {
        const res = await workspaceFetch(`/api/transactions/${transactionId}/fees`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        });
        const data = await res.json();
        if (!res.ok) {
          setError(data.error || "Could not save fee");
          if (res.status === 409) await load();
          return;
        }
        apply(mapClientDealFees(data.fees));
      } catch {
        setError("Could not save fee");
      } finally {
        setSaving(false);
      }
    });
  }

  function act(body: Record<string, unknown>) {
    if (Date.now() - lastAction.current < 800) return;
    lastAction.current = Date.now();
    save(body);
  }

  if (!fees) {
    return error ? (
      <section className="rounded-[20px] bg-surface border border-line shadow-card p-6 text-sm text-danger-ink">
        {error}
      </section>
    ) : null;
  }

  const locked = Boolean(fees.billed_at || fees.paid_at);
  const typedFee = parseNullableFee(feeInput);
  const feeChanged = !locked && typedFee !== undefined && typedFee !== fees.tc_fee;
  const shown: ClientDealFees = feeChanged ? { ...fees, tc_fee: typedFee ?? null } : fees;
  const docsAllowed = listingDocsAllowed(fees.tc_side);
  const addOn = listingDocsAmount(fees);
  const total = fees.paid_at && fees.paid_amount != null ? fees.paid_amount : billedAmount(shown);
  const pendingFee = feeChanged ? { tc_fee: typedFee } : {};

  function commitFee() {
    if (typedFee === undefined) {
      setError("Enter a valid fee, or leave it blank");
      return;
    }
    setError(null);
    if (feeChanged) save({ tc_fee: typedFee });
  }

  const blocker = cancelled
    ? "Cancelled deals can't be billed."
    : !fees.tc_side
      ? "Choose a side to continue."
      : typedFee === undefined
        ? "Enter a valid fee to continue."
        : total == null
          ? "Enter a fee to continue."
          : null;

  const StatusIcon = fees.paid_at ? CheckCircle2 : fees.billed_at ? Clock : Circle;

  return (
    <section
      aria-label="TC fee"
      className="rounded-[20px] bg-surface border border-line shadow-card overflow-hidden"
    >
      <div className="flex items-center justify-between px-6 py-4 border-b border-line">
        <h2 className="text-[15px] font-semibold text-ink">TC fee</h2>
        {saving && <Loader2 className="h-4 w-4 animate-spin text-ink-mute" aria-label="Saving" />}
      </div>

      <dl className="divide-y divide-line/70 px-6">
        <Row label="Side">
          {locked ? (
            <span className="font-medium text-ink">
              {fees.tc_side ? CLIENT_SIDE_LABELS[fees.tc_side] : "Not set"}
            </span>
          ) : (
            <Choices
              label="Side"
              value={fees.tc_side}
              options={SIDES.map((side) => ({ value: side, label: CLIENT_SIDE_LABELS[side] }))}
              onChange={(side) => {
                if (side !== fees.tc_side) save({ tc_side: side });
              }}
            />
          )}
        </Row>

        <Row label={fees.tc_side === "dual" ? "Dual-side fee" : "Contract-to-close fee"}>
          {shown.tc_fee == null && (
            <span className="rounded-full bg-warn px-2.5 py-0.5 text-xs font-semibold text-warn-ink">
              Fee needed
            </span>
          )}
          {locked ? (
            <span className="font-medium tabular-nums text-ink">
              {fees.tc_fee != null ? formatFee(fees.tc_fee) : ""}
            </span>
          ) : (
            <span className="relative">
              <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-ink-soft">$</span>
              <input
                aria-label="Fee amount"
                inputMode="decimal"
                placeholder="Enter fee"
                value={feeInput}
                onChange={(e) => setFeeInput(e.target.value)}
                onBlur={commitFee}
                onKeyDown={(e) => {
                  if (e.key === "Enter") e.currentTarget.blur();
                }}
                className="h-9 w-32 rounded-lg border border-line bg-surface pl-6 pr-3 text-right font-medium tabular-nums text-ink outline-none focus:border-brand"
              />
            </span>
          )}
        </Row>

        {docsAllowed && (
          <Row label="Listing docs add-on" hint={locked ? undefined : "Choose the listing prep package"}>
            {locked ? (
              <span className={cn("font-medium tabular-nums", addOn != null ? "text-ink" : "text-ink-soft")}>
                {addOn != null ? `+${formatFee(addOn)}` : "None"}
              </span>
            ) : (
              <Choices<number>
                label="Listing docs add-on"
                value={addOn ?? 0}
                options={[
                  { value: 0, label: "None" },
                  ...LISTING_DOCS_FEES.map((fee) => ({ value: fee, label: `+${formatFee(fee)}` })),
                ]}
                onChange={(fee) => {
                  if (fee === (addOn ?? 0)) return;
                  save({
                    ...pendingFee,
                    listing_docs_enabled: fee > 0,
                    listing_docs_fee: fee > 0 ? fee : null,
                  });
                }}
              />
            )}
          </Row>
        )}

        <Row label={<span className="font-semibold text-ink">Total</span>}>
          <span
            data-testid="fee-total"
            className={cn(
              "tabular-nums font-semibold",
              total == null ? "text-warn-ink" : "text-xl text-ink"
            )}
          >
            {total == null ? "Fee needed" : formatFee(total)}
          </span>
        </Row>
      </dl>

      {error && (
        <p role="alert" className="px-6 pb-3 text-sm text-danger-ink">{error}</p>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line bg-line/20 px-6 py-4">
        <div className="flex flex-wrap items-center gap-3">
          <span
            data-testid="fee-status"
            className={cn(
              "inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-sm font-semibold",
              fees.paid_at
                ? "bg-good text-good-ink"
                : fees.billed_at
                  ? "bg-warn text-warn-ink"
                  : "border border-line bg-surface text-ink-soft"
            )}
          >
            <StatusIcon className="h-4 w-4" aria-hidden />
            {billingStatusLabel(fees)}
          </span>
          {locked && (
            <button
              type="button"
              disabled={saving}
              onClick={() => act({ action: fees.paid_at ? "undo_paid" : "undo_billed" })}
              className="inline-flex items-center gap-1.5 text-sm text-ink-soft underline-offset-2 hover:text-ink hover:underline disabled:opacity-50"
            >
              <Undo2 className="h-3.5 w-3.5" aria-hidden />
              {fees.paid_at ? "Undo payment" : "Undo billing"}
            </button>
          )}
        </div>

        {!fees.paid_at && (
          <div className="flex flex-wrap items-center gap-3">
            {!locked && blocker && <span className="text-sm text-ink-soft">{blocker}</span>}
            <button
              type="button"
              disabled={locked ? saving : Boolean(blocker)}
              onClick={() =>
                act(locked ? { action: "mark_paid" } : { ...pendingFee, action: "mark_billed" })
              }
              className="h-10 rounded-xl bg-brand px-5 text-sm font-semibold text-white shadow-card transition-colors hover:bg-brand-hover disabled:opacity-40"
            >
              {locked ? "Mark paid" : "Mark billed"}
            </button>
          </div>
        )}
      </div>
    </section>
  );
}

function Row({
  label,
  hint,
  children,
}: {
  label: React.ReactNode;
  hint?: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex min-h-14 flex-wrap items-center justify-between gap-x-4 gap-y-2 py-3 text-sm">
      <dt className="text-ink-soft">
        {label}
        {hint && <span className="block text-xs text-ink-mute">{hint}</span>}
      </dt>
      <dd className="flex flex-wrap items-center gap-2">{children}</dd>
    </div>
  );
}

function Choices<T extends string | number>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: T | null;
  options: { value: T; label: string }[];
  onChange: (value: T) => void;
}) {
  return (
    <div role="group" aria-label={label} className="inline-flex rounded-xl border border-line bg-canvas p-0.5">
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          aria-pressed={option.value === value}
          onClick={() => onChange(option.value)}
          className={cn(
            "whitespace-nowrap rounded-[10px] px-2.5 py-1.5 text-sm sm:px-3 font-medium transition-colors",
            option.value === value ? "bg-brand text-white" : "text-ink-soft hover:text-ink"
          )}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}
