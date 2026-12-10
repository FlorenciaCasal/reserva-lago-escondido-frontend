import { publicFetch } from "@/app/api/_backend";

export async function GET() {
  try {
    const response = await publicFetch("/api/auth/password-reset/availability");
    return new Response(await response.text(), {
      status: response.status,
      headers: { "Content-Type": "application/json", "Cache-Control": "no-store" },
    });
  } catch {
    return Response.json({ enabled: false }, { headers: { "Cache-Control": "no-store" } });
  }
}
