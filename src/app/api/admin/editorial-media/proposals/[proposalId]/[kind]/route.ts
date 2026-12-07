import { forwardEditorial } from "@/app/api/_editorial";

type Context = { params: Promise<{ proposalId: string; kind: string }> };

export async function POST(req: Request, { params }: Context) {
  const { proposalId, kind } = await params;
  return forwardEditorial(req, `/api/admin/editorial-media/proposals/${encodeURIComponent(proposalId)}/${encodeURIComponent(kind)}`, true);
}
