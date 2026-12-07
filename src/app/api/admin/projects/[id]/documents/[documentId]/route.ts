import { forwardEditorial } from "@/app/api/_editorial";

type Context = { params: Promise<{ id: string; documentId: string }> };

export async function PUT(req: Request, { params }: Context) {
  const { id, documentId } = await params;
  return forwardEditorial(req, `/api/admin/projects/${encodeURIComponent(id)}/documents/${encodeURIComponent(documentId)}`);
}

export async function DELETE(req: Request, { params }: Context) {
  const { id, documentId } = await params;
  return forwardEditorial(req, `/api/admin/projects/${encodeURIComponent(id)}/documents/${encodeURIComponent(documentId)}`);
}
