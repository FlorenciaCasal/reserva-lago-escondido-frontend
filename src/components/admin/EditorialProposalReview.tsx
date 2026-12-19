"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import React from "react";
import { useToast, type ToastKind } from "@/components/ui/Toast";
import { useConfirmDialog } from "@/components/admin/ConfirmDialog";
import { formatAdminDateTime } from "@/lib/admin-date-time";
import { proposalStatusLabel, validProposalText } from "@/lib/editorial-review-ui";
import { approveEditorialProposal, discardEditorialProposal, getEditorialProposal, updateEditorialProposal, withdrawEditorialProposal } from "@/services/editorialProposals";
import type { EditorialProposal } from "@/types/editorial";
import { proposalTextUpdate } from "@/lib/editorial-contracts";
import { EditorialHttpError, editorialErrorMessage } from "@/lib/editorial-http";
import { EditorialVersionProvider, useEditingCoordinator, useEditorialVersion } from "@/components/admin/EditorialVersionContext";
import EditorialReloadNotice from "@/components/admin/EditorialReloadNotice";
import { EditorialProposalAccess } from "@/components/admin/EditorialManagersContext";
import type { ProposalAccess } from "@/lib/editorial-managers";
import { EditorialManagers } from "@/lib/editorial-managers";
import EditorialMainMedia from "@/components/admin/media/EditorialMainMedia";
import MainMediaGuidance from "@/components/admin/media/MainMediaGuidance";
import ProjectGalleryManager from "@/components/admin/projects/ProjectGalleryManager";
import ProjectDocumentsManager from "@/components/admin/projects/ProjectDocumentsManager";
import ProjectAdvancesManager from "@/components/admin/projects/ProjectAdvancesManager";
import NewsGalleryManager from "@/components/admin/news/NewsGalleryManager";
import { getAdminProject, listAdminProjectAdvances, listAdminProjectImages } from "@/services/projects";
import { getAdminNews } from "@/services/news";
import { proposalChangedSections } from "@/lib/editorial-changes";
import NewsSocialManager from "@/components/admin/news/NewsSocialManager";
import { listNewsSocialContents } from "@/services/news";
import type { NewsSocialContent } from "@/types/news";
import { hasUnsavedProposalText, proposalTextState, shouldWarnOnProposalExit } from "@/lib/proposal-text-state";
import { ProposalPendingChangesProvider } from "@/components/admin/ProposalPendingChanges";
import type { Project, ProjectAdvance, ProjectImage } from "@/types/project";
import type { News } from "@/types/news";

type Props = { proposalId: string; canReview: boolean; canWithdraw: boolean };
const inputClass = "mt-1 w-full rounded-lg border border-neutral-700 bg-neutral-900 px-3 py-2 text-sm normal-case tracking-normal text-neutral-100 outline-none focus:border-primary disabled:opacity-90";

export default function EditorialProposalReview(props: Props) {
  const [proposal, setProposal] = React.useState<EditorialProposal | null>(null);
  const [message, setMessage] = React.useState<string | null>(null);
  const [restricted, setRestricted] = React.useState(false);
  React.useEffect(() => {
    let active = true;
    setProposal(null); setMessage(null); setRestricted(false);
    getEditorialProposal(props.proposalId).then((value) => { if (active) setProposal(value); })
      .catch((error) => {
        if (!active) return;
        if (error instanceof EditorialHttpError && (error.status === 403 || error.status === 404)) setRestricted(true);
        else setMessage(editorialErrorMessage(error, "No se pudo cargar la propuesta."));
      });
    return () => { active = false; };
  }, [props.proposalId]);
  if (restricted) return <div className="mx-auto max-w-3xl px-4 py-8"><section className="space-y-4 rounded-xl border border-amber-800 bg-neutral-950 p-6 text-neutral-200"><h1 className="text-xl font-semibold text-white">Propuesta no disponible</h1><p>No tenés permiso para consultar esta propuesta o ya no está disponible.</p><Link href="/admin/propuestas" className="inline-flex rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-white">Volver al listado de propuestas</Link></section></div>;
  if (!proposal || proposal.id !== props.proposalId) return <div className="mx-auto max-w-4xl px-4 py-8 text-neutral-300">{message || "Cargando propuesta..."}</div>;
  return <ProposalEditor key={proposal.id} initialProposal={proposal} canReview={props.canReview} canWithdraw={props.canWithdraw} />;
}

