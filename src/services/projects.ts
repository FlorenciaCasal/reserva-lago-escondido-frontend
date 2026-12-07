import type { AdminProject } from "@/types/project";
import { assertDirectScope, parseEditorialResponse as parseJson, parseDirectMutation, requireEditorialVersion, revisionUrl } from "@/lib/editorial-http";
import type { MutationObserver, RevisionOptions } from "@/lib/editorial-http";
import type {
  CreateProjectInput,
  GenerateProjectAdvanceInput,
  GenerateProjectInput,
  GeneratedProjectAdvanceDraft,
  GeneratedProjectDraft,
  MediaAsset,
  MediaGalleryItem,
  MediaGalleryItemInput,
  ProjectAdvance,
  ProjectAdvanceInput,
  Project,
  ProjectDocument,
  ProjectDocumentInput,
  ProjectImage,
  ProjectImageInput,
  UpdateProjectInput,
} from "@/types/project";
import { fallbackProjects } from "@/data/projectsFallback";
import { uploadMediaAsset } from "@/services/mediaUpload";


export async function listAdminProjects(): Promise<AdminProject[]> {
  const res = await fetch("/api/admin/projects", { cache: "no-store" });
  return parseJson<AdminProject[]>(res);
}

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

function projectTime(value?: string | null) {
  return value ? new Date(value).getTime() : 0;
}

function sortPublicProjects(projects: Project[]) {
  return projects
    .filter((project) => project.status === "PUBLISHED")
    .sort((a, b) => {
      if (a.featured !== b.featured) return a.featured ? -1 : 1;

      const publishedDiff = projectTime(b.publishedAt) - projectTime(a.publishedAt);
      if (publishedDiff !== 0) return publishedDiff;

      return projectTime(b.createdAt) - projectTime(a.createdAt);
    });
}


export async function uploadProjectImage(file: File): Promise<MediaAsset> {
  return uploadMediaAsset<MediaAsset>(file, "IMAGE");
}

export async function uploadProjectDocument(file: File): Promise<MediaAsset> {
  return uploadMediaAsset<MediaAsset>(file, "DOCUMENT");
}
export async function uploadProjectVideo(file: File): Promise<MediaAsset> {
  return uploadMediaAsset<MediaAsset>(file, "VIDEO");
}
export async function generateProjectDraft(
  input: GenerateProjectInput
): Promise<GeneratedProjectDraft> {
  const res = await fetch("/api/admin/projects/generate", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(input),
  });

  return parseJson<GeneratedProjectDraft>(res);
}

export async function createProject(input: CreateProjectInput): Promise<AdminProject> {
  const res = await fetch("/api/admin/projects", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(input),
  });

  return parseJson<AdminProject>(res);
}

export async function getAdminProject(id: string): Promise<AdminProject> {
  const res = await fetch(`/api/admin/projects/${id}`, { cache: "no-store" });
  return parseJson<AdminProject>(res);
}

export async function updateProject(id: string, input: UpdateProjectInput, observer?: MutationObserver): Promise<AdminProject> {
  assertDirectScope(observer, "PROJECT", id);
  requireEditorialVersion(input.expectedRevision);
  const res = await fetch(`/api/admin/projects/${id}`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(input),
  });

  return parseDirectMutation<AdminProject>(res, observer);
}

async function projectAction(id: string, action: string, version?: RevisionOptions): Promise<AdminProject> {
  assertDirectScope(version, "PROJECT", id);
  const res = await fetch(revisionUrl(`/api/admin/projects/${id}/${action}`, version?.expectedRevision), {
    method: "POST",
  });

  return parseDirectMutation<AdminProject>(res, version);
}

export function publishProject(id: string, version?: RevisionOptions) {
  return projectAction(id, "publish", version);
}

export function unpublishProject(id: string, version?: RevisionOptions) {
  return projectAction(id, "unpublish", version);
}

export function featureProject(id: string, version?: RevisionOptions) {
  return projectAction(id, "feature", version);
}

export function unfeatureProject(id: string, version?: RevisionOptions) {
  return projectAction(id, "unfeature", version);
}

export function archiveProject(id: string, version?: RevisionOptions) {
  return projectAction(id, "archive", version);
}

export async function deleteProjectPermanently(id: string, version?: RevisionOptions): Promise<void> {
  assertDirectScope(version, "PROJECT", id);
  const res = await fetch(revisionUrl(`/api/admin/projects/${id}`, version?.expectedRevision), {
    method: "DELETE",
  });

  await parseDirectMutation<void>(res, version, true);
}

export async function listAdminProjectAdvances(projectId: string): Promise<ProjectAdvance[]> {
  const res = await fetch(`/api/admin/projects/${projectId}/advances`, { cache: "no-store" });
  return parseJson<ProjectAdvance[]>(res);
}

