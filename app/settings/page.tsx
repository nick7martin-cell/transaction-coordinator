import { AppShell } from "@/components/layout/app-shell";
import { SettingsSections } from "@/components/settings/settings-sections";

export default function SettingsPage() {
  return (
    <AppShell>
      <main className="p-6 md:p-8">
        <div className="mb-8">
          <h1 className="text-2xl font-semibold text-slate-900 tracking-tight">Settings</h1>
          <p className="text-sm text-slate-500 mt-1">
            Manage workspace settings, Gmail, and preferred contacts.
          </p>
        </div>
        <SettingsSections />
      </main>
    </AppShell>
  );
}
