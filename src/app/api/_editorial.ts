import { cookies } from "next/headers";
import { backendFetch } from "@/app/api/_backend";
import { editorialProxyResponse } from "@/app/api/_editorial-response";

export async function forwardEditorial(req: Request, path: string, multipart = false) {
  if (!(await cookies()).get("auth_token")?.value) return Response.json({ error: "No autenticado" }, { status: 401 });
  const body = ["GET", "HEAD", "DELETE"].includes(req.method) ? undefined
    : multipart ? await req.formData() : await req.text();
  const response = await backendFetch(`${path}${new URL(req.url).search}`, { method: req.method, body });
  return editorialProxyResponse(response);
}
