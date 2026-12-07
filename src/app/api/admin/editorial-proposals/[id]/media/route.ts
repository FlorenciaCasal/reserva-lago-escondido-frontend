import { forwardEditorial } from "@/app/api/_editorial";

type Context = { params: Promise<{ id: string }> };

export async function POST(req: Request, { params }: Context) {
  const { id } = await params;
  return forwardEditorial(req, `/api/admin/editorial-proposals/${encodeURIComponent(id)}/media`);
}

export async function PUT(req: Request, { params }: Context) {
  const { id } = await params;
  return forwardEditorial(req, `/api/admin/editorial-proposals/${encodeURIComponent(id)}/media`);
}
