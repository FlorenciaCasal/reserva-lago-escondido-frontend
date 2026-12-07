import { forwardEditorial } from "@/app/api/_editorial";

type Context = { params: Promise<{ id: string }> };

export async function GET(req: Request, { params }: Context) {
  const { id } = await params;
  return forwardEditorial(req, `/api/admin/projects/${encodeURIComponent(id)}/documents`);
}

export async function POST(req: Request, { params }: Context) {
  const { id } = await params;
  return forwardEditorial(req, `/api/admin/projects/${encodeURIComponent(id)}/documents`);
}
