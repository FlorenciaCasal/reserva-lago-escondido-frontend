import ProjectEditForm from "@/components/admin/projects/ProjectEditForm";
import { getAuthInfo } from "@/lib/auth";
import { redirect } from "next/navigation";

export const metadata = { title: "Consultar proyecto | Admin" };

export default async function ConsultProjectPage({ params }: { params: Promise<{ id: string }> }) {
  const { isAdmin, isAdminLimit, isEditor } = await getAuthInfo();
  if (!isAdmin && !isAdminLimit && !isEditor) redirect("/login");
  const { id } = await params;
  return <ProjectEditForm projectId={id} isEditor={isEditor} readOnly />;
}
