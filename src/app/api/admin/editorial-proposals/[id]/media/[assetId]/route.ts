import { forwardEditorial } from "@/app/api/_editorial";

type Context = { params: Promise<{ id: string; assetId: string }> };

export async function DELETE(req: Request, { params }: Context) {
  const { id, assetId } = await params;
  return forwardEditorial(req, `/api/admin/editorial-proposals/${encodeURIComponent(id)}/media/${encodeURIComponent(assetId)}`);
}
