import NewsEditForm from "@/components/admin/news/NewsEditForm";
import { getAuthInfo } from "@/lib/auth";

type Props = {
  params: Promise<{ id: string }>;
};

export default async function EditNewsPage({ params }: Props) {
  const { id } = await params;
  const { isAdmin, isAdminLimit, isEditor } = await getAuthInfo();
  if (!isAdmin && !isAdminLimit && !isEditor) return <div className="p-8 text-neutral-200">Acceso restringido.</div>;
  return <NewsEditForm newsId={id} isEditor={isEditor} />;
}