export async function generateProjectAdvanceDraft(
  projectId: string,
  input: GenerateProjectAdvanceInput
): Promise<GeneratedProjectAdvanceDraft> {
  const res = await fetch(`/api/admin/projects/${projectId}/advances/generate`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(input),
  });

  return parseJson<GeneratedProjectAdvanceDraft>(res);
}

export async function createProjectAdvance(
  projectId: string,
  input: ProjectAdvanceInput, version?: RevisionOptions
): Promise<ProjectAdvance> {
  assertDirectScope(version, "PROJECT", projectId);
  const res = await fetch(revisionUrl(`/api/admin/projects/${projectId}/advances`, version?.expectedRevision), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(input),
  });

  return parseDirectMutation<ProjectAdvance>(res, version);
}

export async function updateProjectAdvance(
  projectId: string,
  advanceId: string,
  input: ProjectAdvanceInput, version?: RevisionOptions
): Promise<ProjectAdvance> {
  assertDirectScope(version, "PROJECT", projectId);
  const res = await fetch(revisionUrl(`/api/admin/projects/${projectId}/advances/${advanceId}`, version?.expectedRevision), {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(input),
  });

  return parseDirectMutation<ProjectAdvance>(res, version);
}

export async function deleteProjectAdvance(projectId: string, advanceId: string, version?: RevisionOptions): Promise<void> {
  assertDirectScope(version, "PROJECT", projectId);
  const res = await fetch(revisionUrl(`/api/admin/projects/${projectId}/advances/${advanceId}`, version?.expectedRevision), {
    method: "DELETE",
  });

  await parseDirectMutation<void>(res, version, false);
}

export async function listAdminProjectGallery(projectId: string): Promise<MediaGalleryItem[]> {
  const res = await fetch(`/api/admin/projects/${projectId}/gallery`, { cache: "no-store" });
  return parseJson<MediaGalleryItem[]>(res);
}

export async function createProjectGalleryItem(
  projectId: string,
  input: MediaGalleryItemInput, version?: RevisionOptions
): Promise<MediaGalleryItem> {
  assertDirectScope(version, "PROJECT", projectId);
  const res = await fetch(revisionUrl(`/api/admin/projects/${projectId}/gallery`, version?.expectedRevision), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(input),
  });

  return parseDirectMutation<MediaGalleryItem>(res, version);
}

export async function updateProjectGalleryItem(
  projectId: string,
  itemId: string,
  input: MediaGalleryItemInput, version?: RevisionOptions
): Promise<MediaGalleryItem> {
  assertDirectScope(version, "PROJECT", projectId);
  const res = await fetch(revisionUrl(`/api/admin/projects/${projectId}/gallery/${itemId}`, version?.expectedRevision), {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(input),
  });

  return parseDirectMutation<MediaGalleryItem>(res, version);
}

export async function deleteProjectGalleryItem(projectId: string, itemId: string, version?: RevisionOptions): Promise<void> {
  assertDirectScope(version, "PROJECT", projectId);
  const res = await fetch(revisionUrl(`/api/admin/projects/${projectId}/gallery/${itemId}`, version?.expectedRevision), { method: "DELETE" });

  await parseDirectMutation<void>(res, version, false);
}

export async function listAdminProjectAdvanceGallery(
  projectId: string,
  advanceId: string
): Promise<MediaGalleryItem[]> {
  const res = await fetch(`/api/admin/projects/${projectId}/advances/${advanceId}/gallery`, { cache: "no-store" });
  return parseJson<MediaGalleryItem[]>(res);
}

export async function createProjectAdvanceGalleryItem(
  projectId: string,
  advanceId: string,
  input: MediaGalleryItemInput, version?: RevisionOptions
): Promise<MediaGalleryItem> {
  assertDirectScope(version, "PROJECT", projectId);
  const res = await fetch(revisionUrl(`/api/admin/projects/${projectId}/advances/${advanceId}/gallery`, version?.expectedRevision), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(input),
  });

  return parseDirectMutation<MediaGalleryItem>(res, version);
}

export async function updateProjectAdvanceGalleryItem(
  projectId: string,
  advanceId: string,
  itemId: string,
  input: MediaGalleryItemInput, version?: RevisionOptions
): Promise<MediaGalleryItem> {
  assertDirectScope(version, "PROJECT", projectId);
  const res = await fetch(revisionUrl(`/api/admin/projects/${projectId}/advances/${advanceId}/gallery/${itemId}`, version?.expectedRevision), {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(input),
  });

  return parseDirectMutation<MediaGalleryItem>(res, version);
}

export async function deleteProjectAdvanceGalleryItem(
  projectId: string,
  advanceId: string,
  itemId: string, version?: RevisionOptions
): Promise<void> {
  assertDirectScope(version, "PROJECT", projectId);
  const res = await fetch(revisionUrl(`/api/admin/projects/${projectId}/advances/${advanceId}/gallery/${itemId}`, version?.expectedRevision), { method: "DELETE" });

  await parseDirectMutation<void>(res, version, false);
}

