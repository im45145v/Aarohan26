import { notFound } from "next/navigation";
import { can } from "@/lib/authz";
import { currentUser } from "@/server/current-user";
import { getAdminConfig } from "@/server/staff-config";
import { ConfigEditor, type AdminConfig } from "@/components/staff/config-editor";

export const dynamic = "force-dynamic";
export const metadata = { title: "Fest configuration" };

export default async function AdminConfigPage() {
  const user = await currentUser();
  if (!user || !can(user, "event:edit-config")) notFound();
  const config = await getAdminConfig(user) as AdminConfig;
  return (
    <section>
      <h2 className="text-xl font-bold">Fest configuration</h2>
      <p className="text-muted mt-1 text-sm">
        Admin-only configuration for colleges, sports, venues, events and fest settings. Event values are validated on the server; registration counts cannot be edited here.
      </p>
      <ConfigEditor initial={config} />
    </section>
  );
}
