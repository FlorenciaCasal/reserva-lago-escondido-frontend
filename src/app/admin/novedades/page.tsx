import NewsAdminList from "@/components/admin/news/NewsAdminList";
import { getAuthInfo } from "@/lib/auth";

export default async function AdminNewsPage() {
  const { isEditor } = await getAuthInfo();
  return <NewsAdminList isEditor={isEditor} />;
}
