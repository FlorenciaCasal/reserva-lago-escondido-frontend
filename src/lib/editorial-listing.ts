import { EditorialHttpError } from "@/lib/editorial-http";
import type { EditorialContentType, EditorialProposal } from "@/types/editorial";

export function pendingProposalFor(items: EditorialProposal[], type: EditorialContentType, contentId: string) {
  return items.find((item) => item.status === "PENDING" && item.contentType === type && item.contentId === contentId);
}

export function listingEditAction(isEditor: boolean, status: string, pending: boolean, authorizedProposalId?: string): "edit" | "propose" | "resume" | "blocked" | "consult" {
  if (pending) return isEditor && authorizedProposalId ? "resume" : "blocked";
  if (!isEditor) return "edit";
  return status === "PUBLISHED" ? "propose" : status === "DRAFT" ? "edit" : "consult";
}

export function listingMutationError(error: unknown, noun: "proyecto" | "novedad", fallback: string): string {
  if (error instanceof EditorialHttpError && error.conflictKind === "editorial-lock") {
    return `No podés modificar ${noun === "novedad" ? "esta" : "este"} ${noun} hasta que se resuelva la propuesta editorial.`;
  }
  if (error instanceof EditorialHttpError && error.status === 409) {
    return `${error.message} Actualizá el listado antes de intentar otra modificación.`;
  }
  return error instanceof Error ? error.message : fallback;
}
