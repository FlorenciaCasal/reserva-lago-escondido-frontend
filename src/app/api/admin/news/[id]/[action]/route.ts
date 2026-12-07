import { forwardEditorial } from "@/app/api/_editorial";

type Context = { params: Promise<{ id: string; action: string }> };

export async function POST(req: Request, { params }: Context) {
  const { id, action } = await params;
  if (!["publish","archive","editorial-proposal"].includes(action)) return Response.json({ error: "Acción no permitida" }, { status: 400 });
  return forwardEditorial(req, `/api/admin/news/${encodeURIComponent(id)}/${encodeURIComponent(action)}`);
}
