import { findAgent, getMentor, NICK_TC_FEE, type Agent, findAgentIdByName } from "@/lib/agents";

export type CommissionSide = "buyer" | "seller";

export type ReferralType = "outside" | "team" | "showing";

export interface ReferralConfig {
  type: ReferralType;
  pct: number;
  /** Dropdown value — agent id or preset key like "ryan-boyer" */
  recipientKey: string;
  /** When recipientKey === "other" */
  recipientOther?: string;
  /** Two or more team referral recipients — uses Nick's full $50 off the top. */
  teamRecipients?: TeamReferralRecipient[];
}

export interface TeamReferralRecipient {
  recipientKey: string;
  recipientOther?: string;
  /** Percentage of total commission for this referral recipient. */
  pct: number;
}

export interface TeamReferralPayout {
  agentName: string;
  pct: number;
  amount: number;
}

export interface SideBreakdown {
  agentId: string;
  agentName: string;
  splitTier: string;
  commissionPct: number;
  /** Side GCI before agent discount (when discount applies). */
  grossCommission?: number;
  /** Flat dollar discount taken off gross before splits. */
  agentDiscount?: number;
  totalCommission: number;
  agentAmount: number;
  mentorName: string | null;
  mentorAmount: number;
  nickAmount: number;
  samAmount: number;
  taylorAmount: number;
  larsAmount: number;
  /** True when the $10,000 team cap was applied */
  capApplied: boolean;
  /** The raw (uncapped) team share — shown in UI for context */
  normalTeamAmount: number;
  /** Set when a referral scenario modified this breakdown */
  referralType?: ReferralType | null;
  referralPct?: number;
  /** Outside referral payee */
  referralPayeeName?: string | null;
  referralPayeeAmount?: number;
  /** Team referral — second team agent's net amount */
  teamReferralAgentName?: string | null;
  teamReferralAmount?: number;
  /** Multiple team referral payouts (when two or more recipients). */
  teamReferrals?: TeamReferralPayout[];
  /** Side GCI entered as % of sale price or a flat dollar amount (facilitator / flat-fee deals). */
  gciInputMode?: "percent" | "flat";
}

export type GciInputMode = NonNullable<SideBreakdown["gciInputMode"]>;

export interface CommissionResult {
  side: "buyer" | "seller" | "dual";
  buyer?: SideBreakdown;
  seller?: SideBreakdown;
  referral?: ReferralConfig | null;
  /** Temporary 98/2 split for Derek Jopp on this transaction only. */
  derekSplitOverride?: boolean;
  /** Saved discount inputs (dollars removed from side GCI before splits). */
  buyerAgentDiscount?: number;
  sellerAgentDiscount?: number;
}

export type CalcSideOptions = {
  agentSplitPct?: number;
  splitTierLabel?: string;
  /** Dollars removed from side GCI before split math. */
  agentDiscountDollars?: number;
};

/** Net side GCI after optional agent discount; null if discount eats all commission. */
export function netSideGciDollars(
  grossDollars: number,
  agentDiscountDollars: number | undefined | null
): number | null {
  if (grossDollars <= 0) return null;
  const discount = agentDiscountDollars ?? 0;
  if (discount <= 0) return grossDollars;
  if (discount >= grossDollars) return null;
  return grossDollars - discount;
}

function withDiscountFields(
  b: SideBreakdown,
  grossCents: number,
  discountCents: number
): SideBreakdown {
  if (discountCents <= 0) return b;
  return {
    ...b,
    grossCommission: grossCents / 100,
    agentDiscount: discountCents / 100,
  };
}

export const DEREK_JOPP_AGENT_ID = "derek-jopp";

export function calcSideOptionsForAgent(
  agentId: string,
  derekSplitOverride: boolean
): CalcSideOptions | undefined {
  if (agentId === DEREK_JOPP_AGENT_ID && derekSplitOverride) {
    return { agentSplitPct: 98, splitTierLabel: "98/2" };
  }
  return undefined;
}

/** Team Steady agent name from a saved commission calculation, if any. */
export function teamSteadyAgentNameFromCommission(
  commission: CommissionResult | null | undefined
): string | null {
  if (!commission) return null;
  return commission.buyer?.agentName ?? commission.seller?.agentName ?? null;
}

