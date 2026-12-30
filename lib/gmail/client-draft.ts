import { detectClientSideFromParties, isClientAgent } from "@/lib/client-agent";
import { buildOpeningEmailDraft, type OpeningEmailDraft } from "@/lib/gmail/draft-email";
import type { TransactionParty } from "@/lib/types";
import type { ClientDealSide, Workspace } from "@/lib/workspace-types";

type DraftParty = Pick<TransactionParty, "role" | "name" | "company" | "email">;

function clean(value: string | null | undefined): string | null {
  return value?.trim() || null;
}

/**
 * Connection email for a client workspace. Recipients come only from the
 * deal's parties and this workspace's agent settings.
 */
export function buildClientConnectionDraft(input: {
  workspace: Workspace;
  parties: DraftParty[];
  side: ClientDealSide | null;
  propertyAddress: string | null;
  inspectionPeriodDays: number | null;
}): OpeningEmailDraft {
  const { workspace, parties } = input;
  const side = input.side ?? detectClientSideFromParties(workspace, parties);
  const all = (...roles: DraftParty["role"][]) =>
    parties.filter((p) => roles.includes(p.role));
  const emails = (...roles: DraftParty["role"][]) =>
    all(...roles)
      .map((p) => clean(p.email))
      .filter((e): e is string => Boolean(e));

  const ourAgents = all("buyer_agent", "listing_agent", "agent_unconfirmed").filter((p) =>
    isClientAgent(workspace, p)
  );
  const ourRole =
    side === "buyer" ? "buyer_agent" : side === "seller" ? "listing_agent" : null;
  // The client agent is always copied: their email on the deal, else settings.
  const ourEmail =
    ourAgents.map((p) => clean(p.email)).find(Boolean) ??
    (ourAgents.length === 0 && ourRole ? emails(ourRole)[0] : undefined) ??
    clean(workspace.email);

  const otherRole =
    side === "buyer" ? "listing_agent" : side === "seller" ? "buyer_agent" : null;
  const otherTitleRole = side === "buyer" ? "seller_title" : "buyer_title";
  const otherAgent = otherRole
    ? all(otherRole).find((p) => clean(p.name) && !isClientAgent(workspace, p))
    : undefined;
  const otherTitleKnown = all(otherTitleRole).some((p) => {
    const company = clean(p.company)?.toLowerCase();
    return (company && company !== "unknown") || clean(p.name) || clean(p.email);
  });
  const promptName = otherTitleKnown ? null : clean(otherAgent?.name);

  const [lenderEmail, ...extraTo] = emails("lender", "buyer_title", "seller_title");

  return buildOpeningEmailDraft({
    propertyAddress: input.propertyAddress,
    inspectionPeriodDays: input.inspectionPeriodDays,
    teamSteadyAgentId: null,
    includeTeamDefaults: false,
    includeWorksheetMention: false,
    lenderEmail: lenderEmail ?? null,
    extraToEmails: extraTo,
    transactionCoordinatorEmails: [
      ...(ourEmail ? [ourEmail] : []),
      ...emails("buyer_agent", "listing_agent", "agent_unconfirmed", "transaction_coordinator"),
    ],
    teamSteadySide: side === "seller" ? "seller" : "buyer",
    listingAssociate: side === "buyer" ? promptName : null,
    buyerAgentName: side === "seller" ? promptName : null,
  });
}
