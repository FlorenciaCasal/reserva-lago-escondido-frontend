import type { EditorialProposal } from "@/types/editorial";

export type ProposalTextState = {
  title: string; summary: string; content: string; slug: string;
  featured: boolean; editorialDate: string | null;
};

export function proposalTextState(proposal: EditorialProposal): ProposalTextState {
  const { title, summary, content, slug } = proposal.snapshot;
  return {
    title, summary, content, slug,
    featured: proposal.contentType === "PROJECT" ? proposal.snapshot.featured : false,
    editorialDate: proposal.contentType === "NEWS" ? proposal.snapshot.editorialDate ?? null : null,
  };
}

export function hasUnsavedProposalText(current: ProposalTextState, saved: ProposalTextState): boolean {
  return Object.keys(saved).some((key) => current[key as keyof ProposalTextState] !== saved[key as keyof ProposalTextState]);
}

export function shouldWarnOnProposalExit(pending: boolean, textDirty: boolean, managerDirtyCount: number): boolean {
  return pending && (textDirty || managerDirtyCount > 0);
}
