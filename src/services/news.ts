import type { AdminNews } from "@/types/news";
import { assertDirectScope, parseEditorialResponse as parseJson, parseDirectMutation, requireEditorialVersion, revisionUrl } from "@/lib/editorial-http";
import type { MutationObserver, RevisionOptions } from "@/lib/editorial-http";
import type {
  CreateNewsInput,
  GeneratedNewsDraft,
  GenerateNewsInput,
  GenerateNewsSocialInput,
  News,
  NewsImage,
  NewsImageInput,
  NewsMediaAsset,
  NewsSocialContent,
  NewsSocialContentInput,
  NewsStatus,
  SocialPlatform,
  UpdateNewsInput,
} from "@/types/news";
import type { MediaGalleryItem, MediaGalleryItemInput } from "@/types/project";
import { uploadMediaAsset } from "@/services/mediaUpload";


const API_URL = process.env.NEXT_PUBLIC_API_URL || "http://localhost:8080";

async function fetchWithTimeout(input: RequestInfo | URL, init: RequestInit = {}, timeoutMs = 4000) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);

  try {
    return await fetch(input, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timeout);
  }
}

function newsTime(value?: string | null) {
  return newsDate(value)?.getTime() ?? 0;
}

export function newsDisplayDate(news: Pick<News, "editorialDate" | "publishedAt" | "createdAt">) {
  return news.editorialDate ?? news.publishedAt ?? news.createdAt ?? null;
}

export function newsDate(value?: string | null) {
  if (!value) return null;

  const localDateMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (localDateMatch) {
    const [, year, month, day] = localDateMatch;
    return new Date(Number(year), Number(month) - 1, Number(day));
  }

  return new Date(value);
}

function sortPublicNews(news: News[]) {
  return news
    .filter((item) => item.status === "PUBLISHED")
    .sort((a, b) => {
      const editorialDiff = newsTime(b.editorialDate) - newsTime(a.editorialDate);
      if (editorialDiff !== 0) return editorialDiff;
      const publishedDiff = newsTime(b.publishedAt) - newsTime(a.publishedAt);
      if (publishedDiff !== 0) return publishedDiff;
      return newsTime(b.createdAt) - newsTime(a.createdAt);
    });
}

export async function listAdminNews(): Promise<AdminNews[]> {
  const res = await fetch("/api/admin/news", { cache: "no-store" });
  return parseJson<AdminNews[]>(res);
}

export async function createNews(input: CreateNewsInput): Promise<AdminNews> {
  const res = await fetch("/api/admin/news", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(input),
  });

  return parseJson<AdminNews>(res);
}

export async function generateNewsDraft(input: GenerateNewsInput): Promise<GeneratedNewsDraft> {
  const res = await fetch("/api/admin/news/generate", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(input),
  });

  return parseJson<GeneratedNewsDraft>(res);
}

export async function getAdminNews(id: string): Promise<AdminNews> {
  const res = await fetch(`/api/admin/news/${id}`, { cache: "no-store" });
  return parseJson<AdminNews>(res);
}

export async function updateNews(id: string, input: UpdateNewsInput, observer?: MutationObserver): Promise<AdminNews> {
  assertDirectScope(observer, "NEWS", id);
  requireEditorialVersion(input.expectedRevision);
  const res = await fetch(`/api/admin/news/${id}`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(input),
  });

  return parseDirectMutation<AdminNews>(res, observer);
}

async function newsAction(id: string, action: "publish" | "archive", version?: RevisionOptions): Promise<AdminNews> {
  assertDirectScope(version, "NEWS", id);
  const res = await fetch(revisionUrl(`/api/admin/news/${id}/${action}`, version?.expectedRevision), {
    method: "POST",
  });

  return parseDirectMutation<AdminNews>(res, version);
}

export function publishNews(id: string, version?: RevisionOptions) {
  return newsAction(id, "publish", version);
}

export function archiveNews(id: string, version?: RevisionOptions) {
  return newsAction(id, "archive", version);
}

export async function deleteNewsPermanently(id: string, version?: RevisionOptions): Promise<void> {
  assertDirectScope(version, "NEWS", id);
  const res = await fetch(revisionUrl(`/api/admin/news/${id}`, version?.expectedRevision), {
    method: "DELETE",
  });

  await parseDirectMutation<void>(res, version, true);
}

export async function uploadNewsImage(file: File): Promise<NewsMediaAsset> {
  return uploadMediaAsset<NewsMediaAsset>(file, "IMAGE");
}

export async function uploadNewsVideo(file: File): Promise<NewsMediaAsset> {
  return uploadMediaAsset<NewsMediaAsset>(file, "VIDEO");
}