// ── Referral dropdown presets ─────────────────────────────────────────────────

export const OUTSIDE_REFERRAL_OPTIONS = [
  { key: "ryan-boyer", label: "Ryan Boyer, RE/MAX Results" },
  { key: "other", label: "Other (type name)" },
] as const;

export const TEAM_REFERRAL_OPTIONS = [
  { key: "brett-lizotte", label: "Brett Lizotte" },
  { key: "lucas-hansen", label: "Lucas Hansen" },
  { key: "jadde-rowe", label: "Jadde Rowe" },
  { key: "landon-mathis", label: "Landon Mathis" },
  { key: "jeremy-schulenburg", label: "Jeremy Schulenburg" },
  { key: "hubert-ngabirano", label: "Hubert Ngabirano" },
  { key: "lars-anderson", label: "Lars Anderson" },
  { key: "nick-martin", label: "Nick Martin" },
  { key: "other", label: "Other (type name)" },
] as const;

export const SHOWING_REFERRAL_OPTIONS = [
  { key: "nick-martin", label: "Nick Martin" },
  { key: "landon-mathis", label: "Landon Mathis" },
  { key: "jeremy-schulenburg", label: "Jeremy Schulenburg" },
  { key: "hubert-ngabirano", label: "Hubert Ngabirano" },
  { key: "asa-tessness", label: "Asa Tessness" },
  { key: "other", label: "Other (type name)" },
] as const;

const REFERRAL_NAME_LOOKUP: Record<string, string> = {
  "ryan-boyer": "Ryan Boyer, RE/MAX Results",
  "brett-lizotte": "Brett Lizotte",
  "lucas-hansen": "Lucas Hansen",
  "jadde-rowe": "Jadde Rowe",
  "landon-mathis": "Landon Mathis",
  "jeremy-schulenburg": "Jeremy Schulenburg",
  "hubert-ngabirano": "Hubert Ngabirano",
  "lars-anderson": "Lars Anderson",
  "nick-martin": "Nick Martin",
  "asa-tessness": "Asa Tessness",
};

export function resolveReferralRecipientName(
  recipientKey: string,
  recipientOther?: string
): string {
  if (recipientKey === "other") return recipientOther?.trim() || "Other";
  return REFERRAL_NAME_LOOKUP[recipientKey] ?? recipientKey;
}

export function isNickMartinReferralRecipient(
  recipientKey: string,
  recipientOther?: string
): boolean {
  if (recipientKey === "nick-martin") return true;
  const name = resolveReferralRecipientName(recipientKey, recipientOther);
  return findAgentIdByName(name) === "nick-martin";
}

function isNickMartinReferralName(name: string): boolean {
  return findAgentIdByName(name) === "nick-martin";
}

/** Normalize saved referral config to a list of team recipients (0–N). */
export function teamRecipientsFromConfig(referral: ReferralConfig): TeamReferralRecipient[] {
  if (referral.type !== "team") return [];
  if (referral.teamRecipients?.length) return referral.teamRecipients;
  if (referral.recipientKey && referral.pct > 0) {
    return [
      {
        recipientKey: referral.recipientKey,
        recipientOther: referral.recipientOther,
        pct: referral.pct,
      },
    ];
  }
  return [];
}

export function isMultiTeamReferral(referral: ReferralConfig): boolean {
  return referral.type === "team" && teamRecipientsFromConfig(referral).length >= 2;
}

/**
 * Multiple team referrals: Nick's full $50 off the top, each recipient gets their
 * % of total commission, primary agent receives the remainder. No Sam/Taylor/Lars split.
 */
