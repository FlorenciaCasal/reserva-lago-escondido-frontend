import { forwardEditorial } from "@/app/api/_editorial";

export async function GET(req: Request) {
  return forwardEditorial(req, `/api/admin/editorial-proposals`);
}
