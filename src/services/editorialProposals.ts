import type { EditorialProposal, EditorialProposalUpdate, EditorialContentType, EditorialProposalStatus, EditorialMediaMutation, DraftMediaReference } from "@/types/editorial";
import type { MediaAsset } from "@/types/project";
import type { GenerateNewsSocialInput, NewsSocialContent, NewsSocialContentInput, SocialPlatform } from "@/types/news";

import { assertDirectScope, assertProposalScope, parseEditorialResponse as parseJson, parseDirectMutation, requireEditorialVersion, revisionUrl } from "@/lib/editorial-http";
import type { MutationObserver, RevisionOptions } from "@/lib/editorial-http";

async function proposalMutation(res: Response, observer?: MutationObserver, bodyRequired = false) {
  const data = await parseJson<EditorialProposal | null>(res);
  if (bodyRequired && !data) throw new Error("La respuesta no incluye la propuesta confirmada. Recargá explícitamente los datos.");
  if (data && observer?.identity) {
    const scope = observer.identity;
    if (scope.mode !== "proposal" || data.id !== scope.proposalId || data.contentId !== scope.contentId || data.contentType !== scope.contentType) {
      throw new Error("La respuesta pertenece a otra propuesta. Recargá explícitamente los datos.");
    }
  }
  // A 204 does not confirm a proposal version. Never substitute expectedVersion + 1 or a later GET.
  observer?.onConfirmed?.({ version: data ? requireEditorialVersion(data.proposalVersion) : null });
  return data;
}

export async function listEditorialProposals(filters: { status?: EditorialProposalStatus; type?: EditorialContentType; authorId?: string } = {}) {
  const query = new URLSearchParams();
  if (filters.status) query.set("status", filters.status);
  if (filters.type) query.set("type", filters.type);
  if (filters.authorId) query.set("authorId", filters.authorId);
  const suffix = query.toString() ? `?${query}` : "";
  return parseJson<EditorialProposal[]>(await fetch(`/api/admin/editorial-proposals${suffix}`, { cache: "no-store" }));
}

export async function getEditorialProposal(id: string) {
  return parseJson<EditorialProposal>(await fetch(`/api/admin/editorial-proposals/${id}`, { cache: "no-store" }));
}

export async function startEditorialProposal(type: EditorialContentType, contentId: string) {
  const resource = type === "PROJECT" ? "projects" : "news";
  return parseJson<EditorialProposal>(await fetch(`/api/admin/${resource}/${contentId}/editorial-proposal`, { method: "POST" }));
}

export async function updateEditorialProposal(id: string, input: EditorialProposalUpdate, observer?: MutationObserver) {
  assertProposalScope(observer, id);
  requireEditorialVersion(input.expectedVersion);
  return (await proposalMutation(await fetch(`/api/admin/editorial-proposals/${id}`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(input) }), observer, true))!;
}

async function resolveProposal(id: string, action: "approve" | "discard" | "withdraw", expectedVersion: number, observer?: MutationObserver) {
  assertProposalScope(observer, id);
  requireEditorialVersion(expectedVersion);
  return (await proposalMutation(await fetch(`/api/admin/editorial-proposals/${id}/${action}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ expectedVersion }) }), observer, true))!;
}

export const approveEditorialProposal = (id: string, version: number, observer?: MutationObserver) => resolveProposal(id, "approve", version, observer);
export const discardEditorialProposal = (id: string, version: number, observer?: MutationObserver) => resolveProposal(id, "discard", version, observer);
export const withdrawEditorialProposal = (id: string, version: number, observer?: MutationObserver) => resolveProposal(id, "withdraw", version, observer);

export async function saveProposalSocialContent(id: string, platform: SocialPlatform, input: NewsSocialContentInput, expectedVersion: number, observer?: MutationObserver) {
  assertProposalScope(observer, id);
  requireEditorialVersion(expectedVersion);
  return (await proposalMutation(await fetch(`/api/admin/editorial-proposals/${id}/social/${platform}?expectedVersion=${expectedVersion}`, {
    method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(input),
  }), observer, true))!;
}

export async function generateProposalSocialContent(id: string, platform: SocialPlatform, input: GenerateNewsSocialInput, expectedVersion: number, observer?: MutationObserver) {
  assertProposalScope(observer, id);
  requireEditorialVersion(expectedVersion);
  return parseJson<NewsSocialContent>(await fetch(`/api/admin/editorial-proposals/${id}/social/${platform}/generate?expectedVersion=${expectedVersion}`, {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(input),
  }));
}

export async function uploadProposalMedia(proposalId: string, kind: "IMAGE" | "DOCUMENT", file: File) {
  const form = new FormData();
  form.append("file", file);
  return parseJson<MediaAsset>(await fetch(`/api/admin/editorial-media/proposals/${proposalId}/${kind}`, { method: "POST", body: form }));
}

export async function attachProposalMedia(proposalId: string, input: { expectedVersion: number; mediaAssetId: string; referenceKey: string }, observer?: MutationObserver) {
  assertProposalScope(observer, proposalId);
  requireEditorialVersion(input.expectedVersion);
  return proposalMutation(await fetch(`/api/admin/editorial-proposals/${proposalId}/media`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(input) }), observer, true);
}

export async function mutateProposalMedia(proposalId: string, input: EditorialMediaMutation, observer?: MutationObserver) {
  assertProposalScope(observer, proposalId);
  requireEditorialVersion(input.expectedVersion);
  return proposalMutation(await fetch(`/api/admin/editorial-proposals/${proposalId}/media`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(input) }), observer);
}

export async function detachProposalMedia(proposalId: string, assetId: string, expectedVersion: number, observer?: MutationObserver) {
  assertProposalScope(observer, proposalId);
  requireEditorialVersion(expectedVersion);
  return proposalMutation(await fetch(`/api/admin/editorial-proposals/${proposalId}/media/${assetId}?expectedVersion=${expectedVersion}`, { method: "DELETE" }), observer);
}

export async function uploadDraftMedia(type: EditorialContentType, contentId: string, kind: "IMAGE" | "DOCUMENT", file: File, version: RevisionOptions) {
  assertDirectScope(version, type, contentId);
  const form = new FormData(); form.append("file", file);
  return parseDirectMutation<MediaAsset>(await fetch(revisionUrl(`/api/admin/editorial-media/drafts/${type}/${contentId}/${kind}`, version.expectedRevision), { method: "POST", body: form }), version);
}

export async function attachDraftMedia(type: EditorialContentType, contentId: string, input: DraftMediaReference, version: RevisionOptions) {
  assertDirectScope(version, type, contentId);
  await parseDirectMutation<void>(await fetch(revisionUrl(`/api/admin/editorial-media/drafts/${type}/${contentId}/references`, version.expectedRevision), { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(input) }), version);
}
