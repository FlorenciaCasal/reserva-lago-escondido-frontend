import { forwardEditorial } from "@/app/api/_editorial";

type Context = { params: Promise<{ id: string; advanceId: string }> };

export async function GET(req: Request, { params }: Context) {
  const { id, advanceId } = await params;
  return forwardEditorial(req, `/api/admin/projects/${encodeURIComponent(id)}/advances/${encodeURIComponent(advanceId)}/gallery`);
}

export async function POST(req: Request, { params }: Context) {
  const { id, advanceId } = await params;
  return forwardEditorial(req, `/api/admin/projects/${encodeURIComponent(id)}/advances/${encodeURIComponent(advanceId)}/gallery`);
}
