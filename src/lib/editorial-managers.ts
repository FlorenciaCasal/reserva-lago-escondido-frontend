import * as projects from "@/services/projects";
import * as news from "@/services/news";
import * as editorial from "@/services/editorialProposals";
import { proposalTextUpdate } from "./editorial-contracts";
import { EditorialVersionCoordinator, type MutationContext } from "./editorial-version";
import { parseYouTubeVideoId, getYouTubeEmbedUrl, getYouTubeThumbnailUrl } from "./youtube";
import type { EditorialProposal, EditorialMediaMutation, EditorialSnapshotGallery, SnapshotRelation } from "@/types/editorial";
import type { MediaGalleryItem, MediaGalleryItemInput, ProjectAdvance, ProjectAdvanceInput, ProjectDocument, ProjectDocumentInput } from "@/types/project";

export type ProposalAccess = { get: () => EditorialProposal; confirmed: (proposal: EditorialProposal) => void };
type Step = <T>(operation: (context: MutationContext) => Promise<T>) => Promise<T>;
function galleryInput(item: MediaGalleryItem): MediaGalleryItemInput {
  return { kind: item.kind, sourceType: item.sourceType, mediaAssetId: item.mediaAssetId, externalVideoId: item.externalVideoId, caption: item.caption, altText: item.altText, sortOrder: item.sortOrder };
}

/** A presentation key is never sent as a persisted UUID. Canonical referenceKey wins. */
export function relationKey(node: SnapshotRelation, prefix: string) {
  if (node.referenceKey) return node.referenceKey;
  if (node.id) return `${prefix}:${node.id}`;
  if (node.draftKey) return `${prefix}:new:${node.draftKey}`;
  throw new Error("La relación no incluye una identidad confirmada.");
}
export function advanceKey(node: SnapshotRelation) {
  if (node.id) return node.id;
  if (node.draftKey) return `new:${node.draftKey}`;
  throw new Error("El avance no incluye una identidad confirmada.");
}
export function snapshotGallery(items: EditorialSnapshotGallery[], ownerId: string, prefix: string): MediaGalleryItem[] {
  return items.map((item) => ({ ...item, id: relationKey(item, prefix), ownerId, url: item.sourceUrl,
    ...(item.externalVideoId ? { embedUrl: getYouTubeEmbedUrl(item.externalVideoId), thumbnailUrl: getYouTubeThumbnailUrl(item.externalVideoId) } : {}) }));
}

