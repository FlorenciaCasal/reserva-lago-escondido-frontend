"use client";

import React from "react";
import { EditorialVersionCoordinator } from "@/lib/editorial-version";
import type { EditingIdentity } from "@/lib/editorial-version";

const Context = React.createContext<EditorialVersionCoordinator | null>(null);
export const EditorialVersionProvider = Context.Provider;

export function useEditingCoordinator(identity: EditingIdentity) {
  const { mode, contentType, contentId } = identity;
  const proposalId = identity.mode === "proposal" ? identity.proposalId : undefined;
  return React.useMemo(() => new EditorialVersionCoordinator(proposalId
    ? { mode: "proposal", contentType, contentId, proposalId }
    : { mode: mode as "direct" | "own-draft", contentType, contentId }), [mode, contentType, contentId, proposalId]);
}

export function useEditorialVersion(coordinator?: EditorialVersionCoordinator) {
  const shared = React.useContext(Context);
  const current = coordinator ?? shared;
  if (!current) throw new Error("Falta el contexto de edición editorial de esta pantalla.");
  const state = React.useSyncExternalStore(current.subscribe, current.getSnapshot, current.getSnapshot);
  return { coordinator: current, ...state };
}
