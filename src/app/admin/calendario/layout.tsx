import { requireAdminPage } from "@/lib/require-admin-page";

export default async function CalendarLayout({ children }: { children: React.ReactNode }) {
  await requireAdminPage("calendar");
  return children;
}
