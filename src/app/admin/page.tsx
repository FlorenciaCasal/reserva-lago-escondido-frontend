import AdminDashboard from "@/components/admin/AdminDashboard";
import { requireAdminPage } from "@/lib/require-admin-page";

export default async function AdminPage() {
  await requireAdminPage("dashboard");
  return <AdminDashboard />;
}
