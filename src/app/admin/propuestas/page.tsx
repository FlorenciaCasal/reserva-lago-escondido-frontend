import EditorialProposalsList from "@/components/admin/EditorialProposalsList";
import { getAuthInfo } from "@/lib/auth";

export const metadata = { title: "Propuestas | Admin" };

export default async function EditorialProposalsPage() {
  const { isAdmin, isAdminLimit, isEditor } = await getAuthInfo();
  if (!isAdmin && !isAdminLimit && !isEditor) return <div className="p-8 text-neutral-200">Acceso restringido.</div>;
  return <EditorialProposalsList canFilterByEditor={isAdmin || isAdminLimit} />;
}