function ProposalEditor({ initialProposal, canReview, canWithdraw }: { initialProposal: EditorialProposal; canReview: boolean; canWithdraw: boolean }) {
  const router = useRouter();
  const toast = useToast();
  const { confirm, dialog } = useConfirmDialog();
  const [proposal, setProposal] = React.useState(initialProposal);
  const proposalRef = React.useRef(proposal);
  const [reloadKey, setReloadKey] = React.useState(0);
  const access = React.useMemo<ProposalAccess>(() => ({ get: () => proposalRef.current, confirmed: (next) => { proposalRef.current = next; setProposal(next); } }), []);
  const [title, setTitle] = React.useState(initialProposal.snapshot.title);
  const [summary, setSummary] = React.useState(initialProposal.snapshot.summary);
  const [content, setContent] = React.useState(initialProposal.snapshot.content);
  const [slug, setSlug] = React.useState(initialProposal.snapshot.slug);
  const [featured, setFeatured] = React.useState(initialProposal.contentType === "PROJECT" ? initialProposal.snapshot.featured : false);
  const [editorialDate, setEditorialDate] = React.useState(initialProposal.contentType === "NEWS" ? initialProposal.snapshot.editorialDate : "");
  const [savedText, setSavedText] = React.useState(() => proposalTextState(initialProposal));
  const [managerChanges, setManagerChanges] = React.useState<Record<string, boolean>>({});
  const reportManagerChanges = React.useCallback((key: string, changed: boolean) => {
    setManagerChanges((current) => {
      if (Boolean(current[key]) === changed) return current;
      const next = { ...current };
      if (changed) next[key] = true; else delete next[key];
      return next;
    });
  }, []);
  const [message, setMessage] = React.useState<string | null>(null);
  const [reloading, setReloading] = React.useState(false);
  const [original, setOriginal] = React.useState<{ content: Project | News; advances?: ProjectAdvance[]; images?: ProjectImage[]; social?: NewsSocialContent[] } | null>(null);
  const [originalError, setOriginalError] = React.useState<string | null>(null);
  const coordinator = useEditingCoordinator({ mode: "proposal", contentType: initialProposal.contentType, contentId: initialProposal.contentId, proposalId: initialProposal.id });
  const state = useEditorialVersion(coordinator);
  const managers = React.useMemo(() => new EditorialManagers(coordinator, access), [coordinator, access]);
  React.useEffect(() => { coordinator.replaceFromLoadedData(initialProposal.proposalVersion, () => {}); }, [coordinator, initialProposal]);
  React.useEffect(() => {
    if (initialProposal.status !== "PENDING") return;
    let active = true;
    setOriginal(null); setOriginalError(null);
    const source = initialProposal.contentType === "PROJECT"
      ? Promise.all([getAdminProject(initialProposal.contentId), listAdminProjectAdvances(initialProposal.contentId), listAdminProjectImages(initialProposal.contentId)])
          .then(([content, advances, images]) => ({ content, advances, images }))
      : Promise.all([getAdminNews(initialProposal.contentId), listNewsSocialContents(initialProposal.contentId)])
          .then(([content, social]) => ({ content, social }));
    source.then((value) => { if (active) setOriginal(value); })
      .catch(() => { if (active) setOriginalError("No se pudo consultar el original para identificar los cambios. Actualizá los datos antes de aprobar."); });
    return () => { active = false; };
  }, [initialProposal.contentId, initialProposal.contentType, initialProposal.status]);
  const pending = proposal.status === "PENDING";
  const busy = state.busy || reloading;
  const disabled = busy || state.blocked || state.version === null || !pending;
  // Media responses replace the snapshot, but cannot redefine the baseline of unsaved text.
  const dirty = hasUnsavedProposalText({ title, summary, content, slug, featured, editorialDate: proposal.contentType === "NEWS" ? editorialDate ?? null : null }, savedText);
  const hasPendingChanges = shouldWarnOnProposalExit(pending, dirty, Object.keys(managerChanges).length);
  const valid = validProposalText(proposal.contentType, { title, summary, content, slug, editorialDate });

  React.useEffect(() => {
    if (!pending || !hasPendingChanges) return;
    const warn = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = ""; };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [pending, hasPendingChanges]);
  React.useEffect(() => {
    if (!pending || !hasPendingChanges) return;
    const guard = (event: MouseEvent) => {
      if (event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
      const target = event.target;
      if (!(target instanceof Element)) return;
      const anchor = target.closest("a[href]");
      if (!anchor || anchor.getAttribute("target") === "_blank") return;
      const destination = new URL((anchor as HTMLAnchorElement).href, window.location.href);
      if (destination.origin !== window.location.origin || destination.href === window.location.href) return;
      if (destination.pathname === window.location.pathname && destination.search === window.location.search && destination.hash) return;
      event.preventDefault(); event.stopPropagation();
      void confirm({ title: "Salir de la propuesta", description: "Los cambios sin guardar de esta pantalla, incluidos los gestores multimedia, se perderán.", confirmLabel: "Salir de la propuesta", destructive: false })
        .then((accepted) => { if (accepted) router.push(destination.pathname + destination.search + destination.hash); });
    };
    document.addEventListener("click", guard, true);
    return () => document.removeEventListener("click", guard, true);
  }, [pending, hasPendingChanges, confirm, router]);

  function notify(text: string, kind: ToastKind = "info") { setMessage(kind === "success" ? null : text); toast(text, undefined, kind); }
  function resetText(next: EditorialProposal) {
    setTitle(next.snapshot.title); setSummary(next.snapshot.summary); setContent(next.snapshot.content); setSlug(next.snapshot.slug);
    if (next.contentType === "PROJECT") setFeatured(next.snapshot.featured); else setEditorialDate(next.snapshot.editorialDate);
    setSavedText(proposalTextState(next));
  }
  async function detectClosed(error: unknown) {
    if (!(error instanceof EditorialHttpError) || error.conflictKind !== "resolved-proposal") return;
    try {
      const current = await getEditorialProposal(proposal.id);
      if (current.status !== "PENDING") {
        // Update only terminal metadata: never adopt a newer version or overwrite local text on conflict.
        access.confirmed({ ...access.get(), status: current.status, resolvedAt: current.resolvedAt });
      }
    } catch { /* Keep the conflict notice and local fields intact. */ }
  }
  async function reloadExplicitly() {
    if (busy) return;
    if (hasPendingChanges && !await confirm({ title: "Actualizar propuesta", description: "Se reemplazarán los cambios sin guardar de esta pantalla, incluidos los gestores multimedia.", confirmLabel: "Actualizar datos", destructive: false })) return;
    setReloading(true);
    try {
      const next = await getEditorialProposal(proposal.id);
      coordinator.replaceFromLoadedData(next.proposalVersion, () => { access.confirmed(next); resetText(next); });
      setManagerChanges({});
      setReloadKey((key) => key + 1);
      notify("Propuesta actualizada.", "success");
    } catch (error) { notify(editorialErrorMessage(error, "No se pudo actualizar la propuesta."), error instanceof EditorialHttpError && error.status === 409 ? "warning" : "error"); }
    finally { setReloading(false); }
  }
  async function save() {
    if (disabled || !dirty || !valid) return;
    setMessage(null);
    try {
      const next = await coordinator.run((context) => updateEditorialProposal(proposal.id, proposalTextUpdate(access.get(), { title, summary, content, slug, featured, editorialDate }, context.expectedVersion), context));
      access.confirmed(next);
      resetText(next);
      notify("Cambios guardados en la propuesta.", "success");
    } catch (error) { await detectClosed(error); notify(editorialErrorMessage(error, "No se pudo guardar la propuesta."), error instanceof EditorialHttpError && error.status === 409 ? "warning" : "error"); }
  }
  async function resolve(action: "approve" | "discard" | "withdraw") {
    if (disabled) return;
    if (action === "approve" && hasPendingChanges) { notify("Guardá o descartá los cambios pendientes antes de aprobar. Las operaciones multimedia se guardan por separado.", "warning"); return; }
    if (action === "approve" && !original) { notify("Consultá el original antes de aprobar. Si no carga, actualizá los datos.", "warning"); return; }
    const options = action === "approve"
      ? { title: "Aprobar cambios", description: "Se aplicarán al original los cambios ya guardados en la propuesta.", confirmLabel: "Aprobar cambios", destructive: false }
      : action === "discard"
        ? { title: "Descartar propuesta", description: `El original permanecerá intacto.${hasPendingChanges ? " Los cambios sin guardar de esta pantalla se perderán." : ""}`, confirmLabel: "Descartar propuesta", destructive: true }
        : { title: "Retirar propuesta", description: `El original permanecerá intacto.${hasPendingChanges ? " Los cambios sin guardar de esta pantalla se perderán." : ""}`, confirmLabel: "Retirar propuesta", destructive: true };
    if (!await confirm(options)) return;
    setMessage(null);
    try {
      const resolveAction = action === "approve" ? approveEditorialProposal : action === "discard" ? discardEditorialProposal : withdrawEditorialProposal;
      const next = await coordinator.run((context) => resolveAction(proposal.id, context.expectedVersion, context));
      access.confirmed(next);
      toast(`Propuesta ${next.status === "APPROVED" ? "aprobada" : next.status === "DISCARDED" ? "descartada" : "retirada"}.`, undefined, "success");
      router.push("/admin/propuestas");
    } catch (error) { await detectClosed(error); notify(editorialErrorMessage(error, "No se pudo resolver la propuesta."), error instanceof EditorialHttpError && error.status === 409 ? "warning" : "error"); }
  }
  return <EditorialVersionProvider value={coordinator}><EditorialProposalAccess.Provider value={access}><ProposalPendingChangesProvider value={reportManagerChanges}><div className="mx-auto max-w-7xl space-y-6 px-2 py-4 sm:px-4">
    {dialog}
    <header className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
      <div>
        <p className="text-xs font-medium uppercase tracking-wide text-primary-light">{proposal.contentType === "PROJECT" ? "Proyecto" : "Novedad"} · {proposalStatusLabel(proposal.status)}</p>
        <h1 className="mt-2 text-2xl font-semibold text-white sm:text-3xl">{pending ? canReview ? "Revisión de propuesta" : "Editar propuesta" : `Propuesta ${proposalStatusLabel(proposal.status).toLowerCase()}`}</h1>
        <p className="mt-2 text-sm text-neutral-400">{pending ? "Los cambios guardados quedan pendientes y el contenido público solo cambia al aprobar." : `Esta propuesta fue ${proposalStatusLabel(proposal.status).toLowerCase()} y ya no admite cambios.`}</p>
      </div>
      <Link href="/admin/propuestas" className="inline-flex items-center justify-center rounded-lg border border-neutral-700 px-4 py-2.5 text-sm font-semibold text-neutral-100 hover:bg-neutral-800">Volver al listado</Link>
    </header>
    {message && !state.blocked && <p role="status" className="rounded-lg border border-red-800 bg-red-950 p-4 text-sm text-red-100">{message}</p>}
    {pending && <EditorialReloadNotice blocked={state.blocked} busy={busy} onReload={reloadExplicitly} href={`/admin/propuestas/${proposal.id}`} />}
    <section className="space-y-2 rounded-xl border border-neutral-800 bg-neutral-950 p-4 text-sm text-neutral-300">
      <p>Propuesta de {proposal.createdByName || "Autor no disponible"}. Última modificación: {formatAdminDateTime(proposal.updatedAt)}.</p>
      {pending && original && <><p>Original creado por {original.content.createdByName || "Autor no disponible"}. Última modificación por {original.content.updatedByName || original.content.createdByName || "Autor no disponible"}.</p>
        <p>Cambios guardados frente al original: {proposalChangedSections(proposal, original).join(", ") || "sin diferencias detectadas"}.</p></>}
      {pending && originalError && <p role="alert" className="text-amber-200">{originalError}</p>}
      {pending && <Link href={proposal.contentType === "PROJECT" ? `/admin/proyectos/${proposal.contentId}/consultar` : `/admin/novedades/${proposal.contentId}/consultar`} className="inline-block font-semibold text-primary-light underline underline-offset-2 hover:text-yellow focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-light">Consultar original</Link>}
    </section>
    <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_360px]">
      <section className="space-y-5 rounded-xl border border-neutral-800 bg-neutral-950 p-4">
        <h2 className="text-sm font-semibold uppercase tracking-wide text-primary-light">Contenido</h2>
        <label className="block text-xs font-medium uppercase tracking-wide text-neutral-400">Título<input className={inputClass} maxLength={proposal.contentType === "PROJECT" ? 140 : 160} value={title} onChange={(event) => setTitle(event.target.value)} disabled={busy || !pending} /></label>
        <label className="block text-xs font-medium uppercase tracking-wide text-neutral-400">Resumen<textarea className={`${inputClass} min-h-24 resize-y`} maxLength={600} value={summary} onChange={(event) => setSummary(event.target.value)} disabled={busy || !pending} /></label>
        <label className="block text-xs font-medium uppercase tracking-wide text-neutral-400">Contenido<textarea className={`${inputClass} min-h-80 resize-y leading-relaxed`} value={content} onChange={(event) => setContent(event.target.value)} disabled={busy || !pending} /></label>
      </section>
      <aside className="space-y-6">
        <section className="space-y-4 rounded-xl border border-neutral-800 bg-neutral-950 p-4">
          <h2 className="text-sm font-semibold uppercase tracking-wide text-primary-light">Configuración</h2>
          <label className="block text-xs font-medium uppercase tracking-wide text-neutral-400">Slug<input className={inputClass} maxLength={160} value={slug} onChange={(event) => setSlug(event.target.value)} disabled={busy || !pending} /></label>
          {proposal.contentType === "PROJECT"
            ? <label className="flex items-center gap-3 rounded-lg border border-neutral-800 bg-neutral-900 px-3 py-2 text-sm text-neutral-200"><input type="checkbox" checked={featured} onChange={(event) => setFeatured(event.target.checked)} disabled={busy || !pending} />Proyecto destacado</label>
            : <label className="block text-xs font-medium uppercase tracking-wide text-neutral-400">Fecha editorial<input type="date" value={editorialDate ?? ""} onChange={(event) => setEditorialDate(event.target.value)} disabled={busy || !pending} className={inputClass} /></label>}
        </section>
        {pending ? <fieldset disabled={disabled}><EditorialMainMedia imageUrl={proposal.snapshot.imageUrl} videoUrl={proposal.snapshot.videoUrl} onChange={async (kind, value) => { await managers.setMainMedia(kind, value); }} /></fieldset>
          : <section className="space-y-3 rounded-xl border border-neutral-800 bg-neutral-950 p-4">
              <h2 className="text-sm font-semibold uppercase tracking-wide text-primary-light">Medios principales</h2>
              <MainMediaGuidance imageUrl={proposal.snapshot.imageUrl} videoUrl={proposal.snapshot.videoUrl} />
              {proposal.snapshot.imageUrl && (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={proposal.snapshot.imageUrl} alt="Imagen principal" className="max-h-48 rounded-lg object-contain" />
              )}
              {proposal.snapshot.videoUrl && <p className="break-all text-sm text-neutral-300">{proposal.snapshot.videoUrl}</p>}
              {!proposal.snapshot.imageUrl && !proposal.snapshot.videoUrl && <p className="text-sm text-neutral-400">Sin medios principales.</p>}
            </section>}
      </aside>
    </div>
    {pending && <p className="rounded-xl border border-neutral-800 bg-neutral-950/70 p-4 text-sm leading-6 text-neutral-300">{proposal.contentType === "PROJECT" ? "Las imágenes, galerías, documentos y avances se guardan al confirmar cada operación." : "Las imágenes, la galería y los textos sociales se guardan al confirmar cada operación."} {canReview ? "Guardar sin aprobar conserva los cambios de texto pendientes de revisión y no modifica el contenido público." : "Guardar cambios conserva los cambios de texto en la propuesta y no modifica el contenido público."}</p>}
    <fieldset disabled={disabled} key={reloadKey} className="space-y-6">
      {proposal.contentType === "PROJECT" ? <>
        <ProjectGalleryManager projectId={proposal.contentId} readOnly={!pending} />
        <ProjectDocumentsManager projectId={proposal.contentId} readOnly={!pending} />
        <ProjectAdvancesManager projectId={proposal.contentId} readOnly={!pending} />
      </> : <NewsGalleryManager newsId={proposal.contentId} readOnly={!pending} />}
    </fieldset>
    {proposal.contentType === "NEWS" && <NewsSocialManager key={`social-${reloadKey}`} news={{
      id: proposal.contentId, title: proposal.snapshot.title, summary: proposal.snapshot.summary,
      content: proposal.snapshot.content, slug: proposal.snapshot.slug, status: proposal.snapshot.status,
      imageUrl: proposal.snapshot.imageUrl,
    }} proposalId={proposal.id} readOnly={!pending || reloading} />}
    {pending && <div className="flex flex-wrap justify-end gap-3 border-t border-neutral-700 pt-5">
      {canWithdraw && <button type="button" onClick={() => resolve("withdraw")} disabled={disabled} className="rounded-lg border border-red-800 px-4 py-2.5 text-sm font-semibold text-red-200 hover:bg-red-950/50 disabled:opacity-50">Retirar propuesta</button>}
      <button type="button" onClick={save} disabled={disabled || !dirty || !valid} className="rounded-lg bg-primary px-4 py-2.5 text-sm font-semibold text-white hover:bg-primary-dark disabled:bg-neutral-700 disabled:text-neutral-400">{canReview ? "Guardar sin aprobar" : "Guardar cambios"}</button>
      {canReview && <><button type="button" onClick={() => resolve("discard")} disabled={disabled} className="rounded-lg border border-red-800 px-4 py-2.5 text-sm font-semibold text-red-200 hover:bg-red-950/50 disabled:opacity-50">Descartar propuesta</button><button type="button" onClick={() => resolve("approve")} disabled={disabled} className="rounded-lg bg-green-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-green-600 disabled:opacity-50">Aprobar cambios</button></>}
    </div>}
  </div></ProposalPendingChangesProvider></EditorialProposalAccess.Provider></EditorialVersionProvider>;
}
