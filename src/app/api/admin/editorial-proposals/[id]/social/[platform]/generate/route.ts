import { forwardEditorial } from "@/app/api/_editorial";

type Context = { params: Promise<{ id: string; platform: string }> };

export async function POST(req: Request, { params }: Context) {
  const { id, platform } = await params;
  return forwardEditorial(req, `/api/admin/editorial-proposals/${encodeURIComponent(id)}/social/${encodeURIComponent(platform)}/generate`);
}
