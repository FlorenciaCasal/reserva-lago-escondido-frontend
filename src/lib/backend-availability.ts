export type BackendAvailability = "healthy" | "unavailable" | "unknown";

export function classifyHealthResponse(status: number): BackendAvailability {
  if (status === 200) return "healthy";
  if (status >= 500 && status <= 599) return "unavailable";
  return "unknown";
}

export async function probeBackendHealth(
  url: string,
  fetcher: typeof fetch = fetch,
): Promise<BackendAvailability> {
  try {
    const response = await fetcher(`${url}/actuator/health`, {
      cache: "no-store",
      signal: AbortSignal.timeout(2000),
    });
    const status = classifyHealthResponse(response.status);
    if (status !== "healthy") return status;
    const body = await response.json().catch(() => null);
    return body?.status === "UP" ? "healthy" : "unknown";
  } catch {
    return "unavailable";
  }
}

export async function confirmBackendAvailability(
  url: string,
  fetcher: typeof fetch = fetch,
  pause: (ms: number) => Promise<void> = (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
): Promise<BackendAvailability> {
  const first = await probeBackendHealth(url, fetcher);
  if (first !== "unavailable") return first;

  await pause(200);
  const second = await probeBackendHealth(url, fetcher);
  return second === "unavailable" ? "unavailable" : second;
}

export function isPublicSitePath(pathname: string): boolean {
  return !pathname.startsWith("/admin") && pathname !== "/login" && !pathname.startsWith("/recuperar-contrasena");
}

export function availabilityDecision(previouslyUnavailable: boolean, result: BackendAvailability) {
  const showMaintenance = result === "unavailable";
  return {
    showMaintenance,
    refreshContent: previouslyUnavailable && !showMaintenance,
  };
}
