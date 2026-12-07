import type { EditorialProposal, EditorialProposalUpdate } from "@/types/editorial";
import { requireEditorialVersion } from "./editorial-http";

/** Keep all advances, but send only fields admitted by the typed update DTO. */
export function proposalTextUpdate(proposal: EditorialProposal, text: { title: string; summary: string; content: string; slug?: string; featured?: boolean; editorialDate?: string | null }, version: number): EditorialProposalUpdate {
  const expectedVersion = requireEditorialVersion(version);
  if (proposal.contentType === "PROJECT") {
    if (!Array.isArray(proposal.snapshot.advances)) throw new Error("La propuesta no incluye sus avances. Recargá los datos antes de guardar.");
    return { expectedVersion, project: {
      title: text.title, summary: text.summary, content: text.content, slug: text.slug ?? proposal.snapshot.slug, featured: text.featured ?? proposal.snapshot.featured,
      advances: proposal.snapshot.advances.map(({ id, draftKey, advanceDate, title, description }) => ({ ...(id ? { id } : draftKey ? { draftKey } : {}), advanceDate, title, description })),
    } };
  }
  return { expectedVersion, news: { title: text.title, summary: text.summary, content: text.content, slug: text.slug ?? proposal.snapshot.slug, editorialDate: text.editorialDate === undefined ? proposal.snapshot.editorialDate : text.editorialDate } };
}
