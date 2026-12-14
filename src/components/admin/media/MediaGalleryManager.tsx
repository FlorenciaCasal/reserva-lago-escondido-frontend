"use client";

import React from "react";
import { useScrollToOpenedForm } from "@/components/admin/useScrollToOpenedForm";
import { editorialErrorMessage } from "@/lib/editorial-http";
import { useToast } from "@/components/ui/Toast";
import { useProposalPendingChanges } from "@/components/admin/ProposalPendingChanges";
import { createSubmissionGate } from "@/lib/submission-gate";
import { ArrowDown, ArrowUp, ImageIcon, LinkIcon, Loader2, Pencil, Plus, Save, Trash2, Upload, X } from "lucide-react";
import type { MediaAsset, MediaGalleryItem, MediaGalleryItemInput } from "@/types/project";

const inputClass =
  "w-full rounded-lg border border-neutral-700 bg-neutral-950 px-3 py-2 text-sm text-neutral-100 outline-none transition placeholder:text-neutral-500 focus:border-primary focus:ring-2 focus:ring-primary/20 disabled:opacity-60";
const DEFAULT_MAX_IMAGE_SIZE_MIB = 20;

function imageUploadErrorMessage(error: unknown) {
  const message = error instanceof Error ? error.message : "";
  if (message.toLowerCase().includes("supera el tamano maximo permitido") || message.toLowerCase().includes("supera el tamaño máximo permitido")) {
    return `La imagen supera el límite configurado por el servidor. El valor predeterminado es ${DEFAULT_MAX_IMAGE_SIZE_MIB} MiB. Reducí su tamaño o convertí la fotografía a JPG o WebP antes de subirla.`;
  }
  return message || "No se pudieron subir las imagenes.";
}

type Props = {
  title: string;
  description: string;
  emptyMessage: string;
  loadItems: () => Promise<MediaGalleryItem[]>;
  createItem: (input: MediaGalleryItemInput) => Promise<MediaGalleryItem>;
  updateItem: (itemId: string, input: MediaGalleryItemInput) => Promise<MediaGalleryItem>;
  deleteItem: (itemId: string) => Promise<void>;
  uploadImage: (file: File) => Promise<MediaAsset>;
  compact?: boolean;
  readOnly?: boolean;
  onPendingChange?: (pending: boolean) => void;
  batch: <T>(operation: (operations: Pick<Props, "createItem" | "updateItem" | "deleteItem" | "uploadImage" | "reorderItem">) => Promise<T>) => Promise<T>;
  reorderItem: (item: MediaGalleryItem, order: number) => Promise<MediaGalleryItem>;
  replaceImage: (item: MediaGalleryItem, file: File) => Promise<MediaAsset>;
};

type FormState = {
  caption: string;
  altText: string;
  youtubeUrl: string;
};

const emptyForm: FormState = {
  caption: "",
  altText: "",
  youtubeUrl: "",
};

function sortItems(items: MediaGalleryItem[]) {
  return [...items].sort((a, b) => a.sortOrder - b.sortOrder || (a.createdAt ?? "").localeCompare(b.createdAt ?? ""));
}

function toInput(item: MediaGalleryItem, sortOrder: number): MediaGalleryItemInput {
  return {
    kind: item.kind,
    sourceType: item.sourceType,
    mediaAssetId: item.mediaAssetId ?? null,
    externalVideoId: item.externalVideoId ?? null,
    caption: item.caption ?? null,
    altText: item.kind === "IMAGE" ? item.altText ?? null : null,
    sortOrder,
  };
}

export async function uploadGalleryImages(
  selected: File[],
  existing: MediaGalleryItem[],
  operations: Pick<Props, "uploadImage" | "createItem">,
  onCreated: (items: MediaGalleryItem[]) => void,
) {
  let next = [...existing];
  let firstCreated: MediaGalleryItem | null = null;
  for (const file of selected) {
    const uploaded = await operations.uploadImage(file);
    const created = await operations.createItem({
      kind: "IMAGE",
      sourceType: "MEDIA_ASSET",
      mediaAssetId: uploaded.id,
      altText: null,
      caption: null,
      sortOrder: next.length,
    });
    firstCreated = firstCreated ?? created;
    next = [...next, created];
    onCreated(next);
  }
  return { items: next, firstCreated };
}

