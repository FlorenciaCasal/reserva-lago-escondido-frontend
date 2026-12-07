import { forwardEditorial } from "@/app/api/_editorial";

export async function GET(req: Request) {
  return forwardEditorial(req, `/api/admin/projects`);
}

export async function POST(req: Request) {
  return forwardEditorial(req, `/api/admin/projects`);
}
