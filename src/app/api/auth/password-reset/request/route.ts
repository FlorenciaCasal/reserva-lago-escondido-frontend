import { publicFetch } from "@/app/api/_backend";
import { signedPasswordResetClientHeaders } from "@/lib/password-reset-client-ip";

export async function POST(request: Request) {
  const body = await request.text();
  const path = "/api/auth/password-reset/request";
  try {
    const response = await publicFetch(path, {
      method: "POST", headers: { "Content-Type": "application/json", ...signedPasswordResetClientHeaders(request, path) }, body,
    });
    return new Response(null, { status: response.status, headers: { "Cache-Control": "no-store" } });
  } catch {
    return Response.json({ message: "Servicio temporalmente no disponible" },
      { status: 502, headers: { "Cache-Control": "no-store" } });
  }
}
