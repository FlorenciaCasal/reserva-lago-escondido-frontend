"use client";
import React from "react";
import Link from "next/link";
import { listEditorialProposals } from "@/services/editorialProposals";
import type { EditorialContentType } from "@/types/editorial";

/** Metadata lookup only: never adopts an original revision or creates a proposal. */
export function useOriginalEditorialLock(type: EditorialContentType, contentId: string | undefined, reloadKey: number) {
  const [state, setState] = React.useState<{ loading: boolean; proposalId?: string; error?: string }>({ loading: true });
  React.useEffect(() => {
    if (!contentId) { setState({ loading: false }); return; }
    let active = true;
    setState({ loading: true });
    listEditorialProposals({ status: "PENDING", type }).then((items) => {
      if (active) setState({ loading: false, proposalId: items.find((p) => p.contentId === contentId && p.contentType === type && p.status === "PENDING")?.id });
    }).catch(() => { if (active) setState({ loading: false, error: "No se pudo verificar el bloqueo editorial. Volvé a consultar los datos antes de editar." }); });
    return () => { active = false; };
  }, [type, contentId, reloadKey]);
  return { ...state, readOnly: state.loading || !!state.error || !!state.proposalId };
}
export default function OriginalEditorialLock({ loading, pending = false, proposalId, error, onReload }: { loading: boolean; pending?: boolean; proposalId?: string; error?: string; onReload: () => void }) {
  if (!loading && !pending && !proposalId && !error) return null;
  return <div role="status" className="rounded-xl border border-amber-800 bg-neutral-950 p-4 text-sm text-amber-100">{loading ? "Verificando disponibilidad editorial…" : error || "Original en consulta: tiene una propuesta editorial pendiente."}{proposalId && <Link href={`/admin/propuestas/${proposalId}`} className="ml-3 font-semibold text-primary-light underline underline-offset-2 hover:text-yellow focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-light">Consultar propuesta</Link>}{!loading && <button type="button" onClick={onReload} className="ml-3 underline">Actualizar datos</button>}</div>;
}
