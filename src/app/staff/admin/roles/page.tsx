import { notFound } from "next/navigation";
import { can } from "@/lib/authz";
import { RoleManager } from "@/components/staff/role-manager";
import { currentUser } from "@/server/current-user";
import { listStaffUsers } from "@/server/staff";

export default async function AdminRolesPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string }>;
}) {
  const user = await currentUser();
  if (!user || !can(user, "role:assign")) notFound();
  const { q = "" } = await searchParams;
  const initial = await listStaffUsers(user, { q });
  return (
    <section>
      <h2 className="text-xl font-bold">Role assignments</h2>
      <p className="text-muted mt-1 text-sm">Find an account and grant only the staff scope it needs. The last active admin cannot be revoked.</p>
      <div className="mt-5">
        <RoleManager initial={initial} />
      </div>
    </section>
  );
}