export function applyMultiTeamReferral(
  b: SideBreakdown,
  recipients: TeamReferralRecipient[]
): SideBreakdown {
  const totalCents = Math.round(b.totalCommission * 100);
  const nickCents = NICK_TC_FEE * 100;

  const referralCents = recipients.map((r) => Math.round(totalCents * r.pct / 100));
  const referralSumCents = referralCents.reduce((sum, c) => sum + c, 0);
  let primaryCents = totalCents - nickCents - referralSumCents;

  // Absorb cent rounding on the primary agent so the breakdown sums exactly.
  const computed = primaryCents + nickCents + referralSumCents;
  if (computed !== totalCents) {
    primaryCents += totalCents - computed;
  }

  const teamReferrals: TeamReferralPayout[] = recipients.map((r, i) => ({
    agentName: resolveReferralRecipientName(r.recipientKey, r.recipientOther),
    pct: r.pct,
    amount:
      (referralCents[i] +
        (isNickMartinReferralRecipient(r.recipientKey, r.recipientOther)
          ? nickCents
          : 0)) /
      100,
  }));

  const nickGetsFeeViaReferral = recipients.some((r) =>
    isNickMartinReferralRecipient(r.recipientKey, r.recipientOther)
  );

  return {
    ...b,
    agentAmount: primaryCents / 100,
    nickAmount: nickGetsFeeViaReferral ? 0 : nickCents / 100,
    mentorName: null,
    mentorAmount: 0,
    samAmount: 0,
    taylorAmount: 0,
    larsAmount: 0,
    referralType: "team",
    referralPct: recipients.reduce((sum, r) => sum + r.pct, 0),
    referralPayeeName: null,
    referralPayeeAmount: 0,
    teamReferralAgentName: null,
    teamReferralAmount: 0,
    teamReferrals,
  };
}

function applySingleTeamReferral(
  b: SideBreakdown,
  pct: number,
  name: string,
  recipientKey?: string,
  recipientOther?: string
): SideBreakdown {
  const totalCents = Math.round(b.totalCommission * 100);
  const nickCents = NICK_TC_FEE * 100;
  const referralCents = Math.round(totalCents * pct / 100);

  if (
    isNickMartinReferralName(name) ||
    (recipientKey != null &&
      isNickMartinReferralRecipient(recipientKey, recipientOther))
  ) {
    const nickCombinedCents = referralCents + nickCents;
    const primaryCents = totalCents - nickCombinedCents;
    return {
      ...b,
      agentAmount: primaryCents / 100,
      nickAmount: 0,
      mentorName: null,
      mentorAmount: 0,
      samAmount: 0,
      taylorAmount: 0,
      larsAmount: 0,
      referralType: "team",
      referralPct: pct,
      referralPayeeName: null,
      referralPayeeAmount: 0,
      teamReferralAgentName: name,
      teamReferralAmount: nickCombinedCents / 100,
      teamReferrals: undefined,
    };
  }

  const otherCents = referralCents;
  const nickHalf = nickCents / 2;
  const otherNet = otherCents - nickHalf;
  const primaryNet = totalCents - otherCents - nickHalf;
  return {
    ...b,
    agentAmount: primaryNet / 100,
    nickAmount: nickCents / 100,
    mentorName: null,
    mentorAmount: 0,
    samAmount: 0,
    taylorAmount: 0,
    larsAmount: 0,
    referralType: "team",
    referralPct: pct,
    referralPayeeName: null,
    referralPayeeAmount: 0,
    teamReferralAgentName: name,
    teamReferralAmount: otherNet / 100,
    teamReferrals: undefined,
  };
}

/**
 * Apply an optional referral scenario on top of a standard calcSide result.
 * When referral is null/undefined, returns the breakdown unchanged.
 */
export function applyReferral(
  b: SideBreakdown,
  referral: ReferralConfig
): SideBreakdown {
  const totalCents = Math.round(b.totalCommission * 100);
  const pct = referral.pct;
  const name = resolveReferralRecipientName(referral.recipientKey, referral.recipientOther);
  const nickCents = NICK_TC_FEE * 100;

  switch (referral.type) {
    case "outside": {
      const refCents = Math.round(totalCents * pct / 100);
      const agentCents = totalCents - refCents - nickCents;
      return {
        ...b,
        agentAmount: agentCents / 100,
        nickAmount: nickCents / 100,
        mentorName: null,
        mentorAmount: 0,
        samAmount: 0,
        taylorAmount: 0,
        larsAmount: 0,
        referralType: "outside",
        referralPct: pct,
        referralPayeeName: name,
        referralPayeeAmount: refCents / 100,
        teamReferralAgentName: null,
        teamReferralAmount: 0,
      };
    }
    case "team": {
      const recipients = teamRecipientsFromConfig(referral);
      if (recipients.length >= 2) {
        return applyMultiTeamReferral(b, recipients);
      }
      if (recipients.length === 1) {
        const r = recipients[0];
        return applySingleTeamReferral(
          b,
          r.pct,
          resolveReferralRecipientName(r.recipientKey, r.recipientOther),
          r.recipientKey,
          r.recipientOther
        );
      }
      return applySingleTeamReferral(b, pct, name, referral.recipientKey, referral.recipientOther);
    }
    case "showing": {
      const showCents = Math.round(totalCents * pct / 100);
      return {
        ...b,
        agentAmount: b.agentAmount - showCents / 100,
        mentorName: name,
        mentorAmount: showCents / 100,
        referralType: "showing",
        referralPct: pct,
      };
    }
  }
}

