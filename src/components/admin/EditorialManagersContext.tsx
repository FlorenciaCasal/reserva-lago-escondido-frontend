"use client";
import React from "react";
import { EditorialManagers, type ProposalAccess } from "@/lib/editorial-managers";
import { useEditorialVersion } from "./EditorialVersionContext";

export const EditorialProposalAccess = React.createContext<ProposalAccess | undefined>(undefined);
export function useEditorialManagers(contentType?: "PROJECT" | "NEWS", contentId?: string) {
  const { coordinator } = useEditorialVersion();
  const access = React.useContext(EditorialProposalAccess);
  if (contentType && (coordinator.identity.contentType !== contentType || coordinator.identity.contentId !== contentId)) throw new Error("El gestor pertenece a otro contenido.");
  return React.useMemo(() => new EditorialManagers(coordinator, access), [coordinator, access]);
}
