import type {
  ClientDealFees,
  ClientDealSide,
  Workspace,
} from "@/lib/workspace-types";

export const DEFAULT_CONTRACT_TO_CLOSE_FEE = 425;
export const DEFAULT_DUAL_SIDE_FEE = 700;
export const LISTING_DOCS_FEES = [100, 150] as const;

export const CLIENT_SIDE_LABELS: Record<ClientDealSide, string> = {
  buyer: "Buy side",
  seller: "Sell side",
  dual: "Dual side",
};

export function isClientDealSide(value: unknown): value is ClientDealSide {
  return value === "buyer" || value === "seller" || value === "dual";
}

/** Blank means "not set" (null). Returns undefined for invalid input. */
export function parseNullableFee(value: unknown): number | null | undefined {
  if (value === undefined) return undefined;
  if (value === null) return null;
  let n: number;
  if (typeof value === "number") {
    n = value;
  } else if (typeof value === "string") {
    const trimmed = value.trim();
    if (!trimmed) return null;
    const cleaned = trimmed.replace(/[$,\s]/g, "");
    if (!/^(\d+\.?\d*|\.\d+)$/.test(cleaned)) return undefined;
    n = Number(cleaned);
  } else {
    return undefined;
  }
  if (!Number.isFinite(n) || n < 0) return undefined;
  return Math.round(n * 100) / 100;
}

export function feeForSide(
  workspace: Workspace,
  side: ClientDealSide | null
): number | null {
  if (side === "buyer" || side === "seller") return workspace.contract_to_close_fee;
  if (side === "dual") return workspace.dual_side_fee;
  return null;
}

export function listingDocsAllowed(side: ClientDealSide | null): boolean {
  return side === "seller" || side === "dual";
}

export function listingDocsAmount(fees: ClientDealFees): number | null {
  return fees.listing_docs_enabled && listingDocsAllowed(fees.tc_side)
    ? fees.listing_docs_fee
    : null;
}

export function billedAmount(fees: ClientDealFees): number | null {
  if (fees.tc_fee == null) return null;
  return Math.round((fees.tc_fee + (listingDocsAmount(fees) ?? 0)) * 100) / 100;
}

export function feeNeeded(fees: ClientDealFees): boolean {
  return fees.tc_fee == null;
}

/** Apply a side change, copying the workspace fee onto the deal. */
export function feesForSideChange(
  workspace: Workspace,
  current: ClientDealFees,
  side: ClientDealSide | null
): Pick<ClientDealFees, "tc_side" | "tc_fee" | "listing_docs_enabled" | "listing_docs_fee"> {
  const sameRate =
    current.tc_side != null &&
    side != null &&
    (current.tc_side === "dual") === (side === "dual");
  const keepDocs = listingDocsAllowed(side) && current.listing_docs_enabled;
  return {
    tc_side: side,
    tc_fee: sameRate && current.tc_fee != null ? current.tc_fee : feeForSide(workspace, side),
    listing_docs_enabled: keepDocs,
    listing_docs_fee: keepDocs ? current.listing_docs_fee : null,
  };
}

function num(value: unknown): number | null {
  return value == null || value === "" ? null : Number(value);
}

export function mapClientDealFees(
  row: Record<string, unknown> | null | undefined
): ClientDealFees {
  const side = row?.tc_side;
  return {
    tc_side: isClientDealSide(side) ? side : null,
    tc_fee: num(row?.tc_fee),
    listing_docs_enabled: row?.listing_docs_enabled === true,
    listing_docs_fee: num(row?.listing_docs_fee),
    billed_at: (row?.billed_at as string | null) ?? null,
    paid_at: (row?.paid_at as string | null) ?? null,
    paid_amount: num(row?.paid_amount),
  };
}

export function formatFeeDisplay(value: number | null | undefined): string {
  if (value == null) return "";
  return String(value);
}

export function formatFee(value: number): string {
  const cents = !Number.isInteger(value);
  return value.toLocaleString("en-US", {
    style: "currency",
    currency: "USD",
    minimumFractionDigits: cents ? 2 : 0,
    maximumFractionDigits: 2,
  });
}

export function formatBillingDate(value: string): string {
  return new Date(value).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

export function billingStatusLabel(fees: {
  billed_at: string | null;
  paid_at: string | null;
}): string {
  if (fees.paid_at) return `Paid on ${formatBillingDate(fees.paid_at)}`;
  if (fees.billed_at) return `Billed on ${formatBillingDate(fees.billed_at)}`;
  return "Not billed";
}
