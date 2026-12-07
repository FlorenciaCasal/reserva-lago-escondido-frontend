"use client";

import Link from "next/link";
import React from "react";
import { listEditorialProposals } from "@/services/editorialProposals";
import type { EditorialContentType, EditorialProposal } from "@/types/editorial";
import { formatAdminDateTime } from "@/lib/admin-date-time";

function titleOf(proposal: EditorialProposal) {
  const fields = proposal.snapshot;
  return typeof fields?.title === "string" ? fields.title : "Contenido sin título";
}

export default function EditorialProposalsList({ canFilterByEditor = false }: { canFilterByEditor?: boolean }) {
  const [items, setItems] = React.useState<EditorialProposal[]>([]);
  const [type, setType] = React.useState<EditorialContentType | "ALL">("ALL");
  const [authorId, setAuthorId] = React.useState("ALL");
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState<string | null>(null);

  React.useEffect(() => {
    listEditorialProposals({ status: "PENDING" })
      .then(setItems)
      .catch((err) => setError(err instanceof Error ? err.message : "No se pudieron cargar las propuestas."))
      .finally(() => setLoading(false));
  }, []);

  const authors = [...new Map(items.filter((item) => item.createdById).map((item) => [item.createdById!, item.createdByName || "Autor no disponible"])).entries()];
  const filtered = items.filter((item) => (type === "ALL" || item.contentType === type) && (authorId === "ALL" || item.createdById === authorId));

  return (
    <div className="mx-auto max-w-7xl space-y-6 px-2 py-4 sm:px-4">
      <header>
        <p className="text-xs font-medium uppercase tracking-wide text-primary-light">Edición</p>
        <h1 className="mt-2 text-2xl font-semibold text-white sm:text-3xl">Propuestas pendientes</h1>
        <p className="mt-2 text-sm text-neutral-400">{canFilterByEditor ? "Revisá cambios sobre contenidos publicados antes de resolverlos." : "Retomá tus propuestas y guardá cambios antes de enviarlas a revisión."}</p>
      </header>
      <section className="flex flex-col gap-3 rounded-xl border border-neutral-800 bg-neutral-950 p-4 sm:flex-row sm:items-end">
        <label className="block w-full space-y-1 text-xs uppercase tracking-wide text-neutral-400 sm:max-w-xs">
          Tipo de contenido
          <select className="w-full rounded-lg border border-neutral-700 bg-neutral-900 px-3 py-2 text-sm normal-case tracking-normal text-neutral-100" value={type} onChange={(event) => setType(event.target.value as EditorialContentType | "ALL")}>
            <option value="ALL">Todos</option>
            <option value="PROJECT">Proyectos</option>
            <option value="NEWS">Novedades</option>
          </select>
        </label>
        {canFilterByEditor && <label className="block w-full space-y-1 text-xs uppercase tracking-wide text-neutral-400 sm:max-w-xs">
          Editor
          <select aria-label="Filtrar propuestas por Editor" className="w-full rounded-lg border border-neutral-700 bg-neutral-900 px-3 py-2 text-sm normal-case tracking-normal text-neutral-100" value={authorId} onChange={(event) => setAuthorId(event.target.value)}>
            <option value="ALL">Todos los editores</option>
            {authors.map(([id, name]) => <option key={id} value={id}>{name}</option>)}
          </select>
        </label>}
      </section>
      {error && <p className="rounded-lg border border-red-800 bg-red-950/40 p-4 text-sm text-red-200">{error}</p>}
      <section className="overflow-hidden rounded-xl border border-neutral-800 bg-neutral-950">
        {loading ? <p className="p-4 text-sm text-neutral-400">Cargando propuestas...</p> : filtered.length === 0 ? <p className="p-4 text-sm text-neutral-400">No hay propuestas pendientes.</p> : (
          <div className="divide-y divide-neutral-800">
            {filtered.map((proposal) => (
              <article key={proposal.id} className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <p className="text-xs uppercase tracking-wide text-primary-light">{proposal.contentType === "PROJECT" ? "Proyecto" : "Novedad"}</p>
                  <h2 className="mt-1 font-semibold text-neutral-100">{titleOf(proposal)}</h2>
                  <p className="mt-1 text-sm text-neutral-400">Editor: {proposal.createdByName || "Autor no disponible"}</p>
                  <p className="mt-1 text-xs text-neutral-300">Última modificación: {formatAdminDateTime(proposal.updatedAt)}</p>
                </div>
                <Link href={`/admin/propuestas/${proposal.id}`} className="inline-flex items-center justify-center rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-white hover:bg-primary-dark">{canFilterByEditor ? "Revisar propuesta" : "Retomar propuesta"}</Link>
              </article>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
