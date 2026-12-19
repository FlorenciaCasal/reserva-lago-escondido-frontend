"use client";

import React from "react";
import { useScrollToOpenedForm } from "@/components/admin/useScrollToOpenedForm";
import { editorialErrorMessage } from "@/lib/editorial-http";
import { useToast } from "@/components/ui/Toast";
import { useConfirmDialog } from "@/components/admin/ConfirmDialog";
import { useProposalPendingChanges } from "@/components/admin/ProposalPendingChanges";
import { Loader2, Pencil, Save, Sparkles, Trash2, X } from "lucide-react";
import EditorialMainMedia from "@/components/admin/media/EditorialMainMedia";
import MediaGalleryManager from "@/components/admin/media/MediaGalleryManager";
import { generateProjectAdvanceDraft } from "@/services/projects";
import { galleryOperations } from "@/lib/editorial-managers";
import { useEditorialManagers } from "@/components/admin/EditorialManagersContext";
import type { MediaGalleryItemInput, ProjectAdvance, ProjectAdvanceInput } from "@/types/project";

const inputClass =
  "w-full rounded-lg border border-neutral-700 bg-neutral-950 px-3 py-2 text-sm text-neutral-100 outline-none transition placeholder:text-neutral-500 focus:border-primary focus:ring-2 focus:ring-primary/20 disabled:opacity-60";

const emptyForm: ProjectAdvanceInput = {
  advanceDate: "",
  title: "",
  description: "",
  imageUrl: "",
  imageAssetId: null,
  videoUrl: "",
  videoAssetId: null,
};

const emptyAiBrief = {
  whatHappened: "",
  advanceDate: "",
  relevantData: "",
  tone: "Institucional",
};

