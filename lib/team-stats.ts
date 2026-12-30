import { centralToday, FIRST_TRACKED_YEAR } from "@/lib/central-time";
import { AGENTS, findAgentIdByName } from "@/lib/agents";
import salePriceRows from "@/lib/data/income-2026-sale-prices.json";
import { normalizeIncomeAddress } from "@/lib/income-import";
import {
  agentDealCredit,
  agentNameFromLabel,
  type IncomeRow,
  type TransactionIncomeInput,
} from "@/lib/income-tracker";
import { resolveStatus } from "@/lib/transaction-lifecycle";
import { coerceExtractedData } from "@/lib/types";

export type TeamAgentStat = {
  agentId: string;
  agentName: string;
  displayName: string;
  count: number;
  /** Pending deals, kept out of `count` from 2027 on. */
  pendingCount: number;
};

export type TeamYearStats = {
  year: number;
  /** True from 2027 on: totals cover closed deals and pending deals are shown separately. */
  closedOnly: boolean;
  transactionCount: number;
  closedCount: number;
  pendingCount: number;
  volume: number;
  volumeDealCount: number;
  pendingVolume: number;
  agents: TeamAgentStat[];
};

type SalePriceRow = {
  closeDate: string;
  address: string;
  salePrice: number;
};

function displayNameForAgent(firstOrFull: string): string {
  const id = findAgentIdByName(firstOrFull);
  if (id) {
    return AGENTS.find((a) => a.id === id)?.name ?? firstOrFull;
  }
  const first = firstOrFull.trim().split(/\s+/)[0]?.toLowerCase();
  const match = AGENTS.find(
    (a) => a.name.toLowerCase().split(/\s+/)[0] === first
  );
  return match?.name ?? firstOrFull;
}

function purchasePriceOf(input: TransactionIncomeInput): number | null {
  const price = coerceExtractedData(input.transaction.extracted_data).purchasePrice;
  return typeof price === "number" && Number.isFinite(price) && price > 0
    ? price
    : null;
}

function salePriceKey(closeDate: string, address: string): string {
  return `${closeDate}|${normalizeIncomeAddress(address)}`;
}

function daysBetween(a: string, b: string): number {
  const ms =
    new Date(a + "T12:00:00").getTime() - new Date(b + "T12:00:00").getTime();
  return Math.abs(ms) / 86_400_000;
}

const SALE_PRICE_BY_DEAL = new Map<string, number>();
const SALE_PRICES_BY_ADDRESS = new Map<string, number[]>();
for (const row of salePriceRows as SalePriceRow[]) {
  if (!row.closeDate || !row.address) continue;
  if (!Number.isFinite(row.salePrice) || row.salePrice <= 0) continue;
  SALE_PRICE_BY_DEAL.set(salePriceKey(row.closeDate, row.address), row.salePrice);
  const addressKey = normalizeIncomeAddress(row.address);
  const prices = SALE_PRICES_BY_ADDRESS.get(addressKey) ?? [];
  prices.push(row.salePrice);
  SALE_PRICES_BY_ADDRESS.set(addressKey, prices);
}

/**
 * Team production stats for one year for the transactions page.
 * Deals match the income tracker (cancelled excluded, dual-side = 2).
 * 2026 keeps its original totals, which combined closed and pending deals.
 * Volume is sale price, counted once per income deal — never commission or payouts.
 */
export function computeTeamYearStats(
  rows: IncomeRow[],
  year: number,
  inputs: TransactionIncomeInput[]
): TeamYearStats {
  const dealRows = rows.filter(
    (r) => !r.isBasePay && r.closeDate.startsWith(String(year))
  );

  const priceById = new Map<string, number>();
  const handledByAddress = new Map<
    string,
    { closeDate: string; price: number }[]
  >();
  for (const input of inputs) {
    if (resolveStatus(input.transaction) === "cancelled") continue;
    const extracted = coerceExtractedData(input.transaction.extracted_data);
    const price = purchasePriceOf(input);
    if (price == null) continue;
    priceById.set(input.transaction.id, price);
    const street = extracted.propertyAddress?.split(",")[0]?.trim();
    if (!street) continue;
    const key = normalizeIncomeAddress(street);
    const list = handledByAddress.get(key) ?? [];
    list.push({ closeDate: extracted.closingDate ?? "", price });
    handledByAddress.set(key, list);
  }

  const closedOnly = year > FIRST_TRACKED_YEAR;
  const agentMap = new Map<string, TeamAgentStat>();
  let pendingVolume = 0;
  let transactionCount = 0;
  let closedCount = 0;
  let pendingCount = 0;
  let volume = 0;
  let volumeDealCount = 0;
  const volumeSeen = new Set<string>();

  const today = centralToday();

  for (const row of dealRows) {
    const credit = agentDealCredit(row.agentLabel);
    const close = new Date(row.closeDate + "T12:00:00");
    const closed = row.status === "closed" || close.getTime() <= today.getTime();
    const separate = closedOnly && !closed;
    if (!separate) transactionCount += credit;
    if (closed) closedCount += credit;
    else pendingCount += credit;

    const labelName = agentNameFromLabel(row.agentLabel);
    const displayName = displayNameForAgent(labelName);
    const agent = agentMap.get(displayName) ?? {
      agentId: displayName.toLowerCase(),
      agentName: labelName,
      displayName,
      count: 0,
      pendingCount: 0,
    };
    if (separate) agent.pendingCount += credit;
    else agent.count += credit;
    agentMap.set(displayName, agent);

    const volumeKey = row.id;
    if (volumeSeen.has(volumeKey)) continue;

    let price: number | null = null;
    if (row.transactionId) {
      price = priceById.get(row.transactionId) ?? null;
    }
    if (price == null) {
      price = SALE_PRICE_BY_DEAL.get(salePriceKey(row.closeDate, row.address)) ?? null;
    }
    // The saved sale prices belong to 2026 deals (including sheet rows moved later).
    if (price == null && (year === FIRST_TRACKED_YEAR || !row.transactionId)) {
      const addressPrices = SALE_PRICES_BY_ADDRESS.get(
        normalizeIncomeAddress(row.address)
      );
      if (addressPrices?.length === 1) price = addressPrices[0];
    }
    if (price == null) {
      const matches = handledByAddress.get(normalizeIncomeAddress(row.address)) ?? [];
      const nearby = matches
        .filter((m) => m.closeDate && daysBetween(m.closeDate, row.closeDate) <= 21)
        .sort(
          (a, b) =>
            daysBetween(a.closeDate, row.closeDate) -
            daysBetween(b.closeDate, row.closeDate)
        )[0];
      price = nearby?.price ?? null;
    }
    if (price == null) continue;

    volumeSeen.add(volumeKey);
    if (separate) {
      pendingVolume += price;
      continue;
    }
    volume += price;
    volumeDealCount += 1;
  }

  return {
    year,
    closedOnly,
    transactionCount,
    closedCount,
    pendingCount,
    volume,
    volumeDealCount,
    pendingVolume,
    agents: [...agentMap.values()].sort(
      (a, b) => b.count - a.count || b.pendingCount - a.pendingCount
    ),
  };
}
