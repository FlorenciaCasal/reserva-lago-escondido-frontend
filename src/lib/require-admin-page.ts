import { redirect } from "next/navigation";
import { getAuthInfo } from "@/lib/auth";
import { adminLanding, canViewAdminPage, type AdminPage } from "@/lib/admin-access";

export async function requireAdminPage(page: AdminPage) {
  const { role } = await getAuthInfo();
  if (canViewAdminPage(role, page)) return;
  if (!role) redirect("/login");
  redirect(`${adminLanding(role)}?acceso=restringido`);
}
