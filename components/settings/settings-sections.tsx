"use client";

import { Suspense } from "react";
import { AgentsSection } from "@/components/settings/agents-section";
import { ClientSettingsSection } from "@/components/settings/client-settings-section";
import { ContactsSection } from "@/components/settings/contacts-section";
import { GmailSection } from "@/components/settings/gmail-section";
import { ZohoSection } from "@/components/settings/zoho-section";
import {
  ArchivedWorkspacesSection,
  RemoveWorkspaceSection,
} from "@/components/settings/workspace-removal-section";
import { useWorkspace } from "@/components/workspace/workspace-provider";

export function SettingsSections() {
  const { workspace } = useWorkspace();
  const isTeam = workspace?.type !== "client";

  return (
    <div className="space-y-8">
      <Suspense fallback={null}>
        {isTeam ? <GmailSection /> : <ZohoSection />}
      </Suspense>
      {isTeam ? <AgentsSection /> : <ClientSettingsSection />}
      <ContactsSection />
      <ArchivedWorkspacesSection />
      {!isTeam && <RemoveWorkspaceSection />}
    </div>
  );
}
