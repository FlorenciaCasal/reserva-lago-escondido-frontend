import { forwardEditorial } from "@/app/api/_editorial";

type Context = { params: Promise<{ id: string; imageId: string }> };

export async function PUT(req: Request, { params }: Context) {
  const { id, imageId } = await params;
  return forwardEditorial(req, `/api/admin/news/${encodeURIComponent(id)}/images/${encodeURIComponent(imageId)}`);
}

export async function DELETE(req: Request, { params }: Context) {
  const { id, imageId } = await params;
  return forwardEditorial(req, `/api/admin/news/${encodeURIComponent(id)}/images/${encodeURIComponent(imageId)}`);
}
