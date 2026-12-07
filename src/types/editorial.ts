import type { News, NewsSocialContentInput, SocialPlatform } from "@/types/news";
import type { Project } from "@/types/project";

export type EditorialContentType = "PROJECT" | "NEWS";
export type EditorialProposalStatus = "PENDING" | "APPROVED" | "DISCARDED" | "WITHDRAWN";

export type SnapshotRelation = { id?: string; draftKey?: string; referenceKey?: string };
type SnapshotMedia = { imageAssetId?: string; imageUrl?: string; videoAssetId?: string; videoUrl?: string };
export type EditorialSnapshotImage = SnapshotRelation & { mediaAssetId?: string; imageUrl: string; altText?: string | null; caption?: string | null; sortOrder: number };
export type EditorialSnapshotGallery = SnapshotRelation & { kind: "IMAGE" | "VIDEO"; sourceType: "MEDIA_ASSET" | "EXTERNAL_YOUTUBE";
  mediaAssetId?: string; sourceUrl: string; externalProvider?: "YOUTUBE"; externalVideoId?: string | null;
  caption?: string | null; altText?: string | null; sortOrder: number;
};
export type EditorialAdvanceFields = { id?: string; draftKey?: string; advanceDate: string; title: string; description: string };
export type EditorialSnapshotAdvance = EditorialAdvanceFields & SnapshotMedia & { draftKey?: string; gallery: EditorialSnapshotGallery[] };
type SnapshotBase = SnapshotMedia & {
  schemaVersion: number; id: string; title: string; summary: string; content: string; slug: string;
  status: "DRAFT" | "PUBLISHED" | "ARCHIVED"; images: EditorialSnapshotImage[]; gallery: EditorialSnapshotGallery[];
};
export type ProjectEditorialSnapshot = SnapshotBase & {
  contentType: "PROJECT"; featured: boolean; advances: EditorialSnapshotAdvance[];
  documents: (SnapshotRelation & { title: string; description?: string | null; fileUrl: string; mediaAssetId?: string; fileType?: string | null; sortOrder: number })[];
};
export type NewsEditorialSnapshot = SnapshotBase & {
  contentType: "NEWS"; editorialDate: string;
  social: (NewsSocialContentInput & { id?: string; draftKey?: string; platform: SocialPlatform })[];
};

type ProposalMetadata = {
  id: string;
  contentId: string;
  status: EditorialProposalStatus;
  schemaVersion: number;
  baseRevision: number;
  proposalVersion: number;
  createdById?: string | null;
  createdByName?: string | null;
  updatedById?: string | null;
  updatedByName?: string | null;
  resolvedById?: string | null;
  resolvedByName?: string | null;
  createdAt?: string;
  updatedAt?: string;
  resolvedAt?: string | null;
};
export type EditorialProposal = ProposalMetadata & (
  { contentType: "PROJECT"; snapshot: ProjectEditorialSnapshot }
  | { contentType: "NEWS"; snapshot: NewsEditorialSnapshot }
);

export type ProjectEditorialFields = { title: string; summary: string; content: string; slug: string; featured: boolean; advances: EditorialAdvanceFields[] };
export type NewsEditorialFields = { title: string; summary: string; content: string; slug: string; editorialDate?: string | null };
/** Typed write DTOs differ from the flat read snapshot; no media, status or authorship here. */
export type EditorialProposalUpdate = { expectedVersion: number } & (
  { project: ProjectEditorialFields; news?: never } | { news: NewsEditorialFields; project?: never }
);
export type EditorialMediaMutation = {
  expectedVersion: number; operation: "ATTACH" | "REMOVE" | "REORDER"; referenceKey: string;
  mediaAssetId?: string; sortOrder?: number; title?: string; description?: string; fileType?: string;
  kind?: "IMAGE" | "VIDEO"; sourceType?: "MEDIA_ASSET" | "EXTERNAL_YOUTUBE"; sourceUrl?: string;
  externalProvider?: "YOUTUBE" | null; externalVideoId?: string | null; caption?: string; altText?: string;
};
export type DraftMediaReference = {
  mediaAssetId?: string; referenceKey: string; operation?: "ATTACH" | "REMOVE";
  title?: string; description?: string; fileType?: string; sortOrder?: number;
};

export type EditorialProposalContext = {
  proposal: EditorialProposal;
  original: Project | News;
};
