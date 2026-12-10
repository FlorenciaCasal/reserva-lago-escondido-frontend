import { publicFetch } from "@/app/api/_backend";
import { NextResponse } from "next/server";
import { signedPasswordResetClientHeaders } from "@/lib/password-reset-client-ip";

export async function POST(request: Request) {
  const body = await request.text();
  const path = "/api/auth/password-reset/confirm";
  try {
    const response = await publicFetch(path, {
      method: "POST", headers: { "Content-Type": "application/json", ...signedPasswordResetClientHeaders(request, path) }, body,
    });
    if (!response.ok) return new Response(null, {
      status: response.status, headers: { "Cache-Control": "no-store" },
    });
    const result = new NextResponse(null, { status: 204, headers: { "Cache-Control": "no-store" } });
    result.cookies.set("auth_token", "", { httpOnly: true, path: "/", maxAge: 0 });
    return result;
  } catch {
    return Response.json({ message: "Servicio temporalmente no disponible" },
      { status: 502, headers: { "Cache-Control": "no-store" } });
  }
}