/**
 * All arithmetic in integer cents to guarantee exactness.
 *
 * Standard agent rules:
 *   1. Team share = totalCommission × (teamPct / 100)
 *   2. Team share is CAPPED at $10,000.  Excess goes to the agent.
 *   3. From team share: Nick gets $50 flat TC fee off the top.
 *   4. From remainder:
 *        – With mentor: mentor 40%, Sam 20%, Taylor 20%, Lars 20% (remainder)
 *        – No mentor:   Sam 33.33%, Taylor 33.33%, Lars remainder
 *   5. Total guarantee: agentAmount + nickAmount + mentorAmount + samAmount + taylorAmount + larsAmount === totalCommission exactly.
 *
 * Nick Martin (id: "nick-martin") special rules — 80/20:
 *   1. Team share = 20% of totalCommission (same cap logic applies).
 *   2. $50 TC fee is deducted from the team's 20% and added directly to Nick's 80%.
 *   3. No separate TC-fee line (nickAmount = 0); fee is folded into agentAmount.
 *   4. No mentor.  Remaining team (20% − $50) splits evenly: Sam 33.33%, Taylor 33.33%, Lars remainder.
 */
function effectivePctFromFlatGci(
  totalDollars: number,
  salePriceDollars: number
): number {
  if (salePriceDollars <= 0 || totalDollars <= 0) return 0;
  return Math.round((totalDollars / salePriceDollars) * 10000) / 100;
}

