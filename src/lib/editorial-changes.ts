import type { EditorialProposal } from "@/types/editorial";
import type { Project, ProjectAdvance, ProjectImage } from "@/types/project";
import type { News, NewsSocialContent } from "@/types/news";

type Original = { content: Project | News; advances?: ProjectAdvance[]; images?: ProjectImage[]; social?: NewsSocialContent[] };

/** Compare the saved proposal with the locked original; local unsaved form values are excluded. */
export function proposalChangedSections(proposal: EditorialProposal, original: Original): string[] {
  const snapshot = proposal.snapshot;
  const content = original.content;
  const changes: string[] = [];
  const changed = (label: string, a: unknown, b: unknown) => {
    if (JSON.stringify(a ?? null) !== JSON.stringify(b ?? null)) changes.push(label);
  };
  changed("Título", snapshot.title, content.title);
  changed("Resumen", snapshot.summary, content.summary);
  changed("Contenido", snapshot.content, content.content);
  changed("Slug", snapshot.slug, content.slug);
  changed("Imagen principal", snapshot.imageAssetId ?? snapshot.imageUrl, content.imageAssetId ?? content.imageUrl);
  changed("Video principal", snapshot.videoAssetId ?? snapshot.videoUrl, content.videoAssetId ?? content.videoUrl);
  const gallery = (items: Array<{ id?: string; kind: string; mediaAssetId?: string | null; sourceUrl?: string; url?: string; caption?: string | null; altText?: string | null; sortOrder: number }>) =>
    items.map((item) => [item.id, item.kind, item.mediaAssetId ?? null, item.sourceUrl ?? item.url, item.caption ?? null, item.altText ?? null, item.sortOrder]);
  changed("Galería", gallery(snapshot.gallery), gallery(content.gallery ?? []));
  const images = (items: Array<{ id?: string; mediaAssetId?: string | null; imageUrl: string; caption?: string | null; altText?: string | null; sortOrder: number }>) =>
    items.map((item) => [item.id, item.mediaAssetId ?? null, item.imageUrl, item.caption ?? null, item.altText ?? null, item.sortOrder]);
  if (proposal.contentType === "PROJECT") {
    const snapshot = proposal.snapshot;
    const project = content as Project;
    changed("Destacado", snapshot.featured, project.featured);
    if (original.images) changed("Imágenes secundarias", images(snapshot.images), images(original.images));
    const documents = (items: Array<{ id?: string; title: string; description?: string | null; fileUrl: string; mediaAssetId?: string | null; sortOrder: number }>) =>
      items.map((item) => [item.id, item.title, item.description ?? null, item.fileUrl, item.mediaAssetId ?? null, item.sortOrder]);
    changed("Documentos", documents(snapshot.documents), documents(project.documents ?? []));
    if (original.advances) {
      const advances = (items: Array<{ id?: string; draftKey?: string; advanceDate: string; title: string; description: string; imageAssetId?: string | null; imageUrl?: string | null; videoAssetId?: string | null; videoUrl?: string | null; gallery?: Array<{ id?: string; kind: string; mediaAssetId?: string | null; sourceUrl?: string; url?: string; caption?: string | null; altText?: string | null; sortOrder: number }> }>) =>
        items.map((item) => [item.id ?? item.draftKey, item.advanceDate, item.title, item.description, item.imageAssetId ?? item.imageUrl, item.videoAssetId ?? item.videoUrl, gallery(item.gallery ?? [])]);
      changed("Avances y sus medios", advances(snapshot.advances), advances(original.advances));
    }
  } else {
    const snapshot = proposal.snapshot;
    const news = content as News;
    changed("Fecha editorial", snapshot.editorialDate, news.editorialDate);
    changed("Imágenes secundarias", images(snapshot.images), images(news.images ?? []));
    if (original.social) {
      for (const platform of ["INSTAGRAM", "FACEBOOK"] as const) {
        const fields = (item: { caption?: string | null; body?: string | null; hashtags?: string | null; callToAction?: string | null; altText?: string | null } | undefined) =>
          [item?.caption ?? null, item?.body ?? null, item?.hashtags ?? null, item?.callToAction ?? null, item?.altText ?? null];
        changed(`Texto de ${platform === "INSTAGRAM" ? "Instagram" : "Facebook"}`,
          fields(snapshot.social.find((item) => item.platform === platform)),
          fields(original.social.find((item) => item.platform === platform)));
      }
    }
  }
  return changes;
}
