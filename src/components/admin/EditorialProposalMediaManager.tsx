"use client";

import React from "react";
import { useEditorialVersion } from "@/components/admin/EditorialVersionContext";
import { editorialErrorMessage } from "@/lib/editorial-http";
import { attachProposalMedia, mutateProposalMedia, uploadProposalMedia } from "@/services/editorialProposals";
import type { EditorialProposal } from "@/types/editorial";

type Props = { proposal: EditorialProposal; disabled?: boolean; onChange: (proposal: EditorialProposal) => void };

function mediaIds(proposal: EditorialProposal) {
  const value = proposal.snapshot as Record<string, unknown>;
  const ids: string[] = [];
  const visit = (item: unknown) => {
    if (!item || typeof item !== "object") return;
    if (Array.isArray(item)) { item.forEach(visit); return; }
    const record = item as Record<string, unknown>;
    if (typeof record.mediaAssetId === "string") ids.push(record.mediaAssetId);
    Object.values(record).forEach(visit);
  };
  visit(value);
  return [...new Set(ids)];
}

export default function EditorialProposalMediaManager({ proposal, disabled = false, onChange }: Props) {
  const { coordinator, blocked, busy: sharedBusy } = useEditorialVersion();
  const [referenceKey, setReferenceKey] = React.useState(proposal.contentType === "PROJECT" ? "project.image" : "news.image");
  const [assetId, setAssetId] = React.useState("");
  const [file, setFile] = React.useState<File | null>(null);
  const [kind, setKind] = React.useState<"IMAGE" | "DOCUMENT">("IMAGE");
  const [operation, setOperation] = React.useState<"ATTACH" | "REMOVE" | "REORDER">("ATTACH");
  const [sortOrder, setSortOrder] = React.useState("0");
  const [busy, setBusy] = React.useState(false);
  const [message, setMessage] = React.useState<string | null>(null);
  const knownAssets = mediaIds(proposal);


  async function submit() {
    if (disabled || busy || sharedBusy || blocked) return;
    setBusy(true); setMessage(null);
    try {
      let selectedAssetId = assetId.trim();

      if (operation === "ATTACH" && !selectedAssetId && !file) throw new Error("Seleccioná un archivo o indicá un identificador multimedia.");
      const next = await coordinator.run(async (context) => {
        if (file) selectedAssetId = (await uploadProposalMedia(proposal.id, kind, file)).id;
        return mutateProposalMedia(proposal.id, { expectedVersion: context.expectedVersion, operation, referenceKey, mediaAssetId: selectedAssetId || undefined, sortOrder: Number(sortOrder) }, context);
      });
      if (next) onChange(next);
      setFile(null); setAssetId(""); setMessage("Referencia multimedia actualizada.");
    } catch (error) { setMessage(editorialErrorMessage(error, "No se pudo actualizar la multimedia.")); }
    finally { setBusy(false); }
  }

  async function attachExisting() {
    if (disabled || busy || sharedBusy || blocked || !assetId.trim()) return;
    setBusy(true); setMessage(null);
    try { const next = await coordinator.run((context) => attachProposalMedia(proposal.id, { expectedVersion: context.expectedVersion, mediaAssetId: assetId.trim(), referenceKey }, context)); if (next) onChange(next); setAssetId(""); setMessage("Referencia multimedia asociada."); }
    catch (error) { setMessage(editorialErrorMessage(error, "No se pudo asociar la multimedia.")); }
    finally { setBusy(false); }
  }

  return <section className="space-y-4 rounded-xl border border-neutral-800 bg-neutral-950 p-4">
    <div><h2 className="text-lg font-semibold text-white">Multimedia de la propuesta</h2><p className="mt-1 text-sm text-neutral-400">Las referencias se modifican sobre la propuesta y requieren su versión actual.</p></div>
    {knownAssets.length > 0 && <p className="text-xs text-neutral-500">Referencias detectadas: {knownAssets.join(", ")}</p>}
    <div className="grid gap-3 md:grid-cols-2">
      <label className="space-y-1 text-xs uppercase tracking-wide text-neutral-400">Operación<select value={operation} onChange={(event) => setOperation(event.target.value as typeof operation)} disabled={blocked || sharedBusy || disabled || busy} className="mt-1 w-full rounded-lg border border-neutral-700 bg-neutral-900 px-3 py-2 text-sm normal-case tracking-normal text-neutral-100"><option value="ATTACH">Asociar</option><option value="REMOVE">Quitar</option><option value="REORDER">Reordenar</option></select></label>
      <label className="space-y-1 text-xs uppercase tracking-wide text-neutral-400">Referencia<input value={referenceKey} onChange={(event) => setReferenceKey(event.target.value)} disabled={blocked || sharedBusy || disabled || busy} className="mt-1 w-full rounded-lg border border-neutral-700 bg-neutral-900 px-3 py-2 text-sm normal-case tracking-normal text-neutral-100" /></label>
      <label className="space-y-1 text-xs uppercase tracking-wide text-neutral-400">Archivo nuevo<input type="file" accept={kind === "IMAGE" ? "image/*" : ".pdf,.doc,.docx"} onChange={(event) => setFile(event.target.files?.[0] ?? null)} disabled={blocked || sharedBusy || disabled || busy} className="mt-1 block w-full text-sm text-neutral-300" /></label>
      <label className="space-y-1 text-xs uppercase tracking-wide text-neutral-400">Tipo<select value={kind} onChange={(event) => setKind(event.target.value as typeof kind)} disabled={blocked || sharedBusy || disabled || busy} className="mt-1 w-full rounded-lg border border-neutral-700 bg-neutral-900 px-3 py-2 text-sm normal-case tracking-normal text-neutral-100"><option value="IMAGE">Imagen</option><option value="DOCUMENT">Documento</option></select></label>
      <label className="space-y-1 text-xs uppercase tracking-wide text-neutral-400">Identificador existente<input value={assetId} onChange={(event) => setAssetId(event.target.value)} disabled={blocked || sharedBusy || disabled || busy} placeholder="UUID multimedia" className="mt-1 w-full rounded-lg border border-neutral-700 bg-neutral-900 px-3 py-2 text-sm normal-case tracking-normal text-neutral-100" /></label>
      <label className="space-y-1 text-xs uppercase tracking-wide text-neutral-400">Orden<input type="number" min="0" value={sortOrder} onChange={(event) => setSortOrder(event.target.value)} disabled={blocked || sharedBusy || disabled || busy} className="mt-1 w-full rounded-lg border border-neutral-700 bg-neutral-900 px-3 py-2 text-sm normal-case tracking-normal text-neutral-100" /></label>
    </div>
    {message && <p className="rounded-lg border border-neutral-700 bg-neutral-900 p-3 text-sm text-neutral-200">{message}</p>}
    <div className="flex flex-wrap gap-3"><button type="button" onClick={submit} disabled={blocked || sharedBusy || disabled || busy} className="rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">Aplicar operación</button><button type="button" onClick={attachExisting} disabled={blocked || sharedBusy || disabled || busy || !assetId.trim()} className="rounded-lg border border-neutral-700 px-4 py-2 text-sm text-neutral-200 disabled:opacity-50">Asociar existente</button></div>
  </section>;
}
