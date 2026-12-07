import type { EditorialContentType, EditorialProposalStatus } from "@/types/editorial";

export function proposalStatusLabel(status: EditorialProposalStatus): string {
  return { PENDING: "Pendiente", APPROVED: "Aprobada", DISCARDED: "Descartada", WITHDRAWN: "Retirada" }[status];
}

export function validProposalText(type: EditorialContentType, fields: {
  title: string; summary: string; content: string; slug: string; editorialDate?: string | null;
}): boolean {
  const titleLimit = type === "PROJECT" ? 140 : 160;
  const date = fields.editorialDate;
  return fields.title.trim().length > 0 && fields.title.length <= titleLimit
    && fields.summary.trim().length > 0 && fields.summary.length <= 600
    && fields.content.trim().length > 0
    && fields.slug.trim().length > 0 && fields.slug.length <= 160
    && (type === "PROJECT" || !date || /^\d{4}-\d{2}-\d{2}$/.test(date));
}
