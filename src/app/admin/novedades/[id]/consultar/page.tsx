import NewsEditForm from "@/components/admin/news/NewsEditForm";
import { getAuthInfo } from "@/lib/auth";
import { redirect } from "next/navigation";

export const metadata = { title: "Consultar novedad | Admin" };

export default async function ConsultNewsPage({ params }: { params: Promise<{ id: string }> }) {
  const { isAdmin, isAdminLimit, isEditor } = await getAuthInfo();
  if (!isAdmin && !isAdminLimit && !isEditor) redirect("/login");
  const { id } = await params;
  return <NewsEditForm newsId={id} isEditor={isEditor} readOnly />;
}
