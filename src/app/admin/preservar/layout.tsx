import { requireAdminPage } from "@/lib/require-admin-page";

export default async function PreserveLayout({ children }: { children: React.ReactNode }) {
  await requireAdminPage("preserve");
  return children;
}
