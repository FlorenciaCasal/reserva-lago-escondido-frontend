import { forwardEditorial } from "@/app/api/_editorial";

type Context = { params: Promise<{ type: string; contentId: string; kind: string }> };

export async function POST(req: Request, { params }: Context) {
  const { type, contentId, kind } = await params;
  return forwardEditorial(req, `/api/admin/editorial-media/drafts/${encodeURIComponent(type)}/${encodeURIComponent(contentId)}/${encodeURIComponent(kind)}`, true);
}
