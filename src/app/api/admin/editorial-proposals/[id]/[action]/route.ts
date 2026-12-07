import { forwardEditorial } from "@/app/api/_editorial";

type Context = { params: Promise<{ id: string; action: string }> };

export async function POST(req: Request, { params }: Context) {
  const { id, action } = await params;
  if (!["approve","discard","withdraw"].includes(action)) return Response.json({ error: "Acción no permitida" }, { status: 404 });
  return forwardEditorial(req, `/api/admin/editorial-proposals/${encodeURIComponent(id)}/${encodeURIComponent(action)}`);
}
