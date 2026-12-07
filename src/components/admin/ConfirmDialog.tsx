"use client";

import React from "react";

type Request = { title: string; description: string; confirmLabel: string; destructive: boolean; resolve: (value: boolean) => void };

export function useConfirmDialog() {
  const [request, setRequest] = React.useState<Request | null>(null);
  const requestRef = React.useRef<Request | null>(null);
  const confirm = React.useCallback((options: Omit<Request, "resolve">) => new Promise<boolean>((resolve) => {
    if (requestRef.current) { resolve(false); return; }
    const next = { ...options, resolve };
    requestRef.current = next;
    setRequest(next);
  }), []);
  const close = (accepted: boolean) => {
    requestRef.current?.resolve(accepted);
    requestRef.current = null;
    setRequest(null);
  };
  React.useEffect(() => () => { requestRef.current?.resolve(false); requestRef.current = null; }, []);
  const dialog = request && <div className="fixed inset-0 z-[9998] flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm" onMouseDown={(event) => { if (event.target === event.currentTarget) close(false); }}>
    <div role="dialog" aria-modal="true" aria-labelledby="editorial-confirm-title" aria-describedby="editorial-confirm-description" onKeyDown={(event) => { if (event.key === "Escape") close(false); }} className="w-full max-w-md space-y-4 rounded-xl border border-neutral-700 bg-neutral-900 p-6 text-neutral-100 shadow-2xl">
      <h2 id="editorial-confirm-title" className="text-lg font-semibold">{request.title}</h2>
      <p id="editorial-confirm-description" className="text-sm leading-6 text-neutral-300">{request.description}</p>
      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <button type="button" autoFocus onClick={() => close(false)} className="rounded-lg border border-neutral-700 px-4 py-2 text-sm font-semibold hover:bg-neutral-800">Cancelar</button>
        <button type="button" onClick={() => close(true)} className={`rounded-lg px-4 py-2 text-sm font-semibold text-white ${request.destructive ? "bg-red-800 hover:bg-red-700" : "bg-primary hover:bg-primary-dark"}`}>{request.confirmLabel}</button>
      </div>
    </div>
  </div>;
  return { confirm, dialog };
}
