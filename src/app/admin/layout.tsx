import type { Metadata } from "next";
import { getAuthInfo } from "@/lib/auth";
import AdminSidebarClient from "@/components/AdminSidebarClient";
import SessionStatusGuard from "@/components/admin/SessionStatusGuard";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";

export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  robots: {
    index: false,
    follow: false,
  },
};

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const token = (await cookies()).get("auth_token")?.value;
  if (token) {
    let invalid = false;
    try {
      const response = await fetch(`${process.env.NEXT_PUBLIC_API_URL || "http://localhost:8080"}/api/auth/session`, {
        headers: { Authorization: `Bearer ${token}` }, cache: "no-store", signal: AbortSignal.timeout(3000),
      });
      invalid = response.status === 401;
    } catch {
      // Una interrupción de red no invalida la sesión. Next usa el token existente.
    }
    if (invalid) redirect("/login?session=expired");
  }
  const { isAdmin, isAdminLimit, isEditor } = await getAuthInfo(); // SERVER SIDE ✔
  return (
    <AdminSidebarClient isAdmin={isAdmin} isAdminLimit={isAdminLimit} isEditor={isEditor}>
      <SessionStatusGuard>{children}</SessionStatusGuard>
    </AdminSidebarClient>
  );
}
