export type AdminRole = "ROLE_ADMIN" | "ROLE_MANAGER" | "ROLE_EDITOR" | null;
export type UserRole = "ADMIN" | "MANAGER" | "EDITOR";

export const USER_ROLE_LABELS: Record<UserRole, string> = {
  ADMIN: "Administrador total",
  MANAGER: "Administrador limitado",
  EDITOR: "Editor de contenidos",
};

export function adminLanding(role: AdminRole): string {
  return role === "ROLE_EDITOR" ? "/admin/novedades" : "/admin";
}

export type AdminPage = "dashboard" | "users" | "calendar" | "reservations" | "home" | "preserve";

export function canViewAdminPage(role: AdminRole, page: AdminPage): boolean {
  if (page === "users") return role === "ROLE_ADMIN";
  if (page === "calendar" || page === "reservations") return role !== null;
  return role === "ROLE_ADMIN" || role === "ROLE_MANAGER";
}

export function safeLoginDestination(raw: string | null, role: AdminRole): string {
  if (role === "ROLE_EDITOR") return adminLanding(role);
  if (!raw || !raw.startsWith("/") || raw.startsWith("//") || raw.includes("\\")) return adminLanding(role);
  return raw;
}
