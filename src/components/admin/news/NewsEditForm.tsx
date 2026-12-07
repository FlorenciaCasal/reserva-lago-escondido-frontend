"use client";

import React from "react";
import { EditorialVersionProvider, useEditingCoordinator, useEditorialVersion } from "@/components/admin/EditorialVersionContext";
import { formatAdminDateTime } from "@/lib/admin-date-time";
import { useToast } from "@/components/ui/Toast";
import EditorialReloadNotice from "@/components/admin/EditorialReloadNotice";
import { EditorialHttpError, editorialErrorMessage } from "@/lib/editorial-http";
import ContentUnavailable from "@/components/admin/ContentUnavailable";
import OriginalEditorialLock, { useOriginalEditorialLock } from "@/components/admin/OriginalEditorialLock";
import { uploadDraftMedia, attachDraftMedia } from "@/services/editorialProposals";
import Link from "next/link";
import { Eye, EyeOff, Save, Upload } from "lucide-react";
import { parseYouTubeVideoId, getYouTubeEmbedUrl } from "@/lib/youtube";
import NewsGalleryManager from "@/components/admin/news/NewsGalleryManager";
import NewsSocialManager from "@/components/admin/news/NewsSocialManager";
import { createNews, getAdminNews, updateNews, uploadNewsImage, uploadNewsVideo } from "@/services/news";
import type { News, NewsStatus, UpdateNewsInput } from "@/types/news";

type NewsForm = Omit<UpdateNewsInput, "expectedRevision">;

const inputClass =
  "w-full rounded-lg border border-neutral-700 bg-neutral-950 px-3 py-2 text-sm text-neutral-100 outline-none transition placeholder:text-neutral-500 focus:border-primary focus:ring-2 focus:ring-primary/20 disabled:opacity-90";

const newsStatusOptions: Record<NewsStatus, Array<{ value: NewsStatus; label: string }>> = {
  DRAFT: [
    { value: "DRAFT", label: "Borrador" },
    { value: "PUBLISHED", label: "Publicado" },
  ],
  PUBLISHED: [
    { value: "PUBLISHED", label: "Publicado" },
    { value: "ARCHIVED", label: "Archivado" },
  ],
  ARCHIVED: [
    { value: "ARCHIVED", label: "Archivado" },
    { value: "PUBLISHED", label: "Publicado" },
  ],
};

function slugify(value: string) {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 160);
}

function getPublicUrl(value?: string | null) {
  const url = value?.trim();
  if (!url) return "";
  if (url.startsWith("/") || url.startsWith("https://") || url.startsWith("http://")) return url;
  return "";
}

function isInvalidLocalUrl(value?: string | null) {
  const url = value?.trim();
  return Boolean(url) && !getPublicUrl(url);
}

type Props = {
  newsId?: string;
  isAdmin?: boolean;
  isManager?: boolean;
  isEditor?: boolean;
  readOnly?: boolean;
};

const emptyForm: NewsForm = {
  title: "",
  summary: "",
  content: "",
  slug: "",
  imageAssetId: null,
  imageUrl: "",
  videoAssetId: null,
  videoUrl: "",
  editorialDate: "",
  status: "DRAFT",
};

function newsToForm(data: News): NewsForm {
  return {
    title: data.title,
    summary: data.summary,
    content: data.content,
    slug: data.slug,
    imageAssetId: data.imageAssetId ?? null,
    imageUrl: data.imageUrl ?? "",
    videoAssetId: data.videoAssetId ?? null,
    videoUrl: data.videoUrl ?? "",
    editorialDate: data.editorialDate ?? "",
    status: data.status,
  };
}

function comparableForm(value: NewsForm) {
  return {
    title: value.title,
    summary: value.summary,
    content: value.content,
    slug: value.slug,
    imageAssetId: value.imageAssetId ?? null,
    imageUrl: getPublicUrl(value.imageUrl),
    videoAssetId: value.videoAssetId ?? null,
    videoUrl: getPublicUrl(value.videoUrl),
    editorialDate: value.editorialDate ?? "",
    status: value.status ?? "DRAFT",
  };
}

export default function NewsEditForm(props: Props) {
  return <NewsEditor key={(props.newsId ?? "new") + String(props.isEditor) + String(props.readOnly)} {...props} />;
}