function calcSideWithTotalCents(
  totalCents: number,
  commissionPct: number,
  agentId: string,
  options?: CalcSideOptions,
  gciInputMode?: GciInputMode
): SideBreakdown | null {
  const agent = findAgent(agentId);
  if (!agent) return null;
  if (totalCents <= 0) return null;

  const grossCents = totalCents;
  let discountCents = 0;
  const discountDollars = options?.agentDiscountDollars;
  if (discountDollars != null && discountDollars > 0) {
    discountCents = Math.round(discountDollars * 100);
    if (discountCents >= grossCents) return null;
    totalCents = grossCents - discountCents;
  }

  const mentor = getMentor(agent);
  const [agentSplitPct] =
    options?.agentSplitPct != null
      ? [options.agentSplitPct]
      : splitNumerators(agent.splitTier);
  const splitTierLabel = options?.splitTierLabel ?? agent.splitTier;

  function withGciMode(b: SideBreakdown): SideBreakdown {
    return gciInputMode ? { ...b, gciInputMode } : b;
  }

  // Normal (uncapped) team share
  const normalAgentCents = Math.round(totalCents * agentSplitPct / 100);
  const normalTeamCents = totalCents - normalAgentCents;

  // Apply $10,000 cap
  const TEAM_CAP = 1_000_000; // cents = $10,000
  const capApplied = normalTeamCents > TEAM_CAP;
  const teamCents = capApplied ? TEAM_CAP : normalTeamCents;
  // Agent absorbs any excess beyond the cap
  const agentCents = totalCents - teamCents;

  // ── Nick Martin as agent ──────────────────────────────────────────────────
  // $50 TC fee is taken from the team's share and folded into Nick's amount.
  // No separate nickAmount line; no mentor.
  if (agent.id === "nick-martin") {
    const feeCents = Math.min(NICK_TC_FEE * 100, teamCents);
    const nickAgentCents = agentCents + feeCents;
    const remainingCents = teamCents - feeCents;

    const samCents    = Math.round(remainingCents / 3);
    const taylorCents = Math.round(remainingCents / 3);
    const larsCents   = remainingCents - samCents - taylorCents;

    return withGciMode(
      withDiscountFields(
        assemble(
          agent,
          undefined,
          commissionPct,
          totalCents,
          nickAgentCents,
          0,
          0,
          samCents,
          taylorCents,
          larsCents,
          capApplied,
          normalTeamCents,
          splitTierLabel
        ),
        grossCents,
        discountCents
      )
    );
  }

  // ── Standard agent TC-fee logic ───────────────────────────────────────────
  const nickCents = 5000; // $50 flat fee to Nick

  // Edge case: team share < $50 (unlikely on real transactions)
  if (teamCents <= nickCents) {
    return withGciMode(
      withDiscountFields(
        assemble(
          agent,
          mentor,
          commissionPct,
          totalCents,
          agentCents,
          teamCents,
          0,
          0,
          0,
          0,
          capApplied,
          normalTeamCents,
          splitTierLabel
        ),
        grossCents,
        discountCents
      )
    );
  }

  const remainingCents = teamCents - nickCents;

  let mentorCents: number;
  let samCents: number;
  let taylorCents: number;
  let larsCents: number;

  if (mentor) {
    mentorCents = Math.round(remainingCents * 40 / 100);
    samCents    = Math.round(remainingCents * 20 / 100);
    taylorCents = Math.round(remainingCents * 20 / 100);
    larsCents   = remainingCents - mentorCents - samCents - taylorCents;
  } else {
    mentorCents = 0;
    samCents    = Math.round(remainingCents / 3);
    taylorCents = Math.round(remainingCents / 3);
    larsCents   = remainingCents - samCents - taylorCents;
  }

  return withGciMode(
    withDiscountFields(
      assemble(
        agent,
        mentor,
        commissionPct,
        totalCents,
        agentCents,
        nickCents,
        mentorCents,
        samCents,
        taylorCents,
        larsCents,
        capApplied,
        normalTeamCents,
        splitTierLabel
      ),
      grossCents,
      discountCents
    )
  );
}

/** Side GCI as a flat dollar amount (facilitator / flat-fee listings). */
export function calcSideFlat(
  totalDollars: number,
  agentId: string,
  salePriceDollars: number,
  options?: CalcSideOptions
): SideBreakdown | null {
  const totalCents = Math.round(totalDollars * 100);
  const commissionPct = effectivePctFromFlatGci(totalDollars, salePriceDollars);
  return calcSideWithTotalCents(
    totalCents,
    commissionPct,
    agentId,
    options,
    "flat"
  );
}

export function calcSide(
  salePriceDollars: number,
  commissionPct: number,
  agentId: string,
  options?: CalcSideOptions
): SideBreakdown | null {
  const saleCents = Math.round(salePriceDollars * 100);
  const totalCents = Math.round(saleCents * commissionPct / 100);
  return calcSideWithTotalCents(
    totalCents,
    commissionPct,
    agentId,
    options,
    "percent"
  );
}

function assemble(
  agent: Agent,
  mentor: Agent | undefined,
  commissionPct: number,
  totalCents: number,
  agentCents: number,
  nickCents: number,
  mentorCents: number,
  samCents: number,
  taylorCents: number,
  larsCents: number,
  capApplied: boolean,
  normalTeamCents: number,
  splitTierLabel: string,
): SideBreakdown {
  return {
    agentId: agent.id,
    agentName: agent.name,
    splitTier: splitTierLabel,
    commissionPct,
    totalCommission: totalCents / 100,
    agentAmount: agentCents / 100,
    mentorName: mentor?.name ?? null,
    mentorAmount: mentorCents / 100,
    nickAmount: nickCents / 100,
    samAmount: samCents / 100,
    taylorAmount: taylorCents / 100,
    larsAmount: larsCents / 100,
    capApplied,
    normalTeamAmount: normalTeamCents / 100,
  };
}

