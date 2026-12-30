"use client";

import { useState } from "react";
import { AppShell } from "@/components/layout/app-shell";
import { TopBar } from "@/components/layout/top-bar";
import { ClientIncomeView } from "@/components/income/client-income-view";
import { IncomeTrackerView } from "@/components/income/income-tracker";
import { useWorkspace } from "@/components/workspace/workspace-provider";

export function IncomePageShell() {
  const [search, setSearch] = useState("");
  const { workspace } = useWorkspace();
  const isClient = workspace?.type === "client";

  return (
    <AppShell
      topBar={
        <TopBar
          searchValue={search}
          onSearch={setSearch}
          searchPlaceholder={
            isClient ? "Search client deals..." : "Search income by address..."
          }
        />
      }
    >
      <main className="p-4 sm:p-6 md:p-8 min-w-0">
        {isClient ? (
          <ClientIncomeView addressSearch={search} />
        ) : (
          <IncomeTrackerView addressSearch={search} />
        )}
      </main>
    </AppShell>
  );
}
