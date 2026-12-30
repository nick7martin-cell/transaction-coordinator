"use client";

import { useEffect, useState } from "react";
import { useWorkspace } from "@/components/workspace/workspace-provider";
import { workspaceFetch } from "@/lib/workspace-fetch";
import { formatFeeDisplay } from "@/lib/client-fees";

export function ClientSettingsSection() {
  const { workspace, refresh } = useWorkspace();
  const [agentName, setAgentName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [brokerage, setBrokerage] = useState("");
  const [contractFee, setContractFee] = useState("");
  const [dualFee, setDualFee] = useState("");
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  useEffect(() => {
    if (!workspace || workspace.type !== "client") return;
    setAgentName(workspace.agent_name ?? "");
    setEmail(workspace.email ?? "");
    setPhone(workspace.phone ?? "");
    setBrokerage(workspace.brokerage ?? "");
    setContractFee(formatFeeDisplay(workspace.contract_to_close_fee));
    setDualFee(formatFeeDisplay(workspace.dual_side_fee));
  }, [workspace]);

  if (!workspace || workspace.type !== "client") return null;
  const workspaceId = workspace.id;

  async function save() {
    setSaving(true);
    setMessage(null);
    try {
      const res = await workspaceFetch(`/api/workspaces/${workspaceId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          agent_name: agentName,
          email,
          phone,
          brokerage,
          contract_to_close_fee: contractFee,
          dual_side_fee: dualFee,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setMessage(data.error || "Could not save settings");
        return;
      }
      await refresh();
      setMessage("Saved");
    } catch {
      setMessage("Could not save settings");
    } finally {
      setSaving(false);
    }
  }

  return (
    <section className="rounded-2xl border border-slate-200/80 bg-white shadow-sm overflow-hidden">
      <div className="border-b border-slate-100 px-6 py-4">
        <h2 className="text-base font-semibold text-slate-900">Client settings</h2>
        <p className="text-sm text-slate-500 mt-0.5">
          The agent&apos;s name and email are used to find their side of a deal and to CC them on connection emails.
        </p>
      </div>
      <div className="grid gap-4 px-6 py-5 md:grid-cols-2">
        <Field label="Agent name" value={agentName} onChange={setAgentName} />
        <Field label="Email" value={email} onChange={setEmail} type="email" />
        <Field label="Phone" value={phone} onChange={setPhone} type="tel" />
        <Field label="Brokerage" value={brokerage} onChange={setBrokerage} />
      </div>
      <div className="border-t border-slate-100 px-6 py-5">
        <h3 className="text-sm font-semibold text-slate-900">Pricing</h3>
        <p className="text-sm text-slate-500 mt-0.5">
          Changes apply to new deals. Deals that already have a fee keep it.
        </p>
        <div className="mt-4 grid gap-4 md:grid-cols-2">
          <Field
            label="Contract-to-close fee"
            hint="Used for buy-side and sell-side deals"
            value={contractFee}
            onChange={setContractFee}
            money
          />
          <Field
            label="Dual-side fee"
            hint="Used when this agent represents both sides"
            value={dualFee}
            onChange={setDualFee}
            money
          />
        </div>
        <p className="mt-4 text-xs text-slate-500">
          Listing docs ($100 or $150) are added per deal on sell-side and dual-side deals. A blank fee shows as &quot;Fee needed&quot; on the deal.
        </p>
      </div>
      <div className="flex items-center gap-3 border-t border-slate-100 px-6 py-4">
        <button
          type="button"
          disabled={saving}
          onClick={() => void save()}
          className="rounded-lg bg-brand px-4 py-2 text-sm font-semibold text-white disabled:opacity-50"
        >
          Save settings
        </button>
        {message && <p role="status" className="text-sm text-ink-soft">{message}</p>}
      </div>
    </section>
  );
}

function Field({
  label,
  hint,
  value,
  onChange,
  money = false,
  type = "text",
}: {
  label: string;
  hint?: string;
  value: string;
  onChange: (value: string) => void;
  money?: boolean;
  type?: string;
}) {
  return (
    <label className="block">
      <span className="text-xs font-medium text-ink-soft">{label}</span>
      <span className="relative mt-1 block">
        {money && (
          <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-sm text-ink-soft">
            $
          </span>
        )}
        <input
          type={type}
          aria-label={label}
          inputMode={money ? "decimal" : undefined}
          placeholder={money ? "Fee needed" : undefined}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          className={`w-full rounded-lg border border-line py-2 pr-3 text-sm ${money ? "pl-7" : "pl-3"}`}
        />
      </span>
      {hint && <span className="mt-1 block text-xs text-slate-500">{hint}</span>}
    </label>
  );
}