function splitNumerators(tier: string): [number, number] {
  switch (tier) {
    case "80/20": return [80, 20];
    case "90/10": return [90, 10];
    case "75/25": return [75, 25];
    default:      return [50, 50];
  }
}

export function verifyTotal(b: SideBreakdown): boolean {
  const teamReferralTotal =
    b.teamReferrals?.reduce((sum, r) => sum + r.amount, 0) ?? b.teamReferralAmount ?? 0;
  const sum =
    b.agentAmount +
    b.nickAmount +
    b.mentorAmount +
    b.samAmount +
    b.taylorAmount +
    b.larsAmount +
    teamReferralTotal;
  return Math.abs(sum - b.totalCommission) < 0.015;
}

export function formatMoney(n: number): string {
  return n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

// ── Worksheet commission text builders ────────────────────────────────────────

/** Sam/Taylor/Lars per-person share line. */
export function buildReferralEachLine(b: SideBreakdown): string {
  return `$${formatMoney(b.samAmount)} each to Sam, Taylor and Lars`;
}

/**
 * Closing-worksheet referral lines:
 *   – Mentor on "Paid to" (line 1); STL split on the line above Foundation (line 2)
 *   – STL-only (no mentor): line 1 blank; STL split on line 2
 *   – Team referral to named agent: payout on line 1 only
 */
export function buildWorksheetReferralLines(b: SideBreakdown): {
  line1: string;
  line2: string;
} {
  const eachStr = buildReferralEachLine(b);

  if (b.referralType === "team" && b.teamReferrals?.length) {
    const lines = b.teamReferrals.map(
      (r) => `$${formatMoney(r.amount)} to ${r.agentName}`
    );
    return {
      line1: lines[0] ?? "",
      line2: lines.slice(1).join("; "),
    };
  }

  if (b.referralType === "team" && b.teamReferralAgentName && b.teamReferralAmount != null) {
    return {
      line1: `$${formatMoney(b.teamReferralAmount)} to ${b.teamReferralAgentName}`,
      line2: "",
    };
  }

  if (b.mentorName && b.mentorAmount > 0) {
    return {
      line1: `$${formatMoney(b.mentorAmount)} to ${b.mentorName}`,
      line2: eachStr,
    };
  }

  if (b.referralType === "outside" || b.referralType === "team") {
    return { line1: "", line2: "" };
  }

  return { line1: "", line2: eachStr };
}

/** Outside-referral worksheet fields for listing or selling side. */
export function buildOutsideReferralWorksheetFields(b: SideBreakdown): {
  refPct: string;
  refDollars: string;
  refTo: string;
} | null {
  if (b.referralType !== "outside" || !b.referralPayeeName || b.referralPayeeAmount == null) {
    return null;
  }
  return {
    refPct: String(b.referralPct ?? ""),
    refDollars: formatMoney(b.referralPayeeAmount),
    refTo: b.referralPayeeName,
  };
}

/**
 * Commission-notes deposit instruction.
 *   – Nick Martin: "DIRECT DEPOSIT $X TO NICK MARTIN CHECKING ACCOUNT"
 *     (the $50 TC fee is already folded into his total, so it isn't listed)
 *   – Anyone else: "DIRECT DEPOSIT $X TO AGENT CHECKING ACCOUNT, $50.00 to Nick Martin"
 */
/**
 * Commission-notes deposit instruction.
 *   – Nick Martin: "DIRECT DEPOSIT $X TO NICK MARTIN CHECKING ACCOUNT"
 *     (the $50 TC fee is already folded into his total, so it isn't listed)
 *   – Anyone else: "DIRECT DEPOSIT $X TO AGENT CHECKING ACCOUNT, $50.00 to Nick Martin"
 *
 * Team-referral payouts are intentionally omitted here — they appear on the
 * worksheet's "Paid to" referral line, not in Commission Notes.
 */
export function buildAgentNotes(b: SideBreakdown): string {
  const base = `DIRECT DEPOSIT $${formatMoney(b.agentAmount)} TO ${b.agentName.toUpperCase()} CHECKING ACCOUNT`;
  if (b.agentId === "nick-martin") return base;
  return `${base}, $${formatMoney(b.nickAmount)} to Nick Martin`;
}
