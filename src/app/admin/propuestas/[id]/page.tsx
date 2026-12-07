import EditorialProposalReview from "@/components/admin/EditorialProposalReview";
import { getAuthInfo } from "@/lib/auth";

export default async function EditorialProposalPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { isAdmin, isAdminLimit, isEditor } = await getAuthInfo();
  if (!isAdmin && !isAdminLimit && !isEditor) return <div className="p-8 text-neutral-200">Acceso restringido.</div>;
  return <EditorialProposalReview proposalId={id} canReview={isAdmin || isAdminLimit} canWithdraw={isEditor} />;
}
