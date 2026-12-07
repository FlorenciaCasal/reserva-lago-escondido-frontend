import { forwardEditorial } from "@/app/api/_editorial";

type Context = { params: Promise<{ id: string }> };

export async function GET(req: Request, { params }: Context) {
  const { id } = await params;
  return forwardEditorial(req, `/api/admin/projects/${encodeURIComponent(id)}`);
}

export async function PUT(req: Request, { params }: Context) {
  const { id } = await params;
  return forwardEditorial(req, `/api/admin/projects/${encodeURIComponent(id)}`);
}

export async function DELETE(req: Request, { params }: Context) {
  const { id } = await params;
  return forwardEditorial(req, `/api/admin/projects/${encodeURIComponent(id)}`);
}
