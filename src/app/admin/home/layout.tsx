import { requireAdminPage } from "@/lib/require-admin-page";

export default async function HomeLayout({ children }: { children: React.ReactNode }) {
  await requireAdminPage("home");
  return children;
}
