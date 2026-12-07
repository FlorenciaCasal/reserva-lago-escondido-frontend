"use client";

import React from "react";

type ReportPending = (key: string, pending: boolean) => void;
const PendingContext = React.createContext<ReportPending | null>(null);

export const ProposalPendingChangesProvider = PendingContext.Provider;

/** Reports only unsaved inputs; confirmed media mutations do not count as pending. */
export function useProposalPendingChanges(pending: boolean) {
  const report = React.useContext(PendingContext);
  const key = React.useId();
  React.useEffect(() => {
    if (!report) return;
    report(key, pending);
    return () => report(key, false);
  }, [report, key, pending]);
}
