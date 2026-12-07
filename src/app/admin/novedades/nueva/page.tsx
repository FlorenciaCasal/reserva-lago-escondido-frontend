import NewsEditForm from "@/components/admin/news/NewsEditForm";
import { getAuthInfo } from "@/lib/auth";

export default async function CreateNewsPage() {
  const { isAdmin, isAdminLimit, isEditor } = await getAuthInfo();

  return <NewsEditForm isAdmin={isAdmin} isManager={isAdminLimit} isEditor={isEditor} />;
}
