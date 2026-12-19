import { backendFetch } from "@/app/api/_backend";

export async function POST() {
  const resp = await backendFetch("/api/admin/home/hero-placeholder", { method: "POST", cache: "no-store" });
  return new Response(await resp.text(), {
    status: resp.status,
    headers: { "content-type": resp.headers.get("content-type") ?? "application/json" },
  });
}
