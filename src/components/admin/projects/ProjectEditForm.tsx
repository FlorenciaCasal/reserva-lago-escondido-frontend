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
import { Eye, EyeOff, Save, Star } from "lucide-react";
import ProjectAdvancesManager from "@/components/admin/projects/ProjectAdvancesManager";
import ProjectDocumentsManager from "@/components/admin/projects/ProjectDocumentsManager";
import ProjectGalleryManager from "@/components/admin/projects/ProjectGalleryManager";
import { getYouTubeThumbnailUrl, parseYouTubeVideoId } from "@/lib/youtube";
import {
  getAdminProject,
  updateProject,
  uploadProjectImage,
} from "@/services/projects";
import type { Project, ProjectStatus, UpdateProjectInput } from "@/types/project";

type ProjectForm = Omit<UpdateProjectInput, "expectedRevision">;

const inputClass =
  "w-full rounded-lg border border-neutral-700 bg-neutral-950 px-3 py-2 text-sm text-neutral-100 outline-none transition placeholder:text-neutral-500 focus:border-primary focus:ring-2 focus:ring-primary/20 disabled:opacity-90";

type MainMediaType = "IMAGE" | "YOUTUBE";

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

const projectStatusOptions: Record<ProjectStatus, Array<{ value: ProjectStatus; label: string }>> = {
  DRAFT: [
    { value: "DRAFT", label: "Borrador" },
    { value: "PUBLISHED", label: "Publicado" },
    { value: "ARCHIVED", label: "Archivado" },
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

function projectToForm(data: Project): ProjectForm {
  return {
    title: data.title,
    summary: data.summary,
    content: data.content,
    slug: data.slug,
    imageAssetId: data.imageAssetId ?? null,
    imageUrl: data.imageUrl ?? "",
    videoAssetId: data.videoAssetId ?? null,
    videoUrl: data.videoUrl ?? "",
    featured: data.featured,
    status: data.status,
  };
}

function getMainMediaType(data: { videoUrl?: string | null }): MainMediaType {
  return getPublicUrl(data.videoUrl) ? "YOUTUBE" : "IMAGE";
}

function comparableForm(value: ProjectForm) {
  return {
    title: value.title,
    summary: value.summary,
    content: value.content,
    slug: value.slug,
    imageAssetId: value.imageAssetId ?? null,
    imageUrl: getPublicUrl(value.imageUrl),
    videoAssetId: value.videoAssetId ?? null,
    videoUrl: getPublicUrl(value.videoUrl),
    featured: Boolean(value.featured),
    status: value.status,
  };
}

export default function ProjectEditForm(props: { projectId: string; isEditor?: boolean; readOnly?: boolean }) {
  return <ProjectEditor key={props.projectId + String(props.isEditor) + String(props.readOnly)} {...props} />;
}

function ProjectEditor({ projectId, isEditor = false, readOnly = false }: { projectId: string; isEditor?: boolean; readOnly?: boolean }) {
  const toast = useToast();
  const [loading, setLoading] = React.useState(true);
  const [saving, setSaving] = React.useState(false);
  const [uploadingImage, setUploadingImage] = React.useState(false);
  const [project, setProject] = React.useState<Project | null>(null);
  const coordinator = useEditingCoordinator({ mode: isEditor ? "own-draft" : "direct", contentType: "PROJECT", contentId: projectId });
  const versionState = useEditorialVersion(coordinator);
  const [reloadKey, setReloadKey] = React.useState(0);
  const editorialLock = useOriginalEditorialLock("PROJECT", project?.id, reloadKey);
  const [form, setForm] = React.useState<ProjectForm | null>(null);
  const [cleanForm, setCleanForm] = React.useState<ProjectForm | null>(null);
  const [mainMediaType, setMainMediaType] = React.useState<MainMediaType>("IMAGE");
  const [cleanMainMediaType, setCleanMainMediaType] = React.useState<MainMediaType>("IMAGE");
  const [error, setError] = React.useState<string | null>(null);
  const [loadStatus, setLoadStatus] = React.useState<number | undefined>();
  const [success, setSuccess] = React.useState<string | null>(null);
  React.useEffect(() => { if (error && project) toast(error, undefined, "error"); }, [error, project, toast]);
  React.useEffect(() => { if (success) toast(success, undefined, "success"); }, [success, toast]);

  React.useEffect(() => {
    if (!success) return;

    const timeout = window.setTimeout(() => setSuccess(null), 3500);
    return () => window.clearTimeout(timeout);
  }, [success]);

  React.useEffect(() => {

    let active = true;
    getAdminProject(projectId).then((data) => {
      if (!active) return;
      coordinator.replaceFromLoadedData(data.editorialRevision, () => {
        const nextForm = projectToForm(data);
        setProject(data);
        setForm(nextForm);
        setCleanForm(nextForm);
        const nextMediaType = getMainMediaType(data);
        setMainMediaType(nextMediaType);
        setCleanMainMediaType(nextMediaType);
      });
    }).catch((error) => { if (active) { setLoadStatus(error instanceof EditorialHttpError ? error.status : undefined); setError("No se pudo cargar el proyecto."); } })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [projectId, coordinator]);

  async function reloadExplicitly() {
    if (versionState.busy || saving || uploadingImage) return;
    if (!readOnly && !window.confirm("¿Recargar los datos? Se reemplazarán todos los cambios locales de esta pantalla, incluidos los gestores.")) return;

    setSaving(true);
    try {
      const data = await getAdminProject(projectId);
      coordinator.replaceFromLoadedData(data.editorialRevision, () => {
        const nextForm = projectToForm(data);
        setProject(data);
        setForm(nextForm);
        setCleanForm(nextForm);
        const nextMediaType = getMainMediaType(data);
        setMainMediaType(nextMediaType);
        setCleanMainMediaType(nextMediaType);
      });
      setReloadKey((key) => key + 1);
      setError(null); setSuccess("Datos recargados.");
    } catch (error) { setError(editorialErrorMessage(error, "No se pudo recargar el contenido.")); }
    finally { setSaving(false); }
  }


  if (loading) {
    return <div className="mx-auto max-w-7xl px-4 py-8 text-neutral-300">Cargando proyecto...</div>;
  }

  if (!form || !project) {
    return <ContentUnavailable type="proyecto" status={loadStatus} />;
  }


  const currentStatus = form.status ?? project.status;
  const imageUrl = getPublicUrl(form.imageUrl);
  const videoUrl = getPublicUrl(form.videoUrl);
  const youtubeVideoId = parseYouTubeVideoId(videoUrl);
  const invalidImageUrl = isInvalidLocalUrl(form.imageUrl);
  const isLegacyMediaVideo = Boolean(form.videoAssetId) || videoUrl.startsWith("/api/media/");
  const hasInvalidMainYoutubeUrl =
    mainMediaType === "YOUTUBE" && Boolean(videoUrl) && !isLegacyMediaVideo && !youtubeVideoId;
  const isDirty = cleanForm
    ? JSON.stringify({ mainMediaType, form: comparableForm(form) }) !==
      JSON.stringify({ mainMediaType: cleanMainMediaType, form: comparableForm(cleanForm) })
    : false;
  const canSave =
    form.title.trim() &&
    form.summary.trim() &&
    form.content.trim() &&
    form.slug.trim() &&
    !invalidImageUrl &&
    !hasInvalidMainYoutubeUrl;
  const consulting = readOnly || editorialLock.readOnly || project.pendingEditorialProposal || (isEditor && project.status !== "DRAFT");

  function setField<K extends keyof ProjectForm>(key: K, value: ProjectForm[K]) {
    setForm((current) => (current ? { ...current, [key]: value } : current));
  }

  async function onSave() {
    if (!form) return;
    if (readOnly || project?.pendingEditorialProposal || !canSave || !isDirty || saving || versionState.busy || versionState.blocked || editorialLock.readOnly) return;

    setSaving(true);
    setError(null);
    setSuccess(null);

    try {
      const changedMediaType = mainMediaType !== cleanMainMediaType;
      const nextImageId = changedMediaType && mainMediaType !== "IMAGE" ? null : form.imageAssetId ?? null;
      const nextImageUrl = changedMediaType && mainMediaType !== "IMAGE" ? null : imageUrl;
      const nextVideoId = changedMediaType && mainMediaType !== "YOUTUBE" ? null : form.videoAssetId ?? null;
      const nextVideoUrl = changedMediaType && mainMediaType !== "YOUTUBE" ? null : videoUrl;
      const payload: ProjectForm = {
        title: form.title,
        summary: form.summary,
        content: form.content,
        slug: form.slug,
        imageAssetId: nextImageId,
        imageUrl: nextImageUrl,
        videoAssetId: nextVideoId,
        videoUrl: nextVideoUrl,
        removeImage: isEditor && Boolean(cleanForm?.imageAssetId || cleanForm?.imageUrl) && !nextImageId && !nextImageUrl,
        removeVideo: isEditor && Boolean(cleanForm?.videoAssetId || cleanForm?.videoUrl) && !nextVideoId && !nextVideoUrl,
        featured: form.featured,
        status: form.status,
      };
      const updated = await coordinator.run((context) => updateProject(projectId, { ...payload, expectedRevision: context.expectedRevision }, context));
      const nextForm = projectToForm(updated);
      const nextMediaType = getMainMediaType(updated);
      setProject(updated);
      setForm(nextForm);
      setCleanForm(nextForm);
      setMainMediaType(nextMediaType);
      setCleanMainMediaType(nextMediaType);
      setSuccess("Proyecto guardado correctamente.");
    } catch (err) {
      setError(editorialErrorMessage(err, "No se pudo guardar el contenido."));
    } finally {
      setSaving(false);
    }
  }

  async function onMainImageFileChange(file?: File) {
    if (!file || readOnly || project?.pendingEditorialProposal) return;

    setUploadingImage(true);
    setError(null);
    setSuccess(null);

    try {
      if (isEditor && !project) throw new Error("Guardá primero el borrador para habilitar la carga contextual.");
      const uploaded = isEditor && project
        ? await coordinator.sequence(async (step) => {
          const uploaded = await step((context) => uploadDraftMedia("PROJECT", projectId, "IMAGE", file, context));
          await step((context) => attachDraftMedia("PROJECT", projectId, { referenceKey: "project.image", mediaAssetId: uploaded.id }, context));
          return uploaded;
        })
        : await coordinator.prepare(() => uploadProjectImage(file));
      setForm((current) =>
        current
          ? {
              ...current,
              imageAssetId: uploaded.id,
              imageUrl: uploaded.url,
            }
          : current
      );
      setMainMediaType("IMAGE");
      if (isEditor) setCleanForm((current) => current && ({ ...current, imageAssetId: uploaded.id, imageUrl: uploaded.url }));
      if (isEditor) setProject((current) => current && ({ ...current, imageAssetId: uploaded.id, imageUrl: uploaded.url }));
      setSuccess(isEditor ? "Imagen principal guardada correctamente." : "Imagen subida. Guardá los datos del proyecto para asociarla definitivamente.");
    } catch (err) {
      setError(editorialErrorMessage(err, "No se pudo subir la imagen."));
    } finally {
      setUploadingImage(false);
    }
  }
  function clearMainImage() {
    setField("imageUrl", "");
    setField("imageAssetId", null);
    setSuccess("Imagen principal quitada. Guarda los datos del proyecto para confirmar el cambio.");
  }

  function clearMainVideo() {
    setField("videoUrl", "");
    setField("videoAssetId", null);
    setSuccess("Video principal quitado. Guarda los datos del proyecto para confirmar el cambio.");
  }

  return (
    <EditorialVersionProvider value={coordinator}>
    <div className="mx-auto max-w-7xl space-y-6 px-2 py-4 sm:px-4">
      <header className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-xs font-medium uppercase tracking-wide text-primary-light">
            Proyectos
          </p>
          <h1 className="mt-2 text-2xl font-semibold text-white sm:text-3xl">
            {readOnly || project.pendingEditorialProposal || editorialLock.proposalId || (isEditor && project.status !== "DRAFT") ? "Consultar proyecto" : "Editar proyecto"}
          </h1>
          <p className="mt-2 text-sm text-neutral-400">
            {readOnly || project.pendingEditorialProposal || editorialLock.proposalId || (isEditor && project.status !== "DRAFT") ? "Consultá la información y multimedia del proyecto." : isEditor ? "Editá tu borrador, sus documentos, avances y multimedia. Un administrador se encarga de publicarlo." : "Gestioná información, estado, destacado y multimedia principal."}
          </p>
        </div>
        <div className="flex flex-col gap-2 sm:flex-row">
          <a
            href="#project-gallery"
            className="inline-flex items-center justify-center rounded-lg border border-neutral-700 px-4 py-2.5 text-sm font-semibold text-neutral-100 hover:bg-neutral-800"
          >
            Galeria
          </a>
          <a
            href="#project-documents"
            className="inline-flex items-center justify-center rounded-lg border border-neutral-700 px-4 py-2.5 text-sm font-semibold text-neutral-100 hover:bg-neutral-800"
          >
            Documentos
          </a>
          <a
            href="#project-advances"
            className="inline-flex items-center justify-center rounded-lg border border-neutral-700 px-4 py-2.5 text-sm font-semibold text-neutral-100 hover:bg-neutral-800"
          >
            Avances
          </a>
          <Link
            href="/admin/proyectos"
            className="inline-flex items-center justify-center rounded-lg border border-neutral-700 px-4 py-2.5 text-sm font-semibold text-neutral-100 hover:bg-neutral-800"
          >
            {readOnly ? "Volver al listado" : "Cancelar"}
          </Link>
        </div>
      </header>

      <EditorialReloadNotice blocked={versionState.blocked} busy={saving || versionState.busy} onReload={reloadExplicitly} href={`/proyectos/${project.slug}`} />
      <OriginalEditorialLock {...editorialLock} pending={project.pendingEditorialProposal} onReload={reloadExplicitly} />
      {project && <p className="text-sm text-neutral-400">Creado por: {project.createdByName || "Autor no disponible"}. Última modificación: {project.updatedByName || project.createdByName || "Autor no disponible"}.</p>}
      {isEditor && project?.status !== "DRAFT" && <p className="text-sm text-amber-200">{project.pendingEditorialProposal || editorialLock.proposalId ? "Podés consultar el original, pero no modificarlo hasta que se resuelva la propuesta editorial pendiente." : "Consulta del original. Para proponer cambios sobre un contenido publicado, iniciá una propuesta desde el listado."}</p>}
      <fieldset disabled={readOnly || editorialLock.readOnly || project.pendingEditorialProposal || (isEditor && project?.status !== "DRAFT")} className="contents">
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_360px]">
        <section className="rounded-xl border border-neutral-800 bg-neutral-950 p-4">
          <div className="space-y-5">
            <label className="block space-y-1">
              <span className="text-xs font-medium uppercase tracking-wide text-neutral-400">
                Titulo del proyecto
              </span>
              <input
                className={inputClass}
                value={form.title}
                disabled={versionState.busy || saving || uploadingImage}
                onChange={(event) => {
                  const title = event.target.value;
                  setForm((current) =>
                    current
                      ? {
                          ...current,
                          title,
                          slug: current.slug ? current.slug : slugify(title),
                        }
                      : current
                  );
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
                disabled={versionState.busy || saving || uploadingImage}
                onChange={(event) => setField("summary", event.target.value)}
              />
            </label>

            <label className="block space-y-1">
              <span className="text-xs font-medium uppercase tracking-wide text-neutral-400">
                Descripción detallada
              </span>
              <textarea
                className={`${inputClass} min-h-80 resize-y leading-relaxed`}
                value={form.content}
                disabled={versionState.busy || saving || uploadingImage}
                onChange={(event) => setField("content", event.target.value)}
              />
            </label>
          </div>
        </section>

        <aside className="space-y-6">
          {!consulting && <section className="rounded-xl border border-neutral-800 bg-neutral-950 p-4">
            <h2 className="text-sm font-semibold uppercase tracking-wide text-primary-light">
              Configuración
            </h2>
            <div className="mt-4 space-y-4">
              <div className={`${consulting ? "hidden" : "block"} space-y-1`}>
                <span className="text-xs font-medium uppercase tracking-wide text-neutral-400">
                  Estado
                </span>
                {isEditor ? <p className="rounded-lg border border-neutral-700 bg-neutral-900 px-3 py-2 text-sm text-neutral-100">Borrador</p> : <select
                  className={inputClass}
                  value={currentStatus}
                  disabled={versionState.busy || saving || uploadingImage}
                  onChange={(event) => setField("status", event.target.value as ProjectStatus)}
                >
                  {projectStatusOptions[project.status].map((option) => (
                    <option key={option.value} value={option.value}>
                      {option.label}
                    </option>
                  ))}
                </select>}
                {isEditor && <p className="text-xs text-neutral-400">Un administrador podrá publicar este proyecto.</p>}
              </div>

              {!isEditor && <label className={`${consulting ? "hidden" : "flex"} items-center gap-3 rounded-lg border border-neutral-800 bg-neutral-900 px-3 py-2 text-sm text-neutral-200`}>
                <input
                  type="checkbox"
                  checked={Boolean(form.featured)}
                  disabled={isEditor || versionState.busy || saving || uploadingImage || currentStatus === "ARCHIVED"}
                  onChange={(event) => setField("featured", event.target.checked)}
                />
                <Star className="h-4 w-4 text-primary-light" aria-hidden="true" />
                Proyecto destacado
              </label>}
            </div>
          </section>}

          <section className="rounded-xl border border-neutral-800 bg-neutral-950 p-4">
            <h2 className="text-sm font-semibold uppercase tracking-wide text-primary-light">
              Multimedia
            </h2>
            <div className="mt-4 space-y-4">

              <label className={`${consulting ? "hidden" : "block"} space-y-2`}>
                <span className="text-xs font-medium uppercase tracking-wide text-neutral-400">
                  Medio principal
                </span>
                <div className="grid grid-cols-2 overflow-hidden rounded-lg border border-neutral-700 bg-neutral-950 p-1">
                  <button
                    type="button"
                    disabled={versionState.busy || saving || uploadingImage}
                    onClick={() => setMainMediaType("IMAGE")}
                    className={`rounded-md px-3 py-2 text-sm font-semibold transition disabled:opacity-60 ${
                      mainMediaType === "IMAGE"
                        ? "bg-primary text-white"
                        : "text-neutral-300 hover:bg-neutral-900"
                    }`}
                  >
                    Imagen
                  </button>
                  <button
                    type="button"
                    disabled={versionState.busy || saving || uploadingImage}
                    onClick={() => setMainMediaType("YOUTUBE")}
                    className={`rounded-md px-3 py-2 text-sm font-semibold transition disabled:opacity-60 ${
                      mainMediaType === "YOUTUBE"
                        ? "bg-primary text-white"
                        : "text-neutral-300 hover:bg-neutral-900"
                    }`}
                  >
                    Video de YouTube
                  </button>
                </div>
              </label>

              {mainMediaType === "IMAGE" && (
                <>
                  <label className={`${consulting ? "hidden" : "block"} space-y-2`}>
                    <span className="text-xs font-medium uppercase tracking-wide text-neutral-400">
                      Imagen principal
                    </span>
                    <input
                      type="file"
                      accept="image/jpeg,image/png,image/webp,image/heic,image/heif,.heic,.heif"
                      disabled={versionState.busy || saving || uploadingImage}
                      className="sr-only"
                      onChange={(event) => onMainImageFileChange(event.target.files?.[0])}
                    />
                    <span className="inline-flex w-full cursor-pointer items-center justify-center rounded-lg border border-neutral-700 bg-neutral-900 px-4 py-2.5 text-sm font-semibold text-neutral-100 transition hover:bg-neutral-800 aria-disabled:pointer-events-none aria-disabled:opacity-60" aria-disabled={versionState.busy || saving || uploadingImage}>
                      {imageUrl ? "Cambiar imagen" : "Seleccionar imagen"}
                    </span>
                    {uploadingImage && <p className="text-xs text-neutral-400">Subiendo imagen...</p>}
                    {imageUrl && (
                      <button type="button" disabled={versionState.busy || saving || uploadingImage} onClick={clearMainImage} className="text-left text-xs font-semibold text-neutral-500 hover:text-red-200 disabled:opacity-50">Quitar imagen</button>
                    )}
                  </label>

                  {imageUrl && (
                    <figure className="overflow-hidden rounded-lg border border-neutral-800 bg-neutral-900/70">
                      <figcaption className="border-b border-neutral-800 px-3 py-2 text-[11px] font-semibold uppercase tracking-wide text-neutral-400">
                        Vista previa actual
                      </figcaption>
                      <div className="flex h-40 justify-center overflow-hidden bg-neutral-950 sm:h-48">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          src={imageUrl}
                          alt={form.title || "Imagen principal del proyecto"}
                          className="block h-auto max-h-full max-w-full w-auto object-contain"
                        />
                      </div>
                    </figure>
                  )}
                </>
              )}

              {mainMediaType === "YOUTUBE" && (
                <>
                  <label className={`${consulting ? "hidden" : "block"} space-y-1`}>
                    <span className="text-xs font-medium uppercase tracking-wide text-neutral-400">
                      Enlace de YouTube para video principal
                    </span>
                    <input
                      className={inputClass}
                      disabled={versionState.busy || saving || uploadingImage}
                      value={!form.videoAssetId && videoUrl ? videoUrl : ""}
                      placeholder="https://www.youtube.com/watch?v=..."
                      onChange={(event) => {
                        setField("videoUrl", event.target.value);
                        setField("videoAssetId", null);
                      }}
                    />
                    <p className="text-xs leading-5 text-neutral-500">
                      Al guardar, este video quedara como medio principal y la imagen principal anterior dejara de estar activa.
                    </p>
                    {hasInvalidMainYoutubeUrl && (
                      <p className="text-xs leading-5 text-yellow">
                        Pega un enlace valido de YouTube, no HTML ni iframe.
                      </p>
                    )}
                  </label>

                  {videoUrl && youtubeVideoId && (
                    <figure className="overflow-hidden rounded-lg border border-neutral-800 bg-neutral-900/70">
                      <figcaption className="border-b border-neutral-800 px-3 py-2 text-[11px] font-semibold uppercase tracking-wide text-neutral-400">
                        Video de YouTube principal
                      </figcaption>
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={getYouTubeThumbnailUrl(youtubeVideoId)}
                        alt=""
                        className="aspect-video w-full object-cover"
                      />
                    </figure>
                  )}

                  {videoUrl && isLegacyMediaVideo && !youtubeVideoId && (
                    <div className="space-y-2">
                      <video controls preload="metadata" className="aspect-video w-full rounded-lg border border-neutral-800 bg-black object-contain">
                        <source src={videoUrl} type="video/mp4" />
                      </video>
                      <p className="text-xs leading-5 text-neutral-500">
                        Video MP4 legacy. Podes conservarlo o reemplazarlo pegando un enlace de YouTube.
                      </p>
                    </div>
                  )}

                  {videoUrl && !consulting && (
                    <button type="button" disabled={versionState.busy || saving || uploadingImage} onClick={clearMainVideo} className="text-left text-xs font-semibold text-neutral-500 hover:text-red-200 disabled:opacity-50">Quitar video</button>
                  )}
                </>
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
                disabled={versionState.busy || saving || uploadingImage}
                onChange={(event) => setField("slug", slugify(event.target.value))}
              />
            </label>
          </section>
          <section hidden={readOnly} className="rounded-xl border border-primary/40 bg-primary/10 p-3">
            <p className="mb-3 text-xs leading-5 text-neutral-300">
              Guarda aca los datos principales. Galeria, documentos y avances se guardan desde sus propias secciones.
            </p>
            <button
              type="button"
              disabled={versionState.blocked || versionState.busy || !canSave || !isDirty || saving || uploadingImage}
              onClick={onSave}
              className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-primary px-4 py-3 text-sm font-semibold text-white shadow-lg shadow-primary/10 transition hover:bg-primary-dark disabled:bg-neutral-700 disabled:text-neutral-400 disabled:shadow-none"
            >
              <Save className="h-4 w-4" aria-hidden="true" />
              {saving ? "Guardando..." : "Guardar cambios"}
            </button>
          </section>
        </aside>
      </div>

      <div className="flex flex-wrap gap-2 text-xs text-neutral-400">
        <span className="inline-flex items-center gap-1">
          {currentStatus === "PUBLISHED" ? <Eye className="h-3 w-3" /> : <EyeOff className="h-3 w-3" />}
          {projectStatusOptions[currentStatus][0]?.label ?? currentStatus}
        </span>
        <span>Última modificación: {formatAdminDateTime(project.updatedAt)}</span>
      </div>

      {!readOnly && <div className="rounded-xl border border-neutral-800 bg-neutral-950/70 p-4 text-sm leading-6 text-neutral-300">
        Estas secciones se guardan por separado: usa los botones de galería, documentos y avances para crear, editar, ordenar o eliminar cada elemento.
      </div>}

      <fieldset key={reloadKey} disabled={saving || uploadingImage || versionState.busy || versionState.blocked} className="contents">
      <ProjectGalleryManager projectId={projectId} readOnly={consulting} />
      <ProjectDocumentsManager projectId={projectId} readOnly={consulting} />
      <ProjectAdvancesManager projectId={projectId} readOnly={consulting} />
      </fieldset>
      </fieldset>
    </div>
    </EditorialVersionProvider>
  );
}
