import { cookies } from "next/headers";
import { publicFetch } from "@/app/api/_backend";
import { NextResponse } from "next/server";

export async function GET() {
  const token = (await cookies()).get("auth_token")?.value;
  if (!token) return NextResponse.json({ active: false }, { status: 401, headers: { "Cache-Control": "no-store" } });
  try {
    const backend = await publicFetch("/api/auth/session", { headers: { Authorization: `Bearer ${token}` } });
    if (backend.status === 401) {
      const response = NextResponse.json({ active: false }, { status: 401, headers: { "Cache-Control": "no-store" } });
      response.cookies.set("auth_token", "", { httpOnly: true, path: "/", maxAge: 0 });
      return response;
    }
    return NextResponse.json({ active: backend.ok }, {
      status: backend.ok ? 200 : backend.status, headers: { "Cache-Control": "no-store" },
    });
  } catch {
    return NextResponse.json({ active: null }, { status: 502, headers: { "Cache-Control": "no-store" } });
  }
}