export async function listAdminNewsImages(newsId: string): Promise<NewsImage[]> {
  const res = await fetch(`/api/admin/news/${newsId}/images`, { cache: "no-store" });
  return parseJson<NewsImage[]>(res);
}

export async function createNewsImage(newsId: string, input: NewsImageInput, version?: RevisionOptions): Promise<NewsImage> {
  assertDirectScope(version, "NEWS", newsId);
  const res = await fetch(revisionUrl(`/api/admin/news/${newsId}/images`, version?.expectedRevision), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(input),
  });

  return parseDirectMutation<NewsImage>(res, version);
}

export async function updateNewsImage(newsId: string, imageId: string, input: NewsImageInput, version?: RevisionOptions): Promise<NewsImage> {
  assertDirectScope(version, "NEWS", newsId);
  const res = await fetch(revisionUrl(`/api/admin/news/${newsId}/images/${imageId}`, version?.expectedRevision), {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(input),
  });

  return parseDirectMutation<NewsImage>(res, version);
}

export async function deleteNewsImage(newsId: string, imageId: string, version?: RevisionOptions): Promise<void> {
  assertDirectScope(version, "NEWS", newsId);
  const res = await fetch(revisionUrl(`/api/admin/news/${newsId}/images/${imageId}`, version?.expectedRevision), {
    method: "DELETE",
  });

  await parseDirectMutation<void>(res, version, false);
}

export async function listAdminNewsGallery(newsId: string): Promise<MediaGalleryItem[]> {
  const res = await fetch(`/api/admin/news/${newsId}/gallery`, { cache: "no-store" });
  return parseJson<MediaGalleryItem[]>(res);
}

export async function createNewsGalleryItem(
  newsId: string,
  input: MediaGalleryItemInput, version?: RevisionOptions
): Promise<MediaGalleryItem> {
  assertDirectScope(version, "NEWS", newsId);
  const res = await fetch(revisionUrl(`/api/admin/news/${newsId}/gallery`, version?.expectedRevision), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(input),
  });

  return parseDirectMutation<MediaGalleryItem>(res, version);
}

export async function updateNewsGalleryItem(
  newsId: string,
  itemId: string,
  input: MediaGalleryItemInput, version?: RevisionOptions
): Promise<MediaGalleryItem> {
  assertDirectScope(version, "NEWS", newsId);
  const res = await fetch(revisionUrl(`/api/admin/news/${newsId}/gallery/${itemId}`, version?.expectedRevision), {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(input),
  });

  return parseDirectMutation<MediaGalleryItem>(res, version);
}

export async function deleteNewsGalleryItem(newsId: string, itemId: string, version?: RevisionOptions): Promise<void> {
  assertDirectScope(version, "NEWS", newsId);
  const res = await fetch(revisionUrl(`/api/admin/news/${newsId}/gallery/${itemId}`, version?.expectedRevision), { method: "DELETE" });

  await parseDirectMutation<void>(res, version, false);
}

export async function listNewsSocialContents(newsId: string): Promise<NewsSocialContent[]> {
  const res = await fetch(`/api/admin/news/${newsId}/social`, { cache: "no-store" });
  return parseJson<NewsSocialContent[]>(res);
}

export async function generateNewsSocialContent(
  newsId: string,
  platform: SocialPlatform,
  input: GenerateNewsSocialInput, version?: RevisionOptions
): Promise<NewsSocialContent> {
  assertDirectScope(version, "NEWS", newsId);
  const res = await fetch(revisionUrl(`/api/admin/news/${newsId}/social/${platform}/generate`, version?.expectedRevision), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(input),
  });

  return parseDirectMutation<NewsSocialContent>(res, version);
}

export async function saveNewsSocialContent(
  newsId: string,
  platform: SocialPlatform,
  input: NewsSocialContentInput, version?: RevisionOptions
): Promise<NewsSocialContent> {
  assertDirectScope(version, "NEWS", newsId);
  const res = await fetch(revisionUrl(`/api/admin/news/${newsId}/social/${platform}`, version?.expectedRevision), {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(input),
  });

  return parseDirectMutation<NewsSocialContent>(res, version);
}

export async function listPublicNews(): Promise<News[]> {
  try {
    const res = await fetchWithTimeout(`${API_URL}/api/news`, { cache: "no-store" });
    if (!res.ok) return [];

    const data = await res.json();
    return Array.isArray(data) ? sortPublicNews(data as News[]) : [];
  } catch {
    return [];
  }
}

export async function getPublicNewsBySlug(slug: string): Promise<News | null> {
  try {
    const res = await fetchWithTimeout(`${API_URL}/api/news/${encodeURIComponent(slug)}`, {
      cache: "no-store",
    });

    if (res.ok) return (await res.json()) as News;
    return null;
  } catch {
    return null;
  }
}

export type { NewsStatus };
