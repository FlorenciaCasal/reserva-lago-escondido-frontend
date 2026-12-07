"use client";

import { requireEditorialVersion } from "@/lib/editorial-http";

import React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Archive, Eye, MoreVertical, Pencil, Plus, Trash2 } from "lucide-react";
import { archiveNews, deleteNewsPermanently, listAdminNews, newsDate, newsDisplayDate, publishNews } from "@/services/news";
import { listEditorialProposals, startEditorialProposal } from "@/services/editorialProposals";
import { listingEditAction, listingMutationError, pendingProposalFor } from "@/lib/editorial-listing";
import TruncatedTitle from "@/components/admin/TruncatedTitle";
import ActionIconButton from "@/components/admin/ActionIconButton";
import { useConfirmDialog } from "@/components/admin/ConfirmDialog";
import { formatAdminDateTime } from "@/lib/admin-date-time";
import type { News, NewsStatus } from "@/types/news";
import type { EditorialProposal } from "@/types/editorial";

function statusLabel(status: NewsStatus) {
  if (status === "PUBLISHED") return "Publicado";
  if (status === "ARCHIVED") return "Archivado";
  return "Borrador";
}

function statusClass(status: NewsStatus) {
  if (status === "PUBLISHED") return "border-green-700 bg-green-900/30 text-green-300";
  if (status === "ARCHIVED") return "border-neutral-700 bg-neutral-800 text-neutral-300";
  return "border-yellow-700 bg-yellow-900/30 text-yellow-300";
}

function fmtDate(value?: string | null) {
  if (value && !/^\d{4}-\d{2}-\d{2}$/.test(value)) return formatAdminDateTime(value);
  const date = newsDate(value);
  if (!date) return "-";
  return date.toLocaleDateString("es-AR");
}