function NewsEditor({ newsId, isAdmin = false, isManager = false, isEditor = false, readOnly = false }: Props) {
  const canPublish = isAdmin || isManager;
  const toast = useToast();
  const [news, setNews] = React.useState<News | null>(null);
  const isCreate = !newsId && !news;
  const [loading, setLoading] = React.useState(!isCreate);
  const [saving, setSaving] = React.useState(false);
  const [uploadingImage, setUploadingImage] = React.useState(false);
  const [uploadingVideo, setUploadingVideo] = React.useState(false);
  const coordinator = useEditingCoordinator({ mode: isEditor ? "own-draft" : "direct", contentType: "NEWS", contentId: newsId ?? news?.id ?? "new" });
  const versionState = useEditorialVersion(coordinator);
  const [reloadKey, setReloadKey] = React.useState(0);
  const editorialLock = useOriginalEditorialLock("NEWS", news?.id, reloadKey);
  const [form, setForm] = React.useState<NewsForm>(emptyForm);
  const [cleanForm, setCleanForm] = React.useState<NewsForm>(emptyForm);
  const [error, setError] = React.useState<string | null>(null);
  const [loadStatus, setLoadStatus] = React.useState<number | undefined>();
  const [success, setSuccess] = React.useState<string | null>(null);
  React.useEffect(() => { if (error && (!newsId || news)) toast(error, undefined, "error"); }, [error, newsId, news, toast]);
  React.useEffect(() => { if (success) toast(success, undefined, "success"); }, [success, toast]);

  React.useEffect(() => {
    if (!success) return;

    const timeout = window.setTimeout(() => setSuccess(null), 3500);
    return () => window.clearTimeout(timeout);
  }, [success]);

  React.useEffect(() => {
    if (!newsId) return;
    let active = true;
    getAdminNews(newsId).then((data) => {
      if (!active) return;
      coordinator.replaceFromLoadedData(data.editorialRevision, () => {
        const nextForm = newsToForm(data);
        setNews(data);
        setForm(nextForm);
        setCleanForm(nextForm);
      });
    }).catch((error) => { if (active) { setLoadStatus(error instanceof EditorialHttpError ? error.status : undefined); setError("No se pudo cargar la novedad."); } })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [newsId, coordinator]);

  async function reloadExplicitly() {
    if (versionState.busy || saving || uploadingImage || uploadingVideo) return;
    if (!readOnly && !window.confirm("¿Recargar los datos? Se reemplazarán todos los cambios locales de esta pantalla, incluidos los gestores.")) return;
    if (!newsId && !news) return;
    setSaving(true);
    try {
      const data = await getAdminNews(newsId ?? news!.id);
      coordinator.replaceFromLoadedData(data.editorialRevision, () => {
        const nextForm = newsToForm(data);
        setNews(data);
        setForm(nextForm);
        setCleanForm(nextForm);
      });
      setReloadKey((key) => key + 1);
      setError(null); setSuccess("Datos recargados.");
    } catch (error) { setError(editorialErrorMessage(error, "No se pudo recargar el contenido.")); }
    finally { setSaving(false); }
  }


  React.useEffect(() => {
    if (!newsId && news && versionState.version === null) coordinator.replaceFromLoadedData(news.editorialRevision, () => {});
  }, [newsId, news, coordinator, versionState.version]);

  if (loading) {
    return <div className="mx-auto max-w-7xl px-4 py-8 text-neutral-300">Cargando novedad...</div>;
  }
  if (newsId && !news) return <ContentUnavailable type="novedad" status={loadStatus} />;


  const baseStatus = news?.status ?? "DRAFT";
  const currentStatus = form.status ?? baseStatus;
  const statusOptions = isEditor && (isCreate || news?.status === "DRAFT") ? [{ value: "DRAFT" as NewsStatus, label: "Borrador" }] : isCreate
    ? canPublish
      ? newsStatusOptions.DRAFT
      : [{ value: "DRAFT" as NewsStatus, label: "Borrador" }]
    : newsStatusOptions[baseStatus];
  const imageUrl = getPublicUrl(form.imageUrl);
  const videoUrl = getPublicUrl(form.videoUrl);
  const youtubeVideoId = parseYouTubeVideoId(videoUrl);
  const invalidImageUrl = isInvalidLocalUrl(form.imageUrl);
  const invalidVideoUrl = isInvalidLocalUrl(form.videoUrl);
  const isDirty = JSON.stringify(comparableForm(form)) !== JSON.stringify(comparableForm(cleanForm));
  const canSave =
    form.title.trim() &&
    form.summary.trim() &&
    form.content.trim() &&
    form.slug.trim() &&
    !invalidImageUrl &&
    !invalidVideoUrl;
  const consulting = readOnly || editorialLock.readOnly || Boolean(news?.pendingEditorialProposal) || Boolean(isEditor && news && news.status !== "DRAFT");

  function setField<K extends keyof NewsForm>(key: K, value: NewsForm[K]) {
    setForm((current) => ({ ...current, [key]: value }));
  }

  async function onSave() {
    if (readOnly || news?.pendingEditorialProposal || !canSave || !isDirty || saving || versionState.busy || versionState.blocked || editorialLock.readOnly) return;

    setSaving(true);
    setError(null);
    setSuccess(null);

    try {
      const payload: NewsForm = {
        title: form.title,
        summary: form.summary,
        content: form.content,
        slug: form.slug,
        imageAssetId: form.imageAssetId ?? null,
        imageUrl,
        videoAssetId: form.videoAssetId ?? null,
        videoUrl,
        removeImage: isEditor && Boolean(cleanForm.imageAssetId || cleanForm.imageUrl) && !form.imageAssetId && !imageUrl,
        removeVideo: isEditor && Boolean(cleanForm.videoAssetId || cleanForm.videoUrl) && !form.videoAssetId && !videoUrl,
        editorialDate: form.editorialDate || null,
        status: isCreate && !canPublish ? "DRAFT" : form.status,
      };
      const saved = !news && !newsId ? await coordinator.prepare(() => createNews(payload)) : await coordinator.run((context) => updateNews(newsId ?? news!.id, { ...payload, expectedRevision: context.expectedRevision }, context));
      const nextForm = newsToForm(saved);
      setNews(saved);
      setForm(nextForm);
      setCleanForm(nextForm);
      setSuccess(isCreate ? "Novedad creada correctamente." : "Novedad guardada correctamente.");
    } catch (err) {
      setError(editorialErrorMessage(err, "No se pudo guardar la novedad."));
    } finally {
      setSaving(false);
    }
  }

  async function onMainImageFileChange(file?: File) {
    if (!file || readOnly || news?.pendingEditorialProposal) return;

    setUploadingImage(true);
    setError(null);
    setSuccess(null);

    try {
      if (isEditor && !news) throw new Error("Guardá primero el borrador para habilitar la carga contextual.");
      const uploaded = isEditor && news
        ? await coordinator.sequence(async (step) => {
          const uploaded = await step((context) => uploadDraftMedia("NEWS", news!.id, "IMAGE", file, context));
          await step((context) => attachDraftMedia("NEWS", news!.id, { referenceKey: "news.image", mediaAssetId: uploaded.id }, context));
          return uploaded;
        })
        : await coordinator.prepare(() => uploadNewsImage(file));
      setForm((current) => ({
        ...current,
        imageAssetId: uploaded.id,
        imageUrl: uploaded.url,
      }));
      if (isEditor) setCleanForm((current) => current && ({ ...current, imageAssetId: uploaded.id, imageUrl: uploaded.url }));
      if (isEditor) setNews((current) => current && ({ ...current, imageAssetId: uploaded.id, imageUrl: uploaded.url }));
      setSuccess(isEditor ? "Imagen principal guardada correctamente." : "Imagen subida. Guardá la novedad para asociarla definitivamente.");
    } catch (err) {
      setError(editorialErrorMessage(err, "No se pudo subir la imagen."));
    } finally {
      setUploadingImage(false);
    }
  }

  function clearMainImage() {
    setField("imageUrl", "");
    setField("imageAssetId", null);
    setSuccess("Imagen principal quitada. Guarda la novedad para confirmar el cambio.");
  }

  async function onVideoFileChange(file?: File) {
    if (!file || isEditor || readOnly || news?.pendingEditorialProposal) return;

    setUploadingVideo(true);
    setError(null);
    setSuccess(null);

    try {
      const uploaded = await coordinator.prepare(() => uploadNewsVideo(file));
      setForm((current) => ({
        ...current,
        videoAssetId: uploaded.id,
        videoUrl: uploaded.url,
      }));
      setSuccess("Video subido. Guarda la novedad para asociarlo definitivamente.");
    } catch (err) {
      setError(editorialErrorMessage(err, "No se pudo subir el video."));
    } finally {
      setUploadingVideo(false);
    }
  }

  return (
    <EditorialVersionProvider value={coordinator}>
    <div className="mx-auto max-w-7xl space-y-6 px-2 py-4 sm:px-4">
      <header className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-xs font-medium uppercase tracking-wide text-primary-light">
            Novedades
          </p>
          <h1 className="mt-2 text-2xl font-semibold text-white sm:text-3xl">
            {isCreate ? "Crear novedad" : readOnly || news?.pendingEditorialProposal || editorialLock.proposalId || (isEditor && news?.status !== "DRAFT") ? "Consultar novedad" : "Editar novedad"}
          </h1>
          <p className="mt-2 text-sm text-neutral-400">
            {readOnly || news?.pendingEditorialProposal || editorialLock.proposalId || (isEditor && news?.status !== "DRAFT") ? "Consultá el contenido y multimedia de la novedad." : isEditor ? "Editá tu borrador y su multimedia. Un administrador se encarga de publicarlo." : "Gestioná contenido, publicación, imagen principal, video y galería."}
          </p>
        </div>
        <div className="flex flex-col gap-2 sm:flex-row">
          {news && (
            <a
              href="#news-gallery"
              className="inline-flex items-center justify-center rounded-lg border border-neutral-700 px-4 py-2.5 text-sm font-semibold text-neutral-100 hover:bg-neutral-800"
            >
              Galeria
            </a>
          )}
          <Link
            href="/admin/novedades"
            className="inline-flex items-center justify-center rounded-lg border border-neutral-700 px-4 py-2.5 text-sm font-semibold text-neutral-100 hover:bg-neutral-800"
          >
            {readOnly ? "Volver al listado" : "Cancelar"}
          </Link>
        </div>
      </header>

      <EditorialReloadNotice blocked={versionState.blocked} busy={saving || versionState.busy} onReload={reloadExplicitly} href={news ? `/novedades/${news.slug}` : "/admin/novedades"} />
      <OriginalEditorialLock {...editorialLock} pending={news?.pendingEditorialProposal} onReload={reloadExplicitly} />
      {news && <p className="text-sm text-neutral-400">Creada por: {news.createdByName || "Autor no disponible"}. Última modificación: {news.updatedByName || news.createdByName || "Autor no disponible"}.</p>}
      {isEditor && news?.status !== "DRAFT" && <p className="text-sm text-amber-200">{news?.pendingEditorialProposal || editorialLock.proposalId ? "Podés consultar el original, pero no modificarlo hasta que se resuelva la propuesta editorial pendiente." : "Consulta del original. Para proponer cambios sobre un contenido publicado, iniciá una propuesta desde el listado."}</p>}
      <fieldset disabled={readOnly || editorialLock.readOnly || news?.pendingEditorialProposal || (isEditor && news?.status !== "DRAFT")} className="contents">
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_360px]">
        <section className="rounded-xl border border-neutral-800 bg-neutral-950 p-4">
          <div className="space-y-5">
            <label className="block space-y-1">
              <span className="text-xs font-medium uppercase tracking-wide text-neutral-400">
                Titulo de la novedad
              </span>
              <input
                className={inputClass}
                value={form.title}
                disabled={versionState.busy || saving || uploadingImage || uploadingVideo}
                onChange={(event) => {
                  const title = event.target.value;
                  setForm((current) => ({
                    ...current,
                    title,
                    slug: current.slug ? current.slug : slugify(title),
                  }));
                }}
              />
            </label>

            <label className="block space-y-1">
              <span className="text-xs font-medium uppercase tracking-wide text-neutral-400">
                Resumen corto
              </span>
              <textarea
                className={`${inputClass} min-h-24 resize-y`}
                value={form.summary}
                disabled={versionState.busy || saving || uploadingImage || uploadingVideo}
                onChange={(event) => setField("summary", event.target.value)}
              />
            </label>

            <label className="block space-y-1">
              <span className="text-xs font-medium uppercase tracking-wide text-neutral-400">
                Contenido
              </span>
              <textarea
                className={`${inputClass} min-h-80 resize-y leading-relaxed`}
                value={form.content}
                disabled={versionState.busy || saving || uploadingImage || uploadingVideo}
                onChange={(event) => setField("content", event.target.value)}
              />
            </label>
          </div>
        </section>

        <aside className="space-y-6">
          <section className="rounded-xl border border-neutral-800 bg-neutral-950 p-4">
            <h2 className="text-sm font-semibold uppercase tracking-wide text-primary-light">
              Configuracion
            </h2>
            <div className="mt-4 space-y-4">
              <div className={`${consulting ? "hidden" : "block"} space-y-1`}>
                <span className="text-xs font-medium uppercase tracking-wide text-neutral-400">
                  Estado
                </span>
                {isEditor ? <p className="rounded-lg border border-neutral-700 bg-neutral-900 px-3 py-2 text-sm text-neutral-100">Borrador</p> : <select
                  className={inputClass}
                  value={currentStatus}
                  disabled={versionState.busy || saving || uploadingImage || uploadingVideo}
                  onChange={(event) => setField("status", event.target.value as NewsStatus)}
                >
                  {statusOptions.map((option) => (
                    <option key={option.value} value={option.value}>
                      {option.label}
                    </option>
                  ))}
                </select>}
                {isEditor && (
                  <p className="text-xs text-neutral-500">
                    Un administrador podrá publicar esta novedad después de guardarla.
                  </p>
                )}
              </div>
              <label className="block space-y-1">
                <span className="text-xs font-medium uppercase tracking-wide text-neutral-400">
                  Fecha de la noticia/evento
                </span>
                <input
                  type="date"
                  className={inputClass}
                  value={form.editorialDate ?? ""}
                  disabled={versionState.busy || saving || uploadingImage || uploadingVideo}
                  onChange={(event) => setField("editorialDate", event.target.value || null)}
                />
              </label>
            </div>
          </section>

          <section className="rounded-xl border border-neutral-800 bg-neutral-950 p-4">
            <h2 className="text-sm font-semibold uppercase tracking-wide text-primary-light">
              Multimedia
            </h2>
            <div className="mt-4 space-y-5">
              <label className={`${consulting ? "hidden" : "block"} space-y-2`}>
                <span className="text-xs font-medium uppercase tracking-wide text-neutral-400">
                  Imagen principal
                </span>
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp,image/heic,image/heif,.heic,.heif"
                  disabled={versionState.busy || saving || uploadingImage || uploadingVideo}
                  className="sr-only"
                  onChange={(event) => onMainImageFileChange(event.target.files?.[0])}
                />
                <span className="inline-flex w-full cursor-pointer items-center justify-center rounded-lg border border-neutral-700 bg-neutral-900 px-4 py-2.5 text-sm font-semibold text-neutral-100 transition hover:bg-neutral-800 aria-disabled:pointer-events-none aria-disabled:opacity-60" aria-disabled={versionState.busy || saving || uploadingImage || uploadingVideo}>
                  {imageUrl ? "Cambiar imagen" : "Seleccionar imagen"}
                </span>
                {uploadingImage && <p className="text-xs text-neutral-400">Subiendo imagen...</p>}
                {imageUrl && (
                  <button type="button" disabled={versionState.busy || saving || uploadingImage || uploadingVideo} onClick={clearMainImage} className="text-left text-xs font-semibold text-neutral-500 hover:text-red-200 disabled:opacity-50">Quitar imagen</button>
                )}
              </label>

              {imageUrl && (
                <div className="flex h-40 justify-center overflow-hidden rounded-lg border border-neutral-800 bg-neutral-950">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={imageUrl} alt={form.title} className="block h-auto max-h-full max-w-full w-auto object-contain" />
                </div>
              )}

              <label className={`${consulting ? "hidden" : "block"} space-y-1`}>
                <span className="text-xs font-medium uppercase tracking-wide text-neutral-400">
                  Video opcional
                </span>
                <input
                  type="file"
                  accept="video/mp4"
                  hidden={isEditor}
                  disabled={versionState.busy || saving || uploadingImage || uploadingVideo}
                  className="block w-full text-sm text-neutral-300 file:mr-3 file:rounded-lg file:border-0 file:bg-neutral-800 file:px-3 file:py-2 file:text-sm file:font-semibold file:text-neutral-100 hover:file:bg-neutral-700 disabled:opacity-60"
                  onChange={(event) => onVideoFileChange(event.target.files?.[0])}
                />
                {uploadingVideo && <p className="text-xs text-neutral-400">Subiendo video...</p>}
              </label>

              <label className={`${consulting ? "hidden" : "block"} space-y-1 text-xs text-neutral-400`}>Video de YouTube
                <input className={inputClass} value={form.videoAssetId ? "" : form.videoUrl ?? ""} placeholder="https://www.youtube.com/watch?v=..." onChange={(event) => setForm((current) => ({ ...current, videoUrl: event.target.value, videoAssetId: null }))} />
              </label>
              {youtubeVideoId ? <iframe title="Video de YouTube" src={getYouTubeEmbedUrl(youtubeVideoId)} className="aspect-video w-full rounded-lg border border-neutral-800" allowFullScreen /> : videoUrl && (
                <video controls className="aspect-video w-full rounded-lg border border-neutral-800">
                  <source src={videoUrl} type="video/mp4" />
                </video>
              )}
            </div>
          </section>

          <section className="rounded-xl border border-neutral-800 bg-neutral-950 p-4">
            <label className="block space-y-1">
              <span className="text-xs font-medium uppercase tracking-wide text-neutral-400">
                Slug
              </span>
              <input
                className={inputClass}
                value={form.slug}
                disabled={versionState.busy || saving || uploadingImage || uploadingVideo}
                onChange={(event) => setField("slug", slugify(event.target.value))}
              />
            </label>
          </section>

          <section hidden={readOnly} className="rounded-xl border border-primary/40 bg-primary/10 p-3">
            <p className="mb-3 text-xs leading-5 text-neutral-300">
              Guarda los datos principales. La galeria se gestiona por separado despues de crear la novedad.
            </p>
            <button
              type="button"
              disabled={versionState.blocked || versionState.busy || !canSave || !isDirty || saving || uploadingImage || uploadingVideo}
              onClick={onSave}
              className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-primary px-4 py-3 text-sm font-semibold text-white shadow-lg shadow-primary/10 transition hover:bg-primary-dark disabled:bg-neutral-700 disabled:text-neutral-400 disabled:shadow-none"
            >
              <Save className="h-4 w-4" aria-hidden="true" />
              {saving ? "Guardando..." : isCreate ? "Guardar novedad" : "Guardar cambios"}
            </button>
          </section>
        </aside>
      </div>

      <div className="flex flex-wrap gap-2 text-xs text-neutral-400">
        <span className="inline-flex items-center gap-1">
          {currentStatus === "PUBLISHED" ? <Eye className="h-3 w-3" /> : <EyeOff className="h-3 w-3" />}
          {newsStatusOptions[currentStatus][0]?.label ?? currentStatus}
        </span>
        {news?.updatedAt && <span>Última modificación: {formatAdminDateTime(news.updatedAt)}</span>}
      </div>

      {!news && (
        <div className="rounded-xl border border-neutral-800 bg-neutral-950/70 p-4 text-sm leading-6 text-neutral-300">
          Para cargar galeria, primero guarda la novedad.
        </div>
      )}

      <fieldset key={reloadKey} disabled={saving || uploadingImage || uploadingVideo || versionState.busy || versionState.blocked} className="contents">
      {news && <NewsGalleryManager newsId={news.id} readOnly={consulting} />}
      </fieldset>

      {(uploadingImage || uploadingVideo) && (
        <div className="fixed bottom-4 right-4 inline-flex items-center gap-2 rounded-lg border border-neutral-700 bg-neutral-950 px-4 py-3 text-sm text-neutral-200 shadow-xl">
          <Upload className="h-4 w-4 animate-pulse" aria-hidden="true" />
          Subiendo archivo
        </div>
      )}
      </fieldset>
      {news && <fieldset disabled={!consulting && (saving || uploadingImage || uploadingVideo || versionState.busy || versionState.blocked)} className="contents">
        <NewsSocialManager key={reloadKey} news={news} readOnly={consulting} />
      </fieldset>}
    </div>
    </EditorialVersionProvider>
  );
}
