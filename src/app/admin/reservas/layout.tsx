import { requireAdminPage } from "@/lib/require-admin-page";

export default async function ReservationsLayout({ children }: { children: React.ReactNode }) {
  await requireAdminPage("reservations");
  return children;
}