/** Routes persistence by editing identity. No proposal operation can reach an original endpoint. */
export class EditorialManagers {
  private step?: Step;
  constructor(readonly coordinator: EditorialVersionCoordinator, private access?: ProposalAccess) {}
  get identity() { return this.coordinator.identity; }
  get ownDraft() { return this.identity.mode === "own-draft"; }
  get isProposal() { return this.identity.mode === "proposal"; }
  private proposal() {
    const p = this.access?.get();
    const identity = this.identity;
    if (!p || identity.mode !== "proposal" || p.id !== identity.proposalId || p.contentId !== identity.contentId || p.contentType !== identity.contentType) throw new Error("Falta el snapshot de esta propuesta.");
    return p;
  }
  private mutate<T>(operation: (context: MutationContext) => Promise<T>) { return this.step ? this.step(operation) : this.coordinator.run(operation); }
  async batch<T>(operation: (scope: EditorialManagers) => Promise<T>) {
    if (this.step) return operation(this);
    return this.coordinator.sequence(async (step) => {
      const scope = new EditorialManagers(this.coordinator, this.access);
      scope.step = step;
      try { return await operation(scope); }
      finally { scope.step = undefined; }
    });
  }
  async upload(file: File, kind: "IMAGE" | "DOCUMENT" = "IMAGE") {
    const { contentType, contentId } = this.identity;
    if (this.isProposal) {
      const upload = () => editorial.uploadProposalMedia(this.proposal().id, kind, file);
      return this.step ? upload() : this.coordinator.prepare(upload);
    }
    if (this.ownDraft) return this.mutate((context) => editorial.uploadDraftMedia(contentType, contentId, kind, file, context));
    const upload = () => kind === "DOCUMENT" ? projects.uploadProjectDocument(file) : contentType === "PROJECT" ? projects.uploadProjectImage(file) : news.uploadNewsImage(file);
    return this.step ? upload() : this.coordinator.prepare(upload);
  }
  async media(input: Omit<EditorialMediaMutation, "expectedVersion">) {
    const p = this.proposal();
    const next = await this.mutate((context) => editorial.mutateProposalMedia(p.id, { ...input, expectedVersion: context.expectedVersion }, context));
    if (!next) throw new Error("Falta el snapshot confirmado de la mutación.");
    this.access!.confirmed(next);
    return next;
  }
  private galleryPrefix(advanceId?: string) {
    return advanceId ? `project.advance.gallery:${advanceId}` : `${this.identity.contentType === "PROJECT" ? "project" : "news"}.gallery`;
  }
  async listGallery(advanceId?: string): Promise<MediaGalleryItem[]> {
    const { contentId, contentType } = this.identity;
    if (this.isProposal) {
      const p = this.proposal();
      const advance = advanceId && p.contentType === "PROJECT" ? p.snapshot.advances.find((a) => advanceKey(a) === advanceId) : null;
      if (advanceId && !advance) throw new Error("El avance no pertenece al snapshot.");
      // El backend crea el avance con draftKey y agrega gallery recién en su primera asociación.
      const items = advance ? advance.gallery ?? [] : p.snapshot.gallery;
      if (!items) throw new Error("No se encontró la galería en el snapshot.");
      return snapshotGallery(items, contentId, this.galleryPrefix(advanceId));
    }
    return advanceId ? projects.listAdminProjectAdvanceGallery(contentId, advanceId) : contentType === "PROJECT" ? projects.listAdminProjectGallery(contentId) : news.listAdminNewsGallery(contentId);
  }
  async saveGallery(input: MediaGalleryItemInput, itemId?: string, advanceId?: string): Promise<MediaGalleryItem> {
    const { contentId, contentType } = this.identity;
    if (this.isProposal) {
      const before = await this.listGallery(advanceId);
      const referenceKey = itemId ?? `${this.galleryPrefix(advanceId)}:new`;
      const videoId = input.sourceType === "EXTERNAL_YOUTUBE" ? parseYouTubeVideoId(input.youtubeUrl || input.externalVideoId) : null;
      if (input.sourceType === "EXTERNAL_YOUTUBE" && !videoId) throw new Error("Ingresá un enlace de YouTube válido.");
      const existing = before.find((item) => item.id === itemId);
      const metadataOnly = !!existing && existing.kind === input.kind && existing.sourceType === input.sourceType && existing.mediaAssetId === input.mediaAssetId && (!videoId || existing.externalVideoId === videoId);
      await this.media({ operation: metadataOnly ? "REORDER" : "ATTACH", referenceKey, kind: input.kind, sourceType: input.sourceType,
        ...(!metadataOnly && input.mediaAssetId ? { mediaAssetId: input.mediaAssetId } : {}),
        ...(!metadataOnly && videoId ? { sourceUrl: `https://www.youtube.com/watch?v=${videoId}`, externalVideoId: videoId, externalProvider: "YOUTUBE" } : {}),
        caption: input.caption ?? "", altText: input.altText ?? "", sortOrder: input.sortOrder ?? existing?.sortOrder });
      const after = await this.listGallery(advanceId);
      const result = itemId ? after.find((i) => i.id === itemId) : after.find((i) => !before.some((old) => old.id === i.id));
      if (!result) throw new Error("La respuesta no incluye la relación confirmada.");
      return result;
    }
    return this.mutate((context) => advanceId
      ? itemId ? projects.updateProjectAdvanceGalleryItem(contentId, advanceId, itemId, input, context) : projects.createProjectAdvanceGalleryItem(contentId, advanceId, input, context)
      : contentType === "PROJECT"
        ? itemId ? projects.updateProjectGalleryItem(contentId, itemId, input, context) : projects.createProjectGalleryItem(contentId, input, context)
        : itemId ? news.updateNewsGalleryItem(contentId, itemId, input, context) : news.createNewsGalleryItem(contentId, input, context));
  }
  async replaceDraftGallery(itemId: string, file: File, advanceId?: string) {
    return this.batch(async (scope) => {
      const asset = await scope.upload(file);
      await scope.mutate((context) => editorial.attachDraftMedia(this.identity.contentType, this.identity.contentId, { referenceKey: `${this.galleryPrefix(advanceId)}:${itemId}`, mediaAssetId: asset.id }, context));
      return asset;
    });
  }
  async replaceGallery(item: MediaGalleryItem, file: File, advanceId?: string) {
    if (this.ownDraft) return this.replaceDraftGallery(item.id, file, advanceId);
    return this.batch(async (scope) => {
      const asset = await scope.upload(file);
      await scope.saveGallery({ ...galleryInput(item), mediaAssetId: asset.id }, item.id, advanceId);
      return asset;
    });
  }
  async removeGallery(itemId: string, advanceId?: string) {
    if (this.isProposal) { await this.media({ operation: "REMOVE", referenceKey: itemId }); return; }
    const { contentId, contentType } = this.identity;
    await this.mutate((context) => advanceId ? projects.deleteProjectAdvanceGalleryItem(contentId, advanceId, itemId, context) : contentType === "PROJECT" ? projects.deleteProjectGalleryItem(contentId, itemId, context) : news.deleteNewsGalleryItem(contentId, itemId, context));
  }
  async reorderGallery(item: MediaGalleryItem, sortOrder: number, advanceId?: string) {
    if (this.isProposal) {
      await this.media({ operation: "REORDER", referenceKey: item.id, sortOrder });
      return (await this.listGallery(advanceId)).find((i) => i.id === item.id)!;
    }
    return this.saveGallery({ ...galleryInput(item), sortOrder }, item.id, advanceId);
  }
  async listDocuments(): Promise<ProjectDocument[]> {
    const p = this.isProposal ? this.proposal() : null;
    if (p) {
      if (p.contentType !== "PROJECT") throw new Error("Las novedades no admiten documentos.");
      return p.snapshot.documents.map((d) => ({ ...d, id: relationKey(d, "project.document"), projectId: p.contentId }));
    }
    return projects.listAdminProjectDocuments(this.identity.contentId);
  }
  async saveDocument(input: ProjectDocumentInput, documentId?: string): Promise<ProjectDocument> {
    if (this.isProposal) {
      const before = await this.listDocuments();
      const existing = before.find((d) => d.id === documentId);
      const metadataOnly = !!existing && existing.mediaAssetId === input.mediaAssetId;
      if (!metadataOnly && !input.mediaAssetId) throw new Error("Seleccioná un archivo subido para la propuesta.");
      await this.media({ operation: metadataOnly ? "REORDER" : "ATTACH", referenceKey: documentId ?? "project.document:new", ...(!metadataOnly ? { mediaAssetId: input.mediaAssetId! } : {}), title: input.title, description: input.description ?? "", fileType: input.fileType ?? "", sortOrder: input.sortOrder ?? existing?.sortOrder });
      const after = await this.listDocuments();
      const result = documentId ? after.find((d) => d.id === documentId) : after.find((d) => !before.some((old) => old.id === d.id));
      if (!result) throw new Error("Falta el documento confirmado.");
      return result;
    }
    if (this.ownDraft) {
      if (!input.mediaAssetId) throw new Error("Seleccioná un archivo contextual del borrador.");
      const before = await this.listDocuments();
      await this.mutate((context) => editorial.attachDraftMedia("PROJECT", this.identity.contentId, { referenceKey: `project.document:${documentId ?? "new"}`, mediaAssetId: input.mediaAssetId!, title: input.title, description: input.description ?? "", fileType: input.fileType ?? "", sortOrder: input.sortOrder }, context));
      // Read relations only; never adopt a revision from this independent read.
      const after = await this.listDocuments();
      const matches = documentId ? after.filter((d) => d.id === documentId) : after.filter((d) => !before.some((old) => old.id === d.id) && d.mediaAssetId === input.mediaAssetId);
      const result = matches.length === 1 ? matches[0] : undefined;
      if (!result) throw new Error("No se pudo identificar el documento creado. Recargá explícitamente.");
      return result;
    }
    return this.mutate((context) => documentId ? projects.updateProjectDocument(this.identity.contentId, documentId, input, context) : projects.createProjectDocument(this.identity.contentId, input, context));
  }
  async removeDocument(documentId: string) {
    if (this.isProposal) { await this.media({ operation: "REMOVE", referenceKey: documentId }); return; }
    await this.mutate((context) => this.ownDraft ? editorial.attachDraftMedia("PROJECT", this.identity.contentId, { referenceKey: `project.document:${documentId}`, operation: "REMOVE" }, context) : projects.deleteProjectDocument(this.identity.contentId, documentId, context));
  }
  async listAdvances(): Promise<ProjectAdvance[]> {
    if (!this.isProposal) return projects.listAdminProjectAdvances(this.identity.contentId);
    const p = this.proposal();
    if (p.contentType !== "PROJECT") throw new Error("Las novedades no admiten avances.");
    return p.snapshot.advances.map((a) => ({ ...a, id: advanceKey(a), projectId: p.contentId, gallery: snapshotGallery(a.gallery ?? [], p.contentId, `project.advance.gallery:${advanceKey(a)}`) }));
  }
  async saveAdvance(input: ProjectAdvanceInput, key?: string): Promise<ProjectAdvance> {
    if (!this.isProposal) {
      return this.mutate((context) => key ? projects.updateProjectAdvance(this.identity.contentId, key, input, context) : projects.createProjectAdvance(this.identity.contentId, input, context));
    }
    const p = this.proposal();
    if (p.contentType !== "PROJECT") throw new Error("Contexto inválido.");
    const fields = { advanceDate: input.advanceDate, title: input.title, description: input.description };
    if (key && !p.snapshot.advances.some((a) => advanceKey(a) === key)) throw new Error("El avance no pertenece al snapshot.");
    const next = await this.mutate((context) => {
      const update = proposalTextUpdate(p, p.snapshot, context.expectedVersion);
      if (!update.project) throw new Error("Contexto inválido.");
      update.project.advances = key ? update.project.advances.map((a) => advanceKey(a) === key ? { ...a, ...fields } : a) : [...update.project.advances, fields];
      return editorial.updateEditorialProposal(p.id, update, context);
    });
    this.access!.confirmed(next);
    const before = new Set(p.snapshot.advances.map(advanceKey));
    const result = (await this.listAdvances()).find((a) => key ? a.id === key : !before.has(a.id));
    if (!result) throw new Error("Falta el avance confirmado.");
    return result;
  }
  async removeAdvance(key: string) {
    if (this.isProposal) throw new Error("El contrato de propuestas exige conservar los avances existentes y nuevos.");
    await this.mutate((context) => projects.deleteProjectAdvance(this.identity.contentId, key, context));
  }
  async setMainMedia(kind: "image" | "video", value: File | string | null, advance?: ProjectAdvance) {
    const prefix = this.identity.contentType === "PROJECT" ? "project" : "news";
    const referenceKey = advance ? `project.advance:${advance.id}.${kind}` : `${prefix}.${kind}`;
    return this.batch(async (scope) => {
      const asset = typeof value === "object" && value !== null ? await scope.upload(value) : null;
      if (this.isProposal) {
        const videoId = typeof value === "string" ? parseYouTubeVideoId(value) : null;
        if (kind === "video" && value && !videoId) throw new Error("Ingresá un enlace de YouTube válido.");
        const p = this.proposal();
        const current = advance && p.contentType === "PROJECT" ? p.snapshot.advances.find((a) => advanceKey(a) === advance.id) : p.snapshot;
        if (kind === "video" && videoId && current?.videoAssetId) await scope.media({ operation: "REMOVE", referenceKey });
        await scope.media({ operation: value === null ? "REMOVE" : "ATTACH", referenceKey,
          ...(asset ? { mediaAssetId: asset.id } : {}),
          ...(videoId ? { sourceType: "EXTERNAL_YOUTUBE", sourceUrl: `https://www.youtube.com/watch?v=${videoId}` } : {}) });
        return;
      }
      if (this.ownDraft && asset) {
        await scope.mutate((context) => editorial.attachDraftMedia(this.identity.contentType, this.identity.contentId, { referenceKey, mediaAssetId: asset.id }, context));
        return { imageAssetId: asset.id, imageUrl: asset.url };
      }
      if (!advance) throw new Error("Esta operación requiere el formulario principal.");
      const patch = kind === "image" ? { imageAssetId: asset?.id ?? null, imageUrl: asset?.url ?? null, removeImage: value === null }
        : { videoAssetId: null, videoUrl: value as string | null, removeVideo: value === null };
      const input: ProjectAdvanceInput = { advanceDate: advance.advanceDate, title: advance.title, description: advance.description,
        imageUrl: advance.imageUrl, imageAssetId: advance.imageAssetId, videoUrl: advance.videoUrl, videoAssetId: advance.videoAssetId, ...patch };
      return scope.mutate((context) => projects.updateProjectAdvance(this.identity.contentId, advance.id, input, context));
    });
  }
}

export function galleryOperations(persistence: EditorialManagers, advanceId?: string) {
  return {
    createItem: (input: MediaGalleryItemInput) => persistence.saveGallery(input, undefined, advanceId),
    updateItem: (id: string, input: MediaGalleryItemInput) => persistence.saveGallery(input, id, advanceId),
    deleteItem: (id: string) => persistence.removeGallery(id, advanceId),
    uploadImage: (file: File) => persistence.upload(file),
    reorderItem: (item: MediaGalleryItem, order: number) => persistence.reorderGallery(item, order, advanceId),
  };
}
