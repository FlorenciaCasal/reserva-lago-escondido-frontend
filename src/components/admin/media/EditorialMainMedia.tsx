"use client";
import React from "react";
import { editorialErrorMessage } from "@/lib/editorial-http";
import { useToast } from "@/components/ui/Toast";
import { useProposalPendingChanges } from "@/components/admin/ProposalPendingChanges";

/** Shared main-media controls, also used by advances. Persistence belongs to the screen adapter. */
export default function EditorialMainMedia({ imageUrl, videoUrl, onChange }: {
  imageUrl?: string | null; videoUrl?: string | null;
  onChange: (kind: "image" | "video", value: File | string | null) => Promise<void>;
}) {
  const [video, setVideo] = React.useState(videoUrl ?? "");
  const [cleanVideo, setCleanVideo] = React.useState(videoUrl ?? "");
  const toast = useToast();
  const [busy, setBusy] = React.useState(false);
  useProposalPendingChanges(video !== cleanVideo);
  // Reconcile confirmed media without overwriting an unsaved YouTube input.
  React.useEffect(() => { if (video === cleanVideo) setVideo(videoUrl ?? ""); setCleanVideo(videoUrl ?? ""); }, [videoUrl, video, cleanVideo]);
  async function change(kind: "image" | "video", value: File | string | null) {
    setBusy(true);
    try { await onChange(kind, value); if (kind === "video") { setVideo(typeof value === "string" ? value : ""); setCleanVideo(typeof value === "string" ? value : ""); } toast("Medio actualizado.", undefined, "success"); }
    catch (error) { toast(editorialErrorMessage(error, "No se pudo actualizar el medio."), undefined, "error"); }
    finally { setBusy(false); }
  }
  return <section className="space-y-3 rounded-xl border border-neutral-800 bg-neutral-950 p-4">
    <h3 className="text-sm font-semibold text-white">Medios principales</h3>
    {imageUrl && <div className="max-w-sm">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={imageUrl} alt="Imagen principal" className="max-h-48 rounded-lg object-contain" />
    </div>}
    <label className="block text-xs text-neutral-300">{imageUrl ? "Reemplazar imagen" : "Agregar imagen"}<input type="file" accept="image/jpeg,image/png,image/webp,image/heic,image/heif" disabled={busy} className="mt-2 block w-full text-sm" onChange={(event) => { const file = event.target.files?.[0]; if (file) void change("image", file); }} /></label>
    {imageUrl && <button type="button" disabled={busy} onClick={() => change("image", null)} className="text-sm text-red-200">Quitar imagen</button>}
    <div className="space-y-2"><label className="block text-xs text-neutral-400">Video de YouTube<input value={video} onChange={(event) => setVideo(event.target.value)} disabled={busy} placeholder="https://www.youtube.com/watch?v=..." className="mt-1 w-full rounded-lg border border-neutral-700 bg-neutral-900 px-3 py-2 text-sm text-neutral-100" /></label><button type="button" disabled={busy || !video.trim()} onClick={() => change("video", video)} className="rounded-lg border border-neutral-700 px-3 py-2 text-sm text-neutral-200">Guardar video</button>{videoUrl && <button type="button" disabled={busy} onClick={() => change("video", null)} className="ml-3 text-sm text-red-200">Quitar video</button>}</div>
  </section>;
}