export function mediaGalleryMetadataChanged(current: MediaGalleryItem | null, confirmed: MediaGalleryItem | null) {
  return Boolean(current && confirmed && (
    (current.caption ?? "") !== (confirmed.caption ?? "") ||
    (current.altText ?? "") !== (confirmed.altText ?? "")
  ));
}

export default function MediaGalleryManager({
  title,
  description,
  emptyMessage,
  loadItems,
  compact = false, readOnly = false, batch, reorderItem, replaceImage, onPendingChange,
}: Props) {
  const toast = useToast();
  const [items, setItems] = React.useState<MediaGalleryItem[]>([]);
  const [loading, setLoading] = React.useState(true);
  const [saving, setSaving] = React.useState(false);
  const [uploading, setUploading] = React.useState(false);
  const uploadGate = React.useRef(createSubmissionGate());
  const [editing, setEditing] = React.useState<MediaGalleryItem | null>(null);
  const [showYoutubeForm, setShowYoutubeForm] = React.useState(false);
  const formRef = useScrollToOpenedForm(Boolean(editing || showYoutubeForm), editing?.id ?? (showYoutubeForm ? "youtube" : null));
  const [youtubeForm, setYoutubeForm] = React.useState<FormState>(emptyForm);
  const [error, setError] = React.useState<string | null>(null);
  const [success, setSuccess] = React.useState<string | null>(null);
  const savedEditingItem = editing ? items.find((item) => item.id === editing.id) : null;
  const editChanged = mediaGalleryMetadataChanged(editing, savedEditingItem ?? null);
  const hasPendingChanges = Boolean(
    editChanged
    || (showYoutubeForm && (youtubeForm.youtubeUrl.trim() || youtubeForm.caption.trim()))
  );
  useProposalPendingChanges(hasPendingChanges);
  React.useEffect(() => {
    onPendingChange?.(hasPendingChanges);
    return () => onPendingChange?.(false);
  }, [hasPendingChanges, onPendingChange]);
  React.useEffect(() => { if (error) toast(error, undefined, "error"); }, [error, toast]);
  React.useEffect(() => { if (success) toast(success, undefined, "success"); }, [success, toast]);

  React.useEffect(() => {
    let active = true;
    setLoading(true);
    loadItems()
      .then((loaded) => {
        if (active) setItems(sortItems(loaded));
      })
      .catch(() => {
        if (active) setError("No se pudo cargar la galeria multimedia.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [loadItems]);

  React.useEffect(() => {
    if (!success) return;
    const timeout = window.setTimeout(() => setSuccess(null), 3000);
    return () => window.clearTimeout(timeout);
  }, [success]);

  async function normalizeRemote(nextItems: MediaGalleryItem[], options: { force?: boolean } = {}, reorder = reorderItem) {
    const sorted = sortItems(nextItems);
    const normalized: MediaGalleryItem[] = [];
    for (const [index, item] of sorted.entries()) {
      normalized.push(!options.force && item.sortOrder === index ? item : await reorder(item, index));
      setItems(sortItems([...normalized, ...sorted.slice(index + 1)]));
    }
    setEditing((current) => { const confirmed = normalized.find((item) => item.id === current?.id); return current && confirmed ? { ...current, sortOrder: confirmed.sortOrder } : current; });
    return sortItems(normalized);
  }

  async function onUploadImages(selected: File[]) {
    if (selected.length === 0) return;

    try {
      await uploadGate.current(setUploading, async () => {
        setError(null);
        setSuccess(null);
        await batch(async ({ uploadImage, createItem, reorderItem }) => {
          const { items: next, firstCreated } = await uploadGalleryImages(selected, items, { uploadImage, createItem }, setItems);
          const normalized = await normalizeRemote(next, {}, reorderItem);
          setItems(normalized);
          if (firstCreated) {
            setEditing(normalized.find((item) => item.id === firstCreated.id) ?? firstCreated);
            setShowYoutubeForm(false);
          }
          setSuccess(selected.length === 1 ? "Imagen agregada." : "Imagenes agregadas.");
        });
      });
    } catch (err) {
      setError(imageUploadErrorMessage(err));
    }
  }

  async function addYoutube() {
    if (!youtubeForm.youtubeUrl.trim()) return;
    setSaving(true);
    setError(null);
    setSuccess(null);

    try {
      await batch(async ({ createItem, reorderItem }) => {
      const created = await createItem({
        kind: "VIDEO",
        sourceType: "EXTERNAL_YOUTUBE",
        youtubeUrl: youtubeForm.youtubeUrl.trim(),
        caption: youtubeForm.caption.trim() || null,
        sortOrder: items.length,
      });
      setItems(await normalizeRemote([...items, created], {}, reorderItem));
      setYoutubeForm(emptyForm);
      setShowYoutubeForm(false);
      setSuccess("Video de YouTube agregado.");
      });
    } catch (err) {
      setError(editorialErrorMessage(err, "No se pudo agregar el video."));
    } finally {
      setSaving(false);
    }
  }

  async function saveEdit() {
    if (!editing || !editChanged) return;
    setSaving(true);
    setError(null);
    setSuccess(null);

    try {
      const updated = await batch(({ updateItem }) => updateItem(editing.id, toInput(editing, editing.sortOrder)));
      setItems((current) => sortItems(current.map((item) => (item.id === updated.id ? updated : item))));
      setEditing(null);
      setSuccess("Item actualizado.");
    } catch (err) {
      setError(editorialErrorMessage(err, "No se pudo guardar el item."));
    } finally {
      setSaving(false);
    }
  }

  async function removeItem(item: MediaGalleryItem) {
    if (!window.confirm("Eliminar este item multimedia?")) return;
    setSaving(true);
    setError(null);
    setSuccess(null);

    try {
      await batch(async ({ deleteItem, reorderItem }) => {
        await deleteItem(item.id);
        const remaining = items.filter((current) => current.id !== item.id);
        setItems(remaining);
        setItems(await normalizeRemote(remaining, {}, reorderItem));
      });
      if (editing?.id === item.id) setEditing(null);
      setSuccess("Ítem eliminado.");
    } catch (err) {
      setError(editorialErrorMessage(err, "No se pudo eliminar el item."));
    } finally {
      setSaving(false);
    }
  }

  async function move(item: MediaGalleryItem, direction: -1 | 1) {
    const current = sortItems(items).map((entry, index) => ({ ...entry, sortOrder: index }));
    const index = current.findIndex((entry) => entry.id === item.id);
    const target = index + direction;
    if (index < 0 || target < 0 || target >= current.length) return;

    const next = [...current];
    [next[index], next[target]] = [next[target], next[index]];

    setSaving(true);
    setError(null);
    setSuccess(null);

    try {
      await batch(async ({ reorderItem }) => setItems(await normalizeRemote(next.map((entry, entryIndex) => ({ ...entry, sortOrder: entryIndex })), { force: true }, reorderItem)));
    } catch (err) {
      setError(editorialErrorMessage(err, "No se pudo reordenar la galeria."));

    } finally {
      setSaving(false);
    }
  }

  return (
    <section className={`rounded-xl border border-neutral-800 bg-neutral-950 ${compact ? "p-3" : "p-4"}`}>
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h2 className={compact ? "text-sm font-semibold text-white" : "text-lg font-semibold text-white"}>{title}</h2>
          <p className="mt-1 text-sm text-neutral-400">{readOnly ? "Imágenes y videos de YouTube asociados." : description}</p>
        </div>
        {!readOnly && <div className="flex flex-col gap-2 sm:flex-row">
          <label className={`inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-lg border border-neutral-700 px-4 py-2 text-sm font-semibold text-neutral-100 ${saving || uploading ? "cursor-not-allowed opacity-60" : "cursor-pointer hover:bg-neutral-800"}`}>
            <Upload className="h-4 w-4" />
            Agregar imagenes
            <input
              type="file"
              multiple
              accept="image/jpeg,image/png,image/webp,image/heic,image/heif,.heic,.heif"
              disabled={saving || uploading}
              className="sr-only"
              onChange={(event) => {
                const selected = Array.from(event.currentTarget.files ?? []);
                event.currentTarget.value = "";
                void onUploadImages(selected);
              }}
            />
          </label>
          <p className="grid max-w-xs text-xs leading-5 text-neutral-500 sm:self-center">
            <span className={`col-start-1 row-start-1 ${uploading ? "invisible" : ""}`}>
              Formatos admitidos: JPG, PNG, WebP, HEIC y HEIF. Límite predeterminado: 20 MiB por imagen.
            </span>
            {uploading && <span role="status" className="col-start-1 row-start-1 inline-flex items-center gap-2 text-sm text-primary-light">
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              Cargando imágenes…
            </span>}
          </p>
          <button
            type="button"
            disabled={saving}
            onClick={() => {
              setShowYoutubeForm((current) => !current);
              setEditing(null);
            }}
            className="inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-lg border border-neutral-700 px-4 py-2 text-sm font-semibold text-neutral-100 hover:bg-neutral-800 disabled:opacity-60"
          >
            <LinkIcon className="h-4 w-4" />
            Agregar video de YouTube
          </button>
        </div>}
      </div>

      {error && (
        <div
          className={`mt-4 rounded-lg border p-3 text-sm ${
            "border-red-800 bg-red-950/80 text-red-200"
          }`}
        >
          {error}
        </div>
      )}

      <div className={compact || readOnly ? "mt-5 space-y-4" : "mt-5 grid gap-4 xl:grid-cols-[minmax(0,1fr)_360px]"}>
        <div className="space-y-3">
          {loading ? (
            <div className="rounded-lg border border-neutral-800 bg-neutral-900/50 p-4 text-sm text-neutral-400">
              Cargando galeria...
            </div>
          ) : items.length === 0 ? (
            compact ? (
              <p className="rounded-lg border border-dashed border-neutral-800 bg-neutral-900/30 px-3 py-2 text-sm text-neutral-500">
                Sin multimedia cargada.
              </p>
            ) : (
              <div className="rounded-lg border border-dashed border-neutral-700 bg-neutral-900/40 p-5 text-sm text-neutral-400">
                {emptyMessage}
              </div>
            )
          ) : (
            sortItems(items).map((item, index) => (
              <article key={item.id} className="flex flex-col gap-3 rounded-lg border border-neutral-800 bg-neutral-900/60 p-2.5 sm:flex-row sm:items-start">
                <div className="h-24 w-full shrink-0 overflow-hidden rounded-md border border-neutral-800 bg-neutral-950 sm:w-32">
                  {item.kind === "IMAGE" ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={item.url} alt={item.altText || item.caption || ""} className="h-full w-full object-contain" />
                  ) : item.thumbnailUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={item.thumbnailUrl} alt="" className="h-full w-full object-contain" />
                  ) : (
                    <div className="flex h-full w-full items-center justify-center text-xs text-neutral-500">Video</div>
                  )}
                </div>

                <div className="min-w-0 flex-1">
                  <p className="text-[10px] font-semibold uppercase tracking-wide text-primary-light">
                    {item.kind === "IMAGE" ? "Imagen" : "Video"} · Orden {item.sortOrder}
                  </p>
                  <p className="mt-1 line-clamp-2 text-sm text-neutral-200">
                    {item.caption || item.altText || item.externalVideoId || "Sin epigrafe"}
                  </p>
                  {!readOnly && <div className="mt-3 flex flex-wrap gap-1.5">
                    {item.kind === "IMAGE" && <label className="cursor-pointer text-xs text-primary-light">Reemplazar imagen<input className="sr-only" type="file" accept="image/*" onChange={async (event) => {
                      const file = event.target.files?.[0]; if (!file) return;
                      setSaving(true); setError(null); setSuccess(null);
                      try { const asset = await replaceImage(item, file); setItems((current) => current.map((i) => i.id === item.id ? { ...i, mediaAssetId: asset.id, url: asset.url } : i)); setEditing((current) => current?.id === item.id ? { ...current, mediaAssetId: asset.id, url: asset.url } : current); setSuccess("Imagen reemplazada."); }
                      catch (error) { setError(error instanceof Error ? error.message : "No se pudo reemplazar la imagen."); }
                      finally { setSaving(false); }
                    }} /></label>}
                    <button type="button" disabled={saving || index === 0} onClick={() => move(item, -1)} className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-neutral-700 text-neutral-200 hover:bg-neutral-800 disabled:opacity-40" aria-label="Subir item">
                      <ArrowUp className="h-4 w-4" />
                    </button>
                    <button type="button" disabled={saving || index === items.length - 1} onClick={() => move(item, 1)} className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-neutral-700 text-neutral-200 hover:bg-neutral-800 disabled:opacity-40" aria-label="Bajar item">
                      <ArrowDown className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setEditing(item);
                        setShowYoutubeForm(false);
                      }}
                      className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-neutral-700 text-neutral-200 hover:bg-neutral-800"
                      aria-label="Editar item"
                    >
                      <Pencil className="h-4 w-4" />
                    </button>
                    <button type="button" disabled={saving} onClick={() => removeItem(item)} className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-red-900/70 text-red-200 hover:bg-red-950/50 disabled:opacity-40" aria-label="Eliminar item">
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>}
                </div>
              </article>
            ))
          )}
        </div>

        {!readOnly && (editing || showYoutubeForm) && (
        <aside ref={formRef} className="scroll-mt-24 space-y-4 rounded-lg border border-neutral-800 bg-neutral-900/40 p-4">
          {editing && (
            <div>
              <div className="flex items-center justify-between gap-3">
                <h3 className="inline-flex items-center gap-2 text-sm font-semibold text-neutral-100">
                  <ImageIcon className="h-4 w-4" />
                  {editing.kind === "IMAGE" ? "Editar imagen" : "Editar video"}
                </h3>
                <button type="button" onClick={() => setEditing(null)} className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-neutral-700 text-neutral-200 hover:bg-neutral-800" aria-label="Cancelar edicion">
                  <X className="h-4 w-4" />
                </button>
              </div>
              <div className="mt-3 space-y-3">
                {editing.kind === "IMAGE" && (
                  <label className="block space-y-1.5">
                    <span className="text-[10px] font-medium uppercase tracking-wide text-neutral-400">
                      Texto alternativo
                    </span>
                    <input
                      className={inputClass}
                      value={editing.altText ?? ""}
                      disabled={saving}
                      placeholder="Texto alternativo descriptivo, sin coordenadas ni ubicaciones sensibles"
                      onChange={(event) => setEditing((current) => current && { ...current, altText: event.target.value })}
                    />
                    <p className="text-xs leading-5 text-neutral-500">
                      Recomendado por accesibilidad: describí brevemente qué muestra la imagen para las personas que utilizan lectores de pantalla. No incluyas coordenadas ni ubicaciones sensibles.
                    </p>
                  </label>
                )}
                <label className="block space-y-1.5">
                  <span className="text-[10px] font-medium uppercase tracking-wide text-neutral-400">
                    Epígrafe (opcional)
                  </span>
                  <textarea
                    className={`${inputClass} min-h-20 resize-y`}
                    value={editing.caption ?? ""}
                    disabled={saving}
                    placeholder="Información complementaria"
                    onChange={(event) => setEditing((current) => current && { ...current, caption: event.target.value })}
                  />
                </label>
                <button type="button" disabled={saving || !editChanged} onClick={saveEdit} className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-primary px-4 py-2.5 text-sm font-semibold text-white hover:bg-primary-dark disabled:bg-neutral-700 disabled:text-neutral-400">
                  <Save className="h-4 w-4" />
                  {editing.kind === "IMAGE" ? "Guardar datos de la imagen" : "Guardar datos del video"}
                </button>
              </div>
            </div>
          )}

          {showYoutubeForm && (
            <div className={editing ? "border-t border-neutral-800 pt-4" : ""}>
              <div className="flex items-center justify-between gap-3">
                <h3 className="inline-flex items-center gap-2 text-sm font-semibold text-neutral-100">
                  <LinkIcon className="h-4 w-4" />
                  Agregar video de YouTube
                </h3>
                <button
                  type="button"
                  onClick={() => {
                    setShowYoutubeForm(false);
                    setYoutubeForm(emptyForm);
                  }}
                  className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-neutral-700 text-neutral-200 hover:bg-neutral-800"
                  aria-label="Cerrar formulario de video"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              <div className="mt-3 space-y-3">
                <input
                  className={inputClass}
                  value={youtubeForm.youtubeUrl}
                  disabled={saving}
                  placeholder="https://www.youtube.com/watch?v=..."
                  onChange={(event) => setYoutubeForm((current) => ({ ...current, youtubeUrl: event.target.value }))}
                />
                <textarea
                  className={`${inputClass} min-h-20 resize-y`}
                  value={youtubeForm.caption}
                  disabled={saving}
                  placeholder="Epigrafe opcional"
                  onChange={(event) => setYoutubeForm((current) => ({ ...current, caption: event.target.value }))}
                />
                <button type="button" disabled={saving || !youtubeForm.youtubeUrl.trim()} onClick={addYoutube} className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-primary px-4 py-2.5 text-sm font-semibold text-white hover:bg-primary-dark disabled:bg-neutral-700 disabled:text-neutral-400">
                  <Plus className="h-4 w-4" />
                  Agregar video
                </button>
              </div>
            </div>
          )}
        </aside>
        )}
      </div>
    </section>
  );
}
