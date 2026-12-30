import { notFound } from "next/navigation";
import { getActiveWorkspace } from "@/lib/workspace";
import { supabase } from "@/lib/supabase";

export default async function WorksheetLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Promise<{ id: string }>;
}) {
  const workspace = await getActiveWorkspace();
  if (workspace.type !== "team") notFound();

  const { id } = await params;
  const { data } = await supabase
    .from("extractions")
    .select("id")
    .eq("id", id)
    .eq("workspace_id", workspace.id)
    .maybeSingle();
  if (!data) notFound();

  return children;
}
