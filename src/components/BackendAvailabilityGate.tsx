"use client";

import { useEffect, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import MaintenancePage from "@/components/MaintenancePage";
import { availabilityDecision, isPublicSitePath, type BackendAvailability } from "@/lib/backend-availability";

export default function BackendAvailabilityGate({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const publicSite = isPublicSitePath(pathname);
  const [unavailable, setUnavailable] = useState(false);

  useEffect(() => {
    if (!publicSite) return;
    let active = true;
    let inFlight = false;
    let timer: number | undefined;
    let wasUnavailable = false;

    async function check() {
      if (!active || inFlight) return;
      if (document.visibilityState === "hidden") {
        timer = window.setTimeout(check, 30_000);
        return;
      }

      inFlight = true;
      let availability: BackendAvailability | null = null;
      try {
        const response = await fetch("/api/backend-availability");
        if (response.ok) {
          const data = await response.json();
          if (data.availability === "healthy" || data.availability === "unavailable") {
            availability = data.availability;
          }
        }
      } catch {
        // A failed frontend probe cannot establish that the backend is down.
      }
      inFlight = false;
      if (!active) return;

      if (availability !== null) {
        const decision = availabilityDecision(wasUnavailable, availability);
        setUnavailable(decision.showMaintenance);
        if (decision.refreshContent) router.refresh();
        wasUnavailable = decision.showMaintenance;
      }
      timer = window.setTimeout(check, wasUnavailable || availability === null ? 10_000 : 30_000);
    }

    function onVisible() {
      if (document.visibilityState !== "visible") return;
      window.clearTimeout(timer);
      void check();
    }

    void check();
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      active = false;
      window.clearTimeout(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [publicSite, router]);

  return (
    <>
      {publicSite && unavailable && <MaintenancePage temporary />}
      <div className={publicSite && unavailable ? "hidden" : "contents"}>{children}</div>
    </>
  );
}
