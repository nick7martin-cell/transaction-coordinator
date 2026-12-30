export type WorkspaceType = "team" | "client";

export type Workspace = {
  id: string;
  type: WorkspaceType;
  name: string;
  color: string;
  agent_name: string | null;
  email: string | null;
  phone: string | null;
  brokerage: string | null;
  contract_to_close_fee: number | null;
  dual_side_fee: number | null;
  uses_remax_worksheet: boolean;
  archived_at: string | null;
};

export type WorkspaceRemovalInfo = {
  dealCount: number;
  contactCount: number;
  hasGmail: boolean;
  canDelete: boolean;
};

export type ClientDealSide = "buyer" | "seller" | "dual";

export type ClientDealFees = {
  tc_side: ClientDealSide | null;
  tc_fee: number | null;
  listing_docs_enabled: boolean;
  listing_docs_fee: number | null;
  billed_at: string | null;
  paid_at: string | null;
  paid_amount: number | null;
};
