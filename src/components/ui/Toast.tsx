"use client";
import React from "react";

export type ToastKind = "info" | "success" | "error" | "warning";
type ToastItem = { id: number; msg: string; ttl: number; kind: ToastKind };

export const toastAppearance: Record<ToastKind, string> = {
    info: "border-neutral-500 bg-neutral-900 text-white",
    success: "border-emerald-500 bg-emerald-950 text-emerald-50",
    error: "border-red-500 bg-red-950 text-red-50",
    warning: "border-amber-500 bg-amber-950 text-amber-50",
};

const ToastCtx = React.createContext<(msg: string, ttlMs?: number, kind?: ToastKind) => void>(() => { });

export function ToastProvider({ children }: { children: React.ReactNode }) {
    const [toasts, setToasts] = React.useState<ToastItem[]>([]);

    const push = React.useCallback((msg: string, ttlMs = 3200, kind: ToastKind = "info") => {
        const id = Math.random();
        //     setToasts((t) => [...t, { id, msg, ttl: Date.now() + ttlMs }]);
        //     setTimeout(() => setToasts((t) => t.filter(x => x.id !== id)), ttlMs);
        // }, []);
        setToasts((current) => {
            // ❗ evita duplicados
            const alreadyVisible = current.some(t => t.msg === msg && t.kind === kind);
            if (alreadyVisible) return current;

            return [...current, { id, msg, ttl: Date.now() + ttlMs, kind }];
        });

        setTimeout(() => {
            setToasts((t) => t.filter(x => x.id !== id));
        }, ttlMs);
    }, []);

    return (
        <ToastCtx.Provider value={push}>
            {children}
            {/* container */}
            {/* <div className="fixed inset-x-0 top-3 z-[9999] flex justify-center pointer-events-none"> */}
            {/* <div className="fixed inset-x-0 top-1/3 -translate-y-1/2 lg:top-7 z-[9999] flex justify-center pointer-events-none"> */}
            <div
                className="fixed inset-x-0 top-20 bottom-auto translate-y-0 z-[9999] flex justify-center pointer-events-none" >
                <div className="w-full max-w-md px-3 space-y-2">
                    {toasts.map(t => (
                        <div key={t.id} role={t.kind === "error" ? "alert" : "status"}
                            className={`pointer-events-auto rounded-lg border px-4 py-2 shadow-lg animate-in fade-in slide-in-from-top-2 ${toastAppearance[t.kind]}`}>
                            {t.msg}
                        </div>
                    ))}
                </div>
            </div>
        </ToastCtx.Provider>
    );
}

export function useToast() {
    return React.useContext(ToastCtx);
}
