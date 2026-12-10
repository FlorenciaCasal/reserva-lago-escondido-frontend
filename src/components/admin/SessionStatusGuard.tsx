"use client";

import { useEffect, type ReactNode } from "react";

export default function SessionStatusGuard({ children }: { children: ReactNode }) {
  useEffect(() => {
    let active = true;
    async function check() {
      try {
        const response = await fetch("/api/auth/session", { cache: "no-store" });
        if (active && response.status === 401) window.location.assign("/login?session=expired");
      } catch { /* Un fallo de red no invalida una sesión existente. */ }
    }
    function onFocus() { if (document.visibilityState === "visible") void check(); }
    void check();
    window.addEventListener("focus", onFocus);
    document.addEventListener("visibilitychange", onFocus);
    const timer = window.setInterval(check, 60_000);
    return () => {
      active = false;
      window.clearInterval(timer);
      window.removeEventListener("focus", onFocus);
      document.removeEventListener("visibilitychange", onFocus);
    };
  }, []);
  return children;
}
