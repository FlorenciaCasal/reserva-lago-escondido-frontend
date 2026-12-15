import { NextResponse } from "next/server";
import { confirmBackendAvailability } from "@/lib/backend-availability";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  const backend = (process.env.NEXT_PUBLIC_API_URL || "http://localhost:8080").replace(/\/$/, "");
  const availability = await confirmBackendAvailability(backend);
  return NextResponse.json(
    { availability },
    { headers: { "Cache-Control": "public, max-age=0, s-maxage=10" } },
  );
}
