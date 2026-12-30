import type { ExtractedData, TransactionParty } from "@/lib/types";
import type { ClientDealSide, Workspace } from "@/lib/workspace-types";

type ClientAgent = Pick<Workspace, "agent_name" | "email" | "phone" | "brokerage">;
type AgentLike = { name?: string | null; email?: string | null };

function norm(value: string | null | undefined): string {
  return (value ?? "").trim().toLowerCase();
}

function nameParts(value: string | null | undefined): string[] {
  return norm(value)
    .replace(/[^a-z\s'-]/g, " ")
    .split(/\s+/)
    .filter((part) => part && !["jr", "sr", "ii", "iii"].includes(part));
}

/** True when a deal contact is this workspace's client agent. */
export function isClientAgent(agent: ClientAgent, contact: AgentLike): boolean {
  const email = norm(agent.email);
  if (email && norm(contact.email) === email) return true;
  const a = nameParts(agent.agent_name);
  const b = nameParts(contact.name);
  if (a.length === 0 || b.length === 0) return false;
  if (a.join(" ") === b.join(" ")) return true;
  // Allow a middle name or initial in between.
  return a.length > 1 && b.length > 1 && a[0] === b[0] && a[a.length - 1] === b[b.length - 1];
}

function sideFrom(buyer: boolean, seller: boolean): ClientDealSide | null {
  if (buyer && seller) return "dual";
  if (buyer) return "buyer";
  if (seller) return "seller";
  return null;
}

export function detectClientSide(
  agent: ClientAgent,
  d: ExtractedData
): ClientDealSide | null {
  return sideFrom(
    isClientAgent(agent, { name: d.buyerAgentName, email: d.buyerAgentEmail }),
    isClientAgent(agent, { name: d.listingAgentName, email: d.listingAgentEmail })
  );
}

export function detectClientSideFromParties(
  agent: ClientAgent,
  parties: Pick<TransactionParty, "role" | "name" | "email">[]
): ClientDealSide | null {
  return sideFrom(
    parties.some((p) => p.role === "buyer_agent" && isClientAgent(agent, p)),
    parties.some((p) => p.role === "listing_agent" && isClientAgent(agent, p))
  );
}

/** Fill blanks on the client agent's own contact from workspace settings. */
export function fillClientAgentContact<T extends TransactionParty>(
  agent: ClientAgent,
  party: T
): T {
  if (
    !["buyer_agent", "listing_agent", "agent_unconfirmed"].includes(party.role) ||
    !isClientAgent(agent, party)
  ) {
    return party;
  }
  return {
    ...party,
    email: party.email?.trim() || agent.email || "",
    phone: party.phone?.trim() || agent.phone || "",
    company: party.company?.trim() || agent.brokerage || "",
  };
}