export default function NewsAdminList({ isEditor = false }: { isEditor?: boolean }) {
  const router = useRouter();
  const { confirm, dialog } = useConfirmDialog();
  const mutationRef = React.useRef(false);
  const [news, setNews] = React.useState<News[]>([]);
  const [proposals, setProposals] = React.useState<EditorialProposal[]>([]);
  const [loading, setLoading] = React.useState(true);
  const [savingId, setSavingId] = React.useState<string | null>(null);
  const [openMenuId, setOpenMenuId] = React.useState<string | null>(null);
  const [query, setQuery] = React.useState("");
  const [status, setStatus] = React.useState<NewsStatus | "ALL">("ALL");
  const [error, setError] = React.useState<string | null>(null);

  async function editNews(item: News) {
    if (mutationRef.current) return;
    const ownProposal = pendingProposalFor(proposals, "NEWS", item.id);
    const action = listingEditAction(isEditor, item.status, !!item.pendingEditorialProposal || !!ownProposal, ownProposal?.id);
    if (action === "blocked") { setError("No podés modificar esta novedad hasta que se resuelva la propuesta editorial."); return; }
    if (action === "propose" && !await confirm({ title: "Iniciar propuesta de cambios", description: "La novedad original quedará bloqueada hasta que la propuesta se apruebe, descarte o retire.", confirmLabel: "Iniciar propuesta", destructive: false })) return;
    mutationRef.current = true;
    setSavingId(item.id);
    setError(null);
    try {
      if (action === "resume" && ownProposal) {
        router.push(`/admin/propuestas/${ownProposal.id}`);
      } else if (action === "propose") {
        const proposal = await startEditorialProposal("NEWS", item.id);
        router.push(`/admin/propuestas/${proposal.id}`);
      } else if (action === "consult") {
        router.push(`/admin/novedades/${item.id}/consultar`);
      } else {
        router.push(`/admin/novedades/${item.id}/editar`);
      }
    } catch (err) {
      setError(listingMutationError(err, "novedad", "No se pudo iniciar la edición."));
    } finally {
      mutationRef.current = false;
      setSavingId(null);
    }
  }

  React.useEffect(() => {
    Promise.all([listAdminNews(), listEditorialProposals({ status: "PENDING", type: "NEWS" })])
      .then(([contents, pending]) => {
        if (contents.some((item) => typeof item.pendingEditorialProposal !== "boolean")) throw new Error("Actualizá el backend local para consultar los bloqueos editoriales.");
        setNews(contents); setProposals(pending);
      })
      .catch(() => setError("No se pudieron cargar las novedades."))
      .finally(() => setLoading(false));
  }, []);

  const filtered = news.filter((item) => {
    const q = query.trim().toLowerCase();
    const matchesQuery =
      !q ||
      item.title.toLowerCase().includes(q) ||
      item.summary.toLowerCase().includes(q) ||
      item.slug.toLowerCase().includes(q);
    const matchesStatus = status === "ALL" || item.status === status;
    return matchesQuery && matchesStatus;
  });

  async function runAction(item: News, action: "publish" | "archive") {
    if (item.pendingEditorialProposal) { setError("No podés modificar esta novedad hasta que se resuelva la propuesta editorial."); return; }
    if (action === "archive" && !window.confirm("Archivar esta novedad? No se mostrara publicamente.")) {
      return;
    }

    setSavingId(item.id);
    setError(null);

    try {
      const updated = action === "publish" ? await publishNews(item.id, { expectedRevision: requireEditorialVersion(item.editorialRevision) }) : await archiveNews(item.id, { expectedRevision: requireEditorialVersion(item.editorialRevision) });
      setNews((current) => current.map((entry) => (entry.id === updated.id ? updated : entry)));
      setOpenMenuId(null);
    } catch (err) {
      setError(listingMutationError(err, "novedad", "No se pudo actualizar la novedad."));
    } finally {
      setSavingId(null);
    }
  }

  async function deletePermanently(item: News) {
    if (item.pendingEditorialProposal) { setError("No podés modificar esta novedad hasta que se resuelva la propuesta editorial."); return; }
    const confirmed = window.confirm(
      "Eliminar definitivamente esta novedad? Esta acción no se puede deshacer y solo esta disponible para novedades archivadas."
    );
    if (!confirmed) return;

    setSavingId(item.id);
    setError(null);

    try {
      await deleteNewsPermanently(item.id, { expectedRevision: requireEditorialVersion(item.editorialRevision) });
      setNews((current) => current.filter((entry) => entry.id !== item.id));
      setOpenMenuId(null);
    } catch (err) {
      setError(listingMutationError(err, "novedad", "No se pudo eliminar la novedad."));
    } finally {
      setSavingId(null);
    }
  }

  return (
    <div className="mx-auto max-w-7xl space-y-6 px-2 py-4 sm:px-4">
      {dialog}
      <header className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-xs font-medium uppercase tracking-wide text-primary-light">
            Administración
          </p>
          <h1 className="mt-2 text-2xl font-semibold text-white sm:text-3xl">
            Novedades
          </h1>
          <p className="mt-2 text-sm text-neutral-400">
            {isEditor ? "Consultá novedades publicadas y gestioná tus borradores y propuestas de cambios." : "Gestiona publicaciones, imagen principal, galería y estado editorial."}
          </p>
        </div>
        <div className="flex flex-col gap-2 sm:flex-row">
          <Link
            href="/admin/novedades-ia"
            className="inline-flex items-center justify-center gap-2 rounded-lg bg-primary px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-primary-dark"
          >
            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
            Crear novedad con IA
          </Link>
        </div>
      </header>

      <section className="rounded-xl border border-neutral-800 bg-neutral-950 p-4">
        <div className="grid gap-3 md:grid-cols-[minmax(0,1fr)_220px]">
          <input
            className="w-full rounded-lg border border-neutral-700 bg-neutral-900 px-3 py-2 text-sm text-neutral-100 outline-none placeholder:text-neutral-500 focus:border-primary"
            placeholder="Buscar por titulo, resumen o slug..."
            value={query}
            onChange={(event) => setQuery(event.target.value)}
          />
          <select
            className="w-full rounded-lg border border-neutral-700 bg-neutral-900 px-3 py-2 text-sm text-neutral-100 outline-none focus:border-primary"
            value={status}
            onChange={(event) => setStatus(event.target.value as NewsStatus | "ALL")}
          >
            <option value="ALL">Todos los estados</option>
            <option value="PUBLISHED">Publicadas</option>
            <option value="DRAFT">Borradores</option>
            <option value="ARCHIVED">Archivadas</option>
          </select>
        </div>
      </section>

      {error && <button type="button" disabled={savingId !== null} className="rounded-lg border border-amber-800 px-3 py-2 text-sm text-amber-100" onClick={async () => {
        if (mutationRef.current) return;
        mutationRef.current = true; setLoading(true);
        try {
          const [contents, pending] = await Promise.all([listAdminNews(), listEditorialProposals({ status: "PENDING", type: "NEWS" })]);
          if (contents.some((item) => typeof item.pendingEditorialProposal !== "boolean")) throw new Error("Actualizá el backend local para consultar los bloqueos editoriales.");
          setNews(contents); setProposals(pending); setError(null);
        }
        catch (error) { setError(listingMutationError(error, "novedad", "No se pudo actualizar el listado.")); }
        finally { mutationRef.current = false; setLoading(false); }
      }}>Actualizar listado</button>}
      {error && (
        <div className="fixed left-1/2 top-16 z-50 w-fit max-w-[calc(100%-2rem)] -translate-x-1/2 rounded-xl border border-red-800 bg-red-950/95 p-4 text-sm text-red-200 shadow-2xl shadow-black/40 backdrop-blur-md sm:top-4 sm:max-w-3xl">
          {error}
        </div>
      )}

      <section className="overflow-hidden rounded-xl border border-neutral-800 bg-neutral-950">
        {loading ? (
          <p className="p-4 text-sm text-neutral-400">Cargando novedades...</p>
        ) : filtered.length === 0 ? (
          <p className="p-4 text-sm text-neutral-400">No hay novedades para mostrar.</p>
        ) : (
          <>
          <div className="divide-y divide-neutral-800 md:hidden">
            {filtered.map((item) => {
              const busy = savingId === item.id;
              const menuOpen = openMenuId === item.id;
              const pending = pendingProposalFor(proposals, "NEWS", item.id);
              const locked = !!item.pendingEditorialProposal || !!pending;
              const editAction = listingEditAction(isEditor, item.status, locked, pending?.id);
              return (
                <article key={item.id} className="relative p-3">
                  <div className="flex min-w-0 gap-3 pr-11">
                    {item.imageUrl ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={item.imageUrl} alt={item.title} className="h-14 w-14 shrink-0 rounded-md object-cover" />
                    ) : (
                      <div className="h-14 w-14 shrink-0 rounded-md bg-neutral-800" />
                    )}
                    <div className="min-w-0 flex-1">
                      <Link href={`/admin/novedades/${item.id}/consultar`} className="block min-w-0 text-neutral-100 transition hover:text-primary-light hover:underline focus-visible:underline"><TruncatedTitle className="font-semibold">{item.title}</TruncatedTitle></Link>
                      {locked && <p className="mt-1 text-xs font-medium text-amber-200">Propuesta editorial pendiente</p>}
                      {pending && <Link href={`/admin/propuestas/${pending.id}`} className="text-xs font-semibold text-primary-light underline underline-offset-2 hover:text-yellow focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-light">Ver propuesta</Link>}
                      <p className="mt-1 max-h-[36px] overflow-hidden text-xs leading-[18px] text-neutral-400 [display:-webkit-box] [-webkit-box-orient:vertical] [-webkit-line-clamp:2]">
                        {item.summary}
                      </p>
                      <div className="mt-3 flex flex-wrap items-center gap-2 text-xs text-neutral-400">
                        <span className={`rounded-full border px-2 py-1 ${statusClass(item.status)}`}>
                          {statusLabel(item.status)}
                        </span>
                        <span>Fecha: {fmtDate(newsDisplayDate(item))}</span>
                      </div>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setOpenMenuId(menuOpen ? null : item.id)}
                    className="absolute right-3 top-3 inline-flex h-8 w-8 items-center justify-center rounded-lg border border-neutral-700 text-neutral-200 hover:bg-neutral-800"
                    aria-label="Abrir acciones"
                    title="Abrir acciones"
                    aria-expanded={menuOpen}
                  >
                    <MoreVertical className="h-4 w-4" aria-hidden="true" />
                  </button>
                  {menuOpen && (
                    <div className="absolute right-3 top-12 z-20 w-56 overflow-hidden rounded-lg border border-neutral-700 bg-neutral-950 shadow-2xl shadow-black/50">
                      <button type="button" disabled={busy || editAction === "blocked"} onClick={() => editNews(item)} className="block w-full px-3 py-2 text-left text-sm text-neutral-100 hover:bg-neutral-800 disabled:cursor-not-allowed disabled:opacity-40">
                        {editAction === "propose" ? "Proponer cambios" : editAction === "resume" ? "Retomar propuesta" : editAction === "consult" ? "Consultar" : "Editar"}
                      </button>
                      {editAction === "blocked" && <p className="px-3 pb-2 text-xs text-amber-200">Propuesta editorial pendiente.</p>}
                      {!isEditor && <>
                      <button
                        type="button"
                        disabled={busy || locked || item.status === "PUBLISHED"}
                        onClick={() => runAction(item, "publish")}
                        className="block w-full px-3 py-2 text-left text-sm text-neutral-100 hover:bg-neutral-800 disabled:cursor-not-allowed disabled:opacity-40"
                      >
                        Publicar
                      </button>
                      <button
                        type="button"
                        disabled={busy || locked || item.status === "ARCHIVED"}
                        onClick={() => runAction(item, "archive")}
                        className="block w-full px-3 py-2 text-left text-sm text-red-200 hover:bg-red-950/50 disabled:cursor-not-allowed disabled:opacity-40"
                      >
                        Archivar
                      </button>
                      {item.status === "ARCHIVED" && (
                        <button
                          type="button"
                          disabled={busy || locked}
                          onClick={() => deletePermanently(item)}
                          className="block w-full px-3 py-2 text-left text-sm font-semibold text-red-100 hover:bg-red-950/70 disabled:cursor-not-allowed disabled:opacity-40"
                        >
                          Eliminar definitivamente
                        </button>
                      )}</>}
                    </div>
                  )}
                </article>
              );
            })}
          </div>
          <div className="hidden w-full overflow-x-auto md:block">
            <table className="w-full min-w-[700px] table-fixed text-left text-sm">
              <thead className="border-b border-neutral-800 bg-neutral-900 text-neutral-400">
                <tr>
                  <th className="w-[44%] px-3 py-3 sm:px-4">Novedad</th>
                  <th className="w-[16%] px-3 py-3 sm:px-4">Estado</th>
                  <th className="w-[14%] px-3 py-3 sm:px-4">Fecha</th>
                  <th className="w-[18%] px-3 py-3 text-right sm:px-4">Acciones</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((item) => {
                  const busy = savingId === item.id;
                  const pending = pendingProposalFor(proposals, "NEWS", item.id);
                  const locked = !!item.pendingEditorialProposal || !!pending;
                  const editAction = listingEditAction(isEditor, item.status, locked, pending?.id);
                  return (
                    <tr key={item.id} className="border-b border-neutral-800 last:border-0">
                      <td className="px-3 py-3 sm:px-4">
                        <div className="flex min-w-0 items-center gap-2 sm:gap-3">
                          {item.imageUrl ? (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img src={item.imageUrl} alt={item.title} className="h-12 w-12 shrink-0 rounded-md object-cover" />
                          ) : (
                            <div className="h-12 w-12 shrink-0 rounded-md bg-neutral-800" />
                          )}
                          <div className="min-w-0">
                            <Link href={`/admin/novedades/${item.id}/consultar`} className="block min-w-0 text-neutral-100 transition hover:text-primary-light hover:underline focus-visible:underline"><TruncatedTitle className="font-semibold">{item.title}</TruncatedTitle></Link>
                            {locked && <p className="mt-1 text-xs font-medium text-amber-200">Propuesta editorial pendiente</p>}
                            {pending && <Link href={`/admin/propuestas/${pending.id}`} className="text-xs font-semibold text-primary-light underline underline-offset-2 hover:text-yellow focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-light">Ver propuesta</Link>}
                            <p className="max-h-9 overflow-hidden text-xs leading-[18px] text-neutral-400 [display:-webkit-box] [-webkit-box-orient:vertical] [-webkit-line-clamp:2]">{item.summary}</p>
                          </div>
                        </div>
                      </td>
                      <td className="px-3 py-3 sm:px-4">
                        <span className={`rounded-full border px-2 py-1 text-xs ${statusClass(item.status)}`}>
                          {statusLabel(item.status)}
                        </span>
                      </td>
                      <td className="px-3 py-3 text-neutral-300 sm:px-4">{fmtDate(newsDisplayDate(item))}</td>
                      <td className="px-3 py-3 sm:px-4">
                        <div className="flex justify-end gap-1.5 sm:gap-2">
                          <ActionIconButton disabled={busy || editAction === "blocked"} disabledReason={editAction === "blocked" ? "Propuesta editorial pendiente" : undefined} onClick={() => editNews(item)} className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-neutral-700 text-neutral-200 hover:bg-neutral-800 disabled:cursor-not-allowed disabled:opacity-40" label={editAction === "propose" ? "Proponer cambios" : editAction === "resume" ? "Retomar propuesta" : editAction === "consult" ? "Consultar" : "Editar"}>
                            <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                          </ActionIconButton>
                          {!isEditor && <>
                          <ActionIconButton
                            disabled={busy || locked || item.status === "PUBLISHED"}
                            disabledReason={locked ? "Propuesta editorial pendiente" : item.status === "PUBLISHED" ? "Novedad ya publicada" : undefined}
                            onClick={() => runAction(item, "publish")}
                            className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-neutral-700 text-neutral-200 hover:bg-neutral-800 disabled:opacity-40"
                            label="Publicar"
                          >
                            <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                          </ActionIconButton>
                          <ActionIconButton
                            disabled={busy || locked || item.status === "ARCHIVED"}
                            disabledReason={locked ? "Propuesta editorial pendiente" : item.status === "ARCHIVED" ? "Novedad ya archivada" : undefined}
                            onClick={() => runAction(item, "archive")}
                            className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-red-900/70 text-red-200 hover:bg-red-950/50 disabled:opacity-40"
                            label="Archivar"
                          >
                            <Archive className="h-3.5 w-3.5" aria-hidden="true" />
                          </ActionIconButton>
                          {item.status === "ARCHIVED" && (
                            <ActionIconButton
                              disabled={busy || locked}
                              disabledReason={locked ? "Propuesta editorial pendiente" : undefined}
                              onClick={() => deletePermanently(item)}
                              className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-red-600 bg-red-950/40 text-red-100 hover:bg-red-900/60 disabled:opacity-40"
                              label="Eliminar definitivamente"
                            >
                              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                            </ActionIconButton>
                          )}</>}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          </>
        )}
      </section>
    </div>
  );
}