export async function listAdminProjectImages(projectId: string): Promise<ProjectImage[]> {
  const res = await fetch(`/api/admin/projects/${projectId}/images`, { cache: "no-store" });
  return parseJson<ProjectImage[]>(res);
}

export async function createProjectImage(
  projectId: string,
  input: ProjectImageInput, version?: RevisionOptions
): Promise<ProjectImage> {
  assertDirectScope(version, "PROJECT", projectId);
  const res = await fetch(revisionUrl(`/api/admin/projects/${projectId}/images`, version?.expectedRevision), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(input),
  });

  return parseDirectMutation<ProjectImage>(res, version);
}

export async function updateProjectImage(
  projectId: string,
  imageId: string,
  input: ProjectImageInput, version?: RevisionOptions
): Promise<ProjectImage> {
  assertDirectScope(version, "PROJECT", projectId);
  const res = await fetch(revisionUrl(`/api/admin/projects/${projectId}/images/${imageId}`, version?.expectedRevision), {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(input),
  });

  return parseDirectMutation<ProjectImage>(res, version);
}

export async function deleteProjectImage(projectId: string, imageId: string, version?: RevisionOptions): Promise<void> {
  assertDirectScope(version, "PROJECT", projectId);
  const res = await fetch(revisionUrl(`/api/admin/projects/${projectId}/images/${imageId}`, version?.expectedRevision), {
    method: "DELETE",
  });

  await parseDirectMutation<void>(res, version, false);
}

export async function listAdminProjectDocuments(projectId: string): Promise<ProjectDocument[]> {
  const res = await fetch(`/api/admin/projects/${projectId}/documents`, { cache: "no-store" });
  return parseJson<ProjectDocument[]>(res);
}

export async function createProjectDocument(
  projectId: string,
  input: ProjectDocumentInput, version?: RevisionOptions
): Promise<ProjectDocument> {
  assertDirectScope(version, "PROJECT", projectId);
  const res = await fetch(revisionUrl(`/api/admin/projects/${projectId}/documents`, version?.expectedRevision), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(input),
  });

  return parseDirectMutation<ProjectDocument>(res, version);
}

export async function updateProjectDocument(
  projectId: string,
  documentId: string,
  input: ProjectDocumentInput, version?: RevisionOptions
): Promise<ProjectDocument> {
  assertDirectScope(version, "PROJECT", projectId);
  const res = await fetch(revisionUrl(`/api/admin/projects/${projectId}/documents/${documentId}`, version?.expectedRevision), {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(input),
  });

  return parseDirectMutation<ProjectDocument>(res, version);
}

export async function deleteProjectDocument(projectId: string, documentId: string, version?: RevisionOptions): Promise<void> {
  assertDirectScope(version, "PROJECT", projectId);
  const res = await fetch(revisionUrl(`/api/admin/projects/${projectId}/documents/${documentId}`, version?.expectedRevision), {
    method: "DELETE",
  });

  await parseDirectMutation<void>(res, version, false);
}

export async function listPublicProjects(): Promise<Project[]> {
  return listPublicProjectsCmsOnly();
}

export async function listPublicProjectsWithFallbackForDevelopment(): Promise<Project[]> {
  try {
    const res = await fetchWithTimeout(`${API_URL}/api/projects`, { cache: "no-store" });
    if (!res.ok) return fallbackProjects;

    const data = await res.json();
    const projects = Array.isArray(data) ? sortPublicProjects(data as Project[]) : [];
    return projects.length > 0 ? projects : sortPublicProjects(fallbackProjects);
  } catch {
    return sortPublicProjects(fallbackProjects);
  }
}

export async function listPublicProjectsCmsOnly(): Promise<Project[]> {
  try {
    const res = await fetchWithTimeout(`${API_URL}/api/projects`, { cache: "no-store" });
    if (!res.ok) return [];

    const data = await res.json();
    return Array.isArray(data) ? sortPublicProjects(data as Project[]) : [];
  } catch {
    return [];
  }
}

export async function getPublicProjectBySlug(slug: string): Promise<Project | null> {
  try {
    const res = await fetchWithTimeout(`${API_URL}/api/projects/${encodeURIComponent(slug)}`, {
      cache: "no-store",
    });

    if (res.ok) return (await res.json()) as Project;
    return null;
  } catch {
    return null;
  }
}

export async function listPublicProjectAdvances(slug: string): Promise<ProjectAdvance[]> {
  try {
    const res = await fetchWithTimeout(`${API_URL}/api/projects/${encodeURIComponent(slug)}/advances`, {
      cache: "no-store",
    });

    if (!res.ok) return [];
    const data = await res.json();
    return Array.isArray(data) ? (data as ProjectAdvance[]) : [];
  } catch {
    return [];
  }
}
