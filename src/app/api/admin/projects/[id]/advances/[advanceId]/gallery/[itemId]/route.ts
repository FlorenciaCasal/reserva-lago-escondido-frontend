import { forwardEditorial } from "@/app/api/_editorial";

type Context = { params: Promise<{ id: string; advanceId: string; itemId: string }> };

export async function PUT(req: Request, { params }: Context) {
  const { id, advanceId, itemId } = await params;
  return forwardEditorial(req, `/api/admin/projects/${encodeURIComponent(id)}/advances/${encodeURIComponent(advanceId)}/gallery/${encodeURIComponent(itemId)}`);
}

export async function DELETE(req: Request, { params }: Context) {
  const { id, advanceId, itemId } = await params;
  return forwardEditorial(req, `/api/admin/projects/${encodeURIComponent(id)}/advances/${encodeURIComponent(advanceId)}/gallery/${encodeURIComponent(itemId)}`);
}
