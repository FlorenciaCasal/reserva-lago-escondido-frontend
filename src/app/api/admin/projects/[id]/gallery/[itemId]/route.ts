import { forwardEditorial } from "@/app/api/_editorial";

type Context = { params: Promise<{ id: string; itemId: string }> };

export async function PUT(req: Request, { params }: Context) {
  const { id, itemId } = await params;
  return forwardEditorial(req, `/api/admin/projects/${encodeURIComponent(id)}/gallery/${encodeURIComponent(itemId)}`);
}

export async function DELETE(req: Request, { params }: Context) {
  const { id, itemId } = await params;
  return forwardEditorial(req, `/api/admin/projects/${encodeURIComponent(id)}/gallery/${encodeURIComponent(itemId)}`);
}