function formatDate(value: string) {
  return new Date(`${value}T00:00:00`).toLocaleDateString("es-AR", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
}

function compareAdvancesByTimeline(first: ProjectAdvance, second: ProjectAdvance) {
  const dateCompare = first.advanceDate.localeCompare(second.advanceDate);
  if (dateCompare !== 0) return dateCompare;

  const firstCreatedAt = first.createdAt ?? "";
  const secondCreatedAt = second.createdAt ?? "";
  const createdAtCompare = firstCreatedAt.localeCompare(secondCreatedAt);
  if (createdAtCompare !== 0) return createdAtCompare;

  return first.id.localeCompare(second.id);
}

function sortAdvancesByTimeline(advances: ProjectAdvance[]) {
  return [...advances].sort(compareAdvancesByTimeline);
}

function formFromAdvance(advance: ProjectAdvance): ProjectAdvanceInput {
  return {
    advanceDate: advance.advanceDate,
    title: advance.title,
    description: advance.description,
    imageUrl: advance.imageUrl ?? "",
    imageAssetId: advance.imageAssetId ?? null,
    videoUrl: advance.videoUrl ?? "",
    videoAssetId: advance.videoAssetId ?? null,
  };
}

function comparableAdvanceForm(value: ProjectAdvanceInput) {
  return {
    advanceDate: value.advanceDate,
    title: value.title.trim(),
    description: value.description.trim(),
  };
}

function ProjectAdvanceMediaManager({ advanceId, readOnly = false, onPendingChange }: { projectId: string; advanceId: string; readOnly?: boolean; onPendingChange?: (pending: boolean) => void }) {
  const persistence = useEditorialManagers();
  const loadItems = React.useCallback(() => persistence.listGallery(advanceId), [persistence, advanceId]);
  const createItem = React.useCallback((input: MediaGalleryItemInput) => persistence.saveGallery(input, undefined, advanceId), [persistence, advanceId]);
  const updateItem = React.useCallback((itemId: string, input: MediaGalleryItemInput) => persistence.saveGallery(input, itemId, advanceId), [persistence, advanceId]);
  const deleteItem = React.useCallback((itemId: string) => persistence.removeGallery(itemId, advanceId), [persistence, advanceId]);

  return (
    <MediaGalleryManager
      compact
      readOnly={readOnly}
      onPendingChange={onPendingChange}
      title="Multimedia del avance"
      description="Imagenes y videos de YouTube propios de este avance."
      emptyMessage="Este avance no tiene multimedia cargada."
      loadItems={loadItems}
      createItem={createItem}
      updateItem={updateItem}
      deleteItem={deleteItem}
      uploadImage={React.useCallback((file) => persistence.upload(file), [persistence])}
      batch={(operation) => persistence.batch((scope) => operation(galleryOperations(scope, advanceId)))}
      reorderItem={(item, order) => persistence.reorderGallery(item, order, advanceId)}
      replaceImage={(item, file) => persistence.replaceGallery(item, file, advanceId)}
    />
  );
}

export default function ProjectAdvancesManager({ projectId, readOnly = false }: { projectId: string; readOnly?: boolean }) {
  const toast = useToast();
  const { confirm, dialog } = useConfirmDialog();
  const persistence = useEditorialManagers();
  const listAdminProjectAdvances = React.useCallback(() => persistence.listAdvances(), [persistence]);
  const createProjectAdvance = (_id: string, input: ProjectAdvanceInput) => persistence.saveAdvance(input);
  const updateProjectAdvance = (_id: string, id: string, input: ProjectAdvanceInput) => persistence.saveAdvance(input, id);
  const deleteProjectAdvance = (_id: string, id: string) => persistence.removeAdvance(id);
  const [advances, setAdvances] = React.useState<ProjectAdvance[]>([]);
  const [loading, setLoading] = React.useState(true);
  const [saving, setSaving] = React.useState(false);
  const [generatingAiDraft, setGeneratingAiDraft] = React.useState(false);
  const [aiDraftActive, setAiDraftActive] = React.useState(false);
  const [editingId, setEditingId] = React.useState<string | null>(null);
  const formRef = useScrollToOpenedForm(Boolean(editingId || aiDraftActive), editingId ?? (aiDraftActive ? "new-ai" : null));
  const [form, setForm] = React.useState<ProjectAdvanceInput>(emptyForm);
  const [cleanForm, setCleanForm] = React.useState<ProjectAdvanceInput | null>(null);
  const [mediaPending, setMediaPending] = React.useState(false);
  const [aiBrief, setAiBrief] = React.useState(emptyAiBrief);
  const [error, setError] = React.useState<string | null>(null);
  const [success, setSuccess] = React.useState<string | null>(null);
  React.useEffect(() => { if (error) toast(error, undefined, "error"); }, [error, toast]);
  React.useEffect(() => { if (success) toast(success, undefined, "success"); }, [success, toast]);

  React.useEffect(() => {
    if (!success) return;

    const timeout = window.setTimeout(() => setSuccess(null), 3500);
    return () => window.clearTimeout(timeout);
  }, [success]);

  React.useEffect(() => {
    listAdminProjectAdvances()
      .then((items) => setAdvances(sortAdvancesByTimeline(items)))
      .catch(() => setError("No se pudieron cargar los avances del proyecto."))
      .finally(() => setLoading(false));
  }, [projectId, listAdminProjectAdvances]);

  const canSave = Boolean(form.advanceDate.trim() && form.title.trim() && form.description.trim());
  const isDirty = editingId && cleanForm
    ? JSON.stringify(comparableAdvanceForm(form)) !== JSON.stringify(comparableAdvanceForm(cleanForm))
    : true;
  const hasPendingText = Boolean(editingId ? isDirty : form.advanceDate || form.title || form.description);
  useProposalPendingChanges(hasPendingText);
  const canGenerateAiDraft = Boolean(aiBrief.whatHappened.trim());

  function resetForm() {
    setEditingId(null);
    setAiDraftActive(false);
    setForm(emptyForm);
    setCleanForm(null);
  }

  async function confirmDiscardText() {
    return !(hasPendingText || mediaPending) || confirm({
      title: "Cambios del avance sin guardar",
      description: "Si continuás, perderás los datos o metadatos multimedia del avance que todavía no guardaste.",
      confirmLabel: "Descartar cambios",
      destructive: true,
    });
  }

  async function requestReset() {
    if (await confirmDiscardText()) resetForm();
  }

  async function startEdit(advance: ProjectAdvance) {
    if (editingId === advance.id || saving || !(await confirmDiscardText())) return;
    const nextForm = formFromAdvance(advance);
    setEditingId(advance.id);
    setAiDraftActive(false);
    setForm(nextForm);
    setCleanForm(nextForm);
    setError(null);
    setSuccess(null);
  }

  async function onGenerateAiDraft() {
    if (!canGenerateAiDraft) return;

    setGeneratingAiDraft(true);
    setError(null);
    setSuccess(null);

    try {
      const draft = await persistence.coordinator.prepare(() => generateProjectAdvanceDraft(projectId, {
        whatHappened: aiBrief.whatHappened.trim(),
        advanceDate: aiBrief.advanceDate || null,
        relevantData: aiBrief.relevantData.trim() || null,
        tone: aiBrief.tone.trim() || null,
      }));

      setAiDraftActive(true);
      setForm((current) => ({
        ...current,
        advanceDate: draft.advanceDate,
        title: draft.title,
        description: draft.description,
      }));
      setSuccess("Borrador de avance generado. Revisalo y guardalo manualmente para publicarlo en la linea de tiempo.");
    } catch (err) {
      setError(editorialErrorMessage(err, "No se pudo generar el avance con IA."));
    } finally {
      setGeneratingAiDraft(false);
    }
  }

  function cancelAiDraft() {
    setAiDraftActive(false);
    setForm(emptyForm);
    setCleanForm(null);
    setSuccess("Borrador de avance descartado. No se guardo ningun avance.");
  }

  async function onSubmit() {
    if (!canSave) return;

    setSaving(true);
    setError(null);
    setSuccess(null);

    const payload: ProjectAdvanceInput = {
      advanceDate: form.advanceDate,
      title: form.title.trim(),
      description: form.description.trim(),
      imageUrl: form.imageUrl ?? null,
      imageAssetId: form.imageAssetId ?? null,
      videoUrl: form.videoUrl ?? null,
      videoAssetId: form.videoAssetId ?? null,
    };

    try {
      if (editingId) {
        const updated = await updateProjectAdvance(projectId, editingId, payload);
        const nextForm = formFromAdvance(updated);
        setAdvances((current) => sortAdvancesByTimeline(current.map((item) => (item.id === updated.id ? updated : item))));
        setForm(nextForm);
        setCleanForm(nextForm);
        setSuccess("Avance actualizado correctamente.");
      } else {
        const created = await createProjectAdvance(projectId, payload);
        const nextForm = formFromAdvance(created);
        setAdvances((current) => sortAdvancesByTimeline([...current, created]));
        setEditingId(created.id);
        setAiDraftActive(false);
        setForm(nextForm);
        setCleanForm(nextForm);
        setSuccess("Avance creado correctamente. Ahora podes agregar multimedia del avance.");
      }
    } catch (err) {
      setError(editorialErrorMessage(err, "No se pudo guardar el avance."));
    } finally {
      setSaving(false);
    }
  }

  async function onDelete(advanceId: string) {
    if (!window.confirm("Eliminar este avance del proyecto?")) return;

    setSaving(true);
    setError(null);
    setSuccess(null);

    try {
      await deleteProjectAdvance(projectId, advanceId);
      setAdvances((current) => current.filter((item) => item.id !== advanceId));
      if (editingId === advanceId) resetForm();
      setSuccess("Avance eliminado correctamente.");
    } catch (err) {
      setError(editorialErrorMessage(err, "No se pudo eliminar el avance."));
    } finally {
      setSaving(false);
    }
  }

  const advanceForm = !readOnly ? (
      <div ref={formRef} className="scroll-mt-24 rounded-xl border border-neutral-800 bg-neutral-900/50 p-4">
          <div className="flex items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-semibold uppercase tracking-wide text-primary-light">{editingId ? "Editar avance" : "Crear avance"}</h3>
              <p className="mt-1 text-sm text-neutral-400">
                Completa fecha, titulo y descripcion. Despues de guardar, administra imagenes y videos de YouTube con la galeria multimedia del avance.
              </p>
            </div>
            {(editingId || aiDraftActive) && <button type="button" onClick={aiDraftActive ? cancelAiDraft : requestReset} className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-neutral-700 text-neutral-200 hover:bg-neutral-800" aria-label="Cancelar edicion"><X className="h-4 w-4" /></button>}
          </div>

          <div className="mt-4 space-y-4">
            {!editingId && !persistence.isProposal && !persistence.ownDraft && (
              <>
                <div className="rounded-xl border border-primary/30 bg-primary/10 p-4">
                  <div className="flex items-start gap-3">
                    <Sparkles className="mt-0.5 h-5 w-5 shrink-0 text-primary-light" aria-hidden="true" />
                    <div>
                      <h4 className="text-sm font-semibold text-white">Generar avance con IA</h4>
                      <p className="mt-1 text-xs leading-5 text-neutral-400">La IA completa un borrador editable. El avance no se guarda hasta que presiones Crear avance.</p>
                    </div>
                  </div>
                  <div className="mt-4 space-y-3">
                    <label className="block space-y-1">
                      <span className="text-xs font-medium uppercase tracking-wide text-neutral-400">Que ocurrio</span>
                      <textarea className={`${inputClass} min-h-24 resize-y leading-relaxed`} value={aiBrief.whatHappened} disabled={saving || generatingAiDraft} placeholder="Ej: Se realizo un monitoreo de ejemplares nativos y se registraron nuevos puntos de regeneracion." onChange={(event) => setAiBrief((current) => ({ ...current, whatHappened: event.target.value }))} />
                    </label>
                    <div className="grid gap-3 sm:grid-cols-2">
                      <label className="block space-y-1">
                        <span className="text-xs font-medium uppercase tracking-wide text-neutral-400">Fecha sugerida</span>
                        <input type="date" className={inputClass} value={aiBrief.advanceDate} disabled={saving || generatingAiDraft} onChange={(event) => setAiBrief((current) => ({ ...current, advanceDate: event.target.value }))} />
                      </label>
                      <label className="block space-y-1">
                        <span className="text-xs font-medium uppercase tracking-wide text-neutral-400">Tono</span>
                        <input className={inputClass} value={aiBrief.tone} disabled={saving || generatingAiDraft} placeholder="Institucional" onChange={(event) => setAiBrief((current) => ({ ...current, tone: event.target.value }))} />
                      </label>
                    </div>
                    <label className="block space-y-1">
                      <span className="text-xs font-medium uppercase tracking-wide text-neutral-400">Datos relevantes</span>
                      <textarea className={`${inputClass} min-h-20 resize-y leading-relaxed`} value={aiBrief.relevantData} disabled={saving || generatingAiDraft} placeholder="Fechas, lugares, participantes o resultados que no deberian omitirse." onChange={(event) => setAiBrief((current) => ({ ...current, relevantData: event.target.value }))} />
                    </label>
                    <button type="button" disabled={!canGenerateAiDraft || saving || generatingAiDraft} onClick={onGenerateAiDraft} className="inline-flex w-full items-center justify-center gap-2 rounded-lg border border-primary/50 px-4 py-2.5 text-sm font-semibold text-primary-light hover:bg-primary/15 disabled:cursor-not-allowed disabled:opacity-50">
                      {generatingAiDraft ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}
                      Generar avance con IA
                    </button>
                  </div>
                </div>

                {aiDraftActive && (
                  <div className="rounded-lg border border-primary/30 bg-neutral-950/70 p-3 text-xs leading-5 text-neutral-300">
                    Borrador IA activo: podes editar fecha, titulo y descripcion antes de guardarlo. Si lo descartas, no se crea ningun avance.
                  </div>
                )}
              </>
            )}

            <label className="block space-y-1"><span className="text-xs font-medium uppercase tracking-wide text-neutral-400">Fecha</span><input type="date" className={inputClass} value={form.advanceDate} disabled={saving} onChange={(event) => setForm((current) => ({ ...current, advanceDate: event.target.value }))} /></label>
            <label className="block space-y-1"><span className="text-xs font-medium uppercase tracking-wide text-neutral-400">Titulo</span><input className={inputClass} value={form.title} disabled={saving} onChange={(event) => setForm((current) => ({ ...current, title: event.target.value }))} /></label>
            <label className="block space-y-1"><span className="text-xs font-medium uppercase tracking-wide text-neutral-400">Descripcion</span><textarea className={`${inputClass} min-h-36 resize-y leading-relaxed`} value={form.description} disabled={saving} onChange={(event) => setForm((current) => ({ ...current, description: event.target.value }))} /></label>

            <button type="button" disabled={!canSave || !isDirty || saving} onClick={onSubmit} className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-primary px-4 py-2.5 text-sm font-semibold text-white hover:bg-primary-dark disabled:bg-neutral-700 disabled:text-neutral-400">
              <Save className="h-4 w-4" />
              {saving ? "Guardando..." : editingId ? "Guardar datos del avance" : "Crear avance"}
            </button>

            {editingId ? (
              <div className="space-y-4">
                <EditorialMainMedia imageUrl={form.imageUrl} videoUrl={form.videoUrl} preserveAdvanceVideo onChange={async (kind, value) => {
                  const advance = advances.find((a) => a.id === editingId);
                  if (!advance) throw new Error("No se encontró el avance.");
                  const result = await persistence.setMainMedia(kind, value, advance);
                  const updated = persistence.isProposal ? (await persistence.listAdvances()).find((a) => a.id === editingId) : { ...advance, ...result };
                  if (!updated) throw new Error("Falta el avance confirmado.");
                  setAdvances((items) => items.map((a) => a.id === updated.id ? updated : a));
                  const media = { imageUrl: updated.imageUrl, imageAssetId: updated.imageAssetId, videoUrl: updated.videoUrl, videoAssetId: updated.videoAssetId };
                  setForm((current) => ({ ...current, ...media }));
                  setCleanForm((current) => current && ({ ...current, ...media }));
                }} />
                <ProjectAdvanceMediaManager projectId={projectId} advanceId={editingId} onPendingChange={setMediaPending} />
              </div>
            ) : (
              <div className="rounded-lg border border-dashed border-neutral-700 bg-neutral-950/60 p-4 text-sm leading-6 text-neutral-400">
                Guarda el avance para habilitar la carga de multiples imagenes y videos de YouTube.
              </div>
            )}
          </div>
        </div>
  ) : null;

  return (
    <section id="project-advances" className="scroll-mt-24 rounded-xl border border-neutral-800 bg-neutral-950 p-4">
      {dialog}
      <div>
        <div>
          <h2 className="text-lg font-semibold text-white">Avances del proyecto</h2>
          <p className="mt-1 text-sm text-neutral-400">{readOnly ? "Línea de tiempo con fechas, descripciones y multimedia de los avances." : "Gestiona la linea de tiempo publica con fecha, descripcion y multimedia propia."}</p>
        </div>
      </div>

      <div className={readOnly || editingId ? "mt-5 space-y-4" : "mt-5 grid gap-6 xl:grid-cols-[minmax(320px,0.85fr)_minmax(560px,1.15fr)]"}>
        <div className="space-y-4">
          {loading ? (
            <div className="rounded-xl border border-neutral-800 bg-neutral-900/60 p-4 text-sm text-neutral-400">Cargando avances...</div>
          ) : advances.length === 0 ? (
            <div className="rounded-xl border border-dashed border-neutral-700 bg-neutral-900/40 p-5 text-sm text-neutral-400">Todavia no hay avances cargados para este proyecto.</div>
          ) : (
            advances.map((advance) => (
              <React.Fragment key={advance.id}>
              <article className="rounded-xl border border-neutral-800 bg-neutral-900/60 p-4">
                <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                  <div className="min-w-0">
                    <p className="text-xs font-medium uppercase tracking-wide text-primary-light">{formatDate(advance.advanceDate)}</p>
                    <h3 className="mt-2 text-lg font-semibold text-white">{advance.title}</h3>
                    <p className="mt-2 whitespace-pre-wrap text-sm leading-7 text-neutral-300">{advance.description}</p>
                    <div className="mt-3 flex flex-wrap gap-3 text-xs text-neutral-400">
                      {advance.imageUrl && <span>Imagen legacy vinculada</span>}
                      {advance.videoUrl && <span>Video legacy vinculado</span>}
                      {advance.gallery && advance.gallery.length > 0 && <span>{advance.gallery.length} item(s) multimedia</span>}
                    </div>
                  </div>
                  {!readOnly && <div className="flex shrink-0 gap-2">
                    <button type="button" onClick={() => startEdit(advance)} className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-neutral-700 text-neutral-200 hover:bg-neutral-800" aria-label="Editar avance"><Pencil className="h-4 w-4" /></button>
                    <button type="button" hidden={persistence.isProposal} disabled={saving} onClick={() => onDelete(advance.id)} className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-red-900/70 text-red-200 hover:bg-red-950/50 disabled:opacity-40" aria-label="Eliminar avance"><Trash2 className="h-4 w-4" /></button>
                  </div>}
                </div>
                {readOnly && <div className="mt-4 space-y-3">
                  {advance.imageUrl && <div>
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={advance.imageUrl} alt={advance.title} className="max-h-72 w-full rounded-lg object-contain" />
                  </div>}
                  {advance.videoUrl && <a href={advance.videoUrl} target="_blank" rel="noreferrer" className="text-sm text-primary-light underline">Ver video del avance</a>}
                  <ProjectAdvanceMediaManager projectId={projectId} advanceId={advance.id} readOnly />
                </div>}
              </article>
              {editingId === advance.id && advanceForm}
              </React.Fragment>
            ))
          )}
        </div>

        {!readOnly && !editingId && advanceForm}

      </div>
    </section>
  );
}
