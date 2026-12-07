"use client";

import React from "react";
import { Clipboard, Loader2, Save, Sparkles } from "lucide-react";
import {
  generateNewsSocialContent,
  listNewsSocialContents,
  saveNewsSocialContent,
} from "@/services/news";
import { generateProposalSocialContent, saveProposalSocialContent } from "@/services/editorialProposals";
import { useEditorialVersion } from "@/components/admin/EditorialVersionContext";
import { EditorialProposalAccess } from "@/components/admin/EditorialManagersContext";
import { useProposalPendingChanges } from "@/components/admin/ProposalPendingChanges";
import { useConfirmDialog } from "@/components/admin/ConfirmDialog";
import { useToast } from "@/components/ui/Toast";
import { editorialErrorMessage } from "@/lib/editorial-http";
import { requireEditorialVersion } from "@/lib/editorial-http";
import type { News, NewsSocialContent, NewsSocialContentInput, SocialPlatform } from "@/types/news";

const inputClass =
  "w-full rounded-lg border border-neutral-700 bg-neutral-950 px-3 py-2 text-sm text-neutral-100 outline-none transition placeholder:text-neutral-500 focus:border-primary focus:ring-2 focus:ring-primary/20 disabled:opacity-60";

const emptyContent: Record<SocialPlatform, NewsSocialContentInput> = {
  INSTAGRAM: {
    caption: "",
    body: "",
    hashtags: "",
    callToAction: "",
    altText: "",
  },
  FACEBOOK: {
    caption: "",
    body: "",
    hashtags: "",
    callToAction: "",
    altText: "",
  },
};

type Props = {
  news: News;
  proposalId?: string;
  readOnly?: boolean;
};

function platformLabel(platform: SocialPlatform) {
  return platform === "INSTAGRAM" ? "Instagram" : "Facebook";
}

export function SocialPlatformTabs({ activePlatform, onSelect }: { activePlatform: SocialPlatform; onSelect: (platform: SocialPlatform) => void }) {
  return <div className="inline-flex rounded-lg border border-neutral-800 bg-neutral-900 p-1">
    {(["INSTAGRAM", "FACEBOOK"] as SocialPlatform[]).map((platform) => (
      <button key={platform} type="button" onClick={() => onSelect(platform)}
        className={`rounded-md px-4 py-2 text-sm font-semibold transition ${activePlatform === platform ? "bg-primary text-white" : "text-neutral-300 hover:bg-neutral-800"}`}>
        {platformLabel(platform)}
      </button>
    ))}
  </div>;
}

function getCopyText(platform: SocialPlatform, content: NewsSocialContentInput) {
  if (platform === "INSTAGRAM") {
    return [content.caption, content.callToAction, content.hashtags].filter(Boolean).join("\n\n");
  }
  return [content.body, content.callToAction, content.hashtags].filter(Boolean).join("\n\n");
}

function hasSocialContent(platform: SocialPlatform, content: NewsSocialContentInput) {
  const fields =
    platform === "INSTAGRAM"
      ? [content.caption, content.hashtags, content.altText, content.callToAction]
      : [content.body, content.hashtags, content.callToAction];

  return fields.some((field) => Boolean(field?.trim()));
}

export default function NewsSocialManager({ news, proposalId, readOnly = false }: Props) {
  const { coordinator, blocked, busy: versionBusy } = useEditorialVersion();
  const proposalAccess = React.useContext(EditorialProposalAccess);
  if (coordinator.identity.contentType !== "NEWS" || coordinator.identity.contentId !== news.id ||
      (proposalId ? coordinator.identity.mode !== "proposal" || coordinator.identity.proposalId !== proposalId || !proposalAccess
        : coordinator.identity.mode === "proposal")) throw new Error("El gestor social pertenece a otro contenido editorial.");
  const toast = useToast();
  const { confirm, dialog } = useConfirmDialog();
  const [activePlatform, setActivePlatform] = React.useState<SocialPlatform>("INSTAGRAM");
  const [contents, setContents] = React.useState<Record<SocialPlatform, NewsSocialContentInput>>(emptyContent);
  const [savedContents, setSavedContents] = React.useState<Record<SocialPlatform, NewsSocialContentInput>>(emptyContent);
  const [resultVisible, setResultVisible] = React.useState<Record<SocialPlatform, boolean>>({
    INSTAGRAM: false,
    FACEBOOK: false,
  });
  const [instructions, setInstructions] = React.useState<Record<SocialPlatform, string>>({
    INSTAGRAM: "",
    FACEBOOK: "",
  });
  const [loading, setLoading] = React.useState(true);
  const [generating, setGenerating] = React.useState<SocialPlatform | null>(null);
  const [saving, setSaving] = React.useState<SocialPlatform | null>(null);
  const [copied, setCopied] = React.useState<string | null>(null);
  const [error, setError] = React.useState<string | null>(null);

  React.useEffect(() => {
    setLoading(true);
    const currentProposal = proposalId ? proposalAccess?.get() : undefined;
    const source = proposalId
      ? Promise.resolve(currentProposal?.contentType === "NEWS" ? currentProposal.snapshot.social : [])
      : listNewsSocialContents(news.id);
    source
      .then((items) => {
        const next = { ...emptyContent };
        const visible = {
          INSTAGRAM: false,
          FACEBOOK: false,
        };

        items.forEach((item: NewsSocialContentInput & { platform: SocialPlatform }) => {
          const itemContent = {
            caption: item.caption ?? "",
            body: item.body ?? "",
            hashtags: item.hashtags ?? "",
            callToAction: item.callToAction ?? "",
            altText: item.altText ?? "",
          };

          next[item.platform] = itemContent;
          visible[item.platform] = hasSocialContent(item.platform, itemContent);
        });
        setContents(next);
        setSavedContents(next);
        setResultVisible(visible);
      })
      .catch(() => setError("No se pudieron cargar los borradores sociales."))
      .finally(() => setLoading(false));
  }, [news.id, proposalId, proposalAccess]);

  const content = contents[activePlatform];
  const busy = loading || versionBusy || Boolean(generating) || Boolean(saving);
  const showResult = resultVisible[activePlatform];
  const dirty = (platform: SocialPlatform) => JSON.stringify(contents[platform]) !== JSON.stringify(savedContents[platform]);
  useProposalPendingChanges(Boolean(proposalId && !readOnly && (["INSTAGRAM", "FACEBOOK"] as SocialPlatform[]).some(dirty)));
  const canSave = !readOnly && !blocked && showResult && hasSocialContent(activePlatform, content) && (!proposalId || dirty(activePlatform));

  function setField<K extends keyof NewsSocialContentInput>(key: K, value: NewsSocialContentInput[K]) {
    setContents((current) => ({
      ...current,
      [activePlatform]: {
        ...current[activePlatform],
        [key]: value,
      },
    }));
  }

  async function onGenerate(platform: SocialPlatform) {
    if (busy || readOnly || blocked) return;
    if (dirty(platform) && !await confirm({ title: `Regenerar ${platformLabel(platform)}`, description: "Se reemplazarán los cambios sin guardar de esta plataforma. ¿Querés continuar?", confirmLabel: "Regenerar", destructive: true })) return;
    setGenerating(platform);
    setError(null);

    try {
      const generated = proposalId
        ? await coordinator.prepare(() => generateProposalSocialContent(proposalId, platform, { instructions: instructions[platform] }, requireEditorialVersion(coordinator.getSnapshot().version), { identity: coordinator.identity }))
        : await coordinator.run((context) => generateNewsSocialContent(news.id, platform, { instructions: instructions[platform] }, context));
      setContents((current) => ({
        ...current,
        [platform]: {
          caption: generated.caption ?? "",
          body: generated.body ?? "",
          hashtags: generated.hashtags ?? "",
          callToAction: generated.callToAction ?? "",
          altText: generated.altText ?? "",
        },
      }));
      setResultVisible((current) => ({ ...current, [platform]: true }));
      toast(`${platformLabel(platform)} generado. Revisalo y guardalo para persistirlo.`, undefined, "success");
    } catch (err) {
      setError(editorialErrorMessage(err, `No se pudo generar ${platformLabel(platform)}.`));
    } finally {
      setGenerating(null);
    }
  }

  async function onSave(platform: SocialPlatform) {
    if (busy || (proposalId && !dirty(platform)) || readOnly || blocked) return;
    setSaving(platform);
    setError(null);

    try {
      const saved = proposalId
        ? await coordinator.run((context) => saveProposalSocialContent(proposalId, platform, contents[platform], context.expectedVersion, context))
        : await coordinator.run((context) => saveNewsSocialContent(news.id, platform, contents[platform], context));
      if (proposalId && proposalAccess) proposalAccess.confirmed(saved as import("@/types/editorial").EditorialProposal);
      const confirmed = proposalId
        ? (saved as import("@/types/editorial").EditorialProposal).snapshot.contentType === "NEWS"
          ? (saved as import("@/types/editorial").EditorialProposal & { snapshot: import("@/types/editorial").NewsEditorialSnapshot }).snapshot.social.find((item) => item.platform === platform)
          : undefined
        : saved as NewsSocialContent;
      if (!confirmed) throw new Error("La respuesta no confirmó el texto social guardado.");
      const confirmedContent = {
        caption: confirmed.caption ?? "", body: confirmed.body ?? "", hashtags: confirmed.hashtags ?? "",
        callToAction: confirmed.callToAction ?? "", altText: confirmed.altText ?? "",
      };
      setContents((current) => ({
        ...current,
        [platform]: confirmedContent,
      }));
      setSavedContents((current) => ({ ...current, [platform]: confirmedContent }));
      toast(`${platformLabel(platform)} guardado correctamente.`, undefined, "success");
    } catch (err) {
      setError(editorialErrorMessage(err, `No se pudo guardar ${platformLabel(platform)}.`));
    } finally {
      setSaving(null);
    }
  }

  async function copyText(label: string, value?: string | null) {
    const text = value?.trim();
    if (!text) return;
    await navigator.clipboard.writeText(text);
    setCopied(label);
    window.setTimeout(() => setCopied(null), 1600);
  }

  return (
    <section className="rounded-xl border border-neutral-800 bg-neutral-950" id="news-social">
      <div className="border-b border-neutral-800 px-4 py-4">
        <p className="text-xs font-medium uppercase tracking-wide text-primary-light">
          Redes sociales
        </p>
        <h2 className="text-base font-semibold text-neutral-100">Preparación manual</h2>
      </div>

      <div className="border-b border-neutral-800 p-4">
        <SocialPlatformTabs activePlatform={activePlatform} onSelect={setActivePlatform} />
      </div>

      {dialog}
      {(error || copied) && (
        <div className="fixed left-1/2 top-16 z-50 w-fit max-w-[calc(100%-2rem)] -translate-x-1/2 sm:top-4 sm:max-w-3xl">
          <div
            className={`rounded-lg border p-3 text-sm shadow-2xl shadow-black/40 backdrop-blur-md ${
              error
                ? "border-red-800 bg-red-950/95 text-red-200"
                : "border-green-800 bg-green-950/95 text-green-200"
            }`}
          >
            {copied ? `${copied} copiado.` : error}
          </div>
        </div>
      )}

      <div className="grid gap-4 p-4 lg:grid-cols-[minmax(0,1fr)_360px]">
        <div className="space-y-4">
          <label className="block space-y-1">
            <span className="text-xs font-medium uppercase tracking-wide text-neutral-400">
              Indicaciones para regenerar (opcional)
            </span>
            <textarea
              className={`${inputClass} min-h-20 resize-y`}
              disabled={busy || readOnly}
              value={instructions[activePlatform]}
              onChange={(event) =>
                setInstructions((current) => ({ ...current, [activePlatform]: event.target.value }))
              }
            />
          </label>

          {showResult && (
            <>
              {activePlatform === "INSTAGRAM" ? (
                <>
                  <label className="block space-y-1">
                    <span className="text-xs font-medium uppercase tracking-wide text-neutral-400">
                      Caption
                    </span>
                    <textarea
                      className={`${inputClass} min-h-36 resize-y leading-relaxed`}
                      disabled={busy || readOnly}
                      value={content.caption ?? ""}
                      onChange={(event) => setField("caption", event.target.value)}
                    />
                  </label>

                  <label className="block space-y-1">
                    <span className="text-xs font-medium uppercase tracking-wide text-neutral-400">
                      Hashtags
                    </span>
                    <textarea
                      className={`${inputClass} min-h-20 resize-y`}
                      disabled={busy || readOnly}
                      value={content.hashtags ?? ""}
                      onChange={(event) => setField("hashtags", event.target.value)}
                    />
                  </label>

                  <label className="block space-y-1">
                    <span className="text-xs font-medium uppercase tracking-wide text-neutral-400">
                      Texto alternativo
                    </span>
                    <textarea
                      className={`${inputClass} min-h-20 resize-y`}
                      disabled={busy || readOnly}
                      value={content.altText ?? ""}
                      onChange={(event) => setField("altText", event.target.value)}
                    />
                  </label>
                </>
              ) : (
                <>
                  <label className="block space-y-1">
                    <span className="text-xs font-medium uppercase tracking-wide text-neutral-400">
                      Texto para Facebook
                    </span>
                    <textarea
                      className={`${inputClass} min-h-44 resize-y leading-relaxed`}
                      disabled={busy || readOnly}
                      value={content.body ?? ""}
                      onChange={(event) => setField("body", event.target.value)}
                    />
                  </label>

                  <label className="block space-y-1">
                    <span className="text-xs font-medium uppercase tracking-wide text-neutral-400">
                      Hashtags opcionales
                    </span>
                    <textarea
                      className={`${inputClass} min-h-16 resize-y`}
                      disabled={busy || readOnly}
                      value={content.hashtags ?? ""}
                      onChange={(event) => setField("hashtags", event.target.value)}
                    />
                  </label>
                </>
              )}

              <label className="block space-y-1">
                <span className="text-xs font-medium uppercase tracking-wide text-neutral-400">
                  CTA
                </span>
                <input
                  className={inputClass}
                  disabled={busy || readOnly}
                  value={content.callToAction ?? ""}
                  onChange={(event) => setField("callToAction", event.target.value)}
                />
              </label>
            </>
          )}

          <div className="flex flex-col gap-2 sm:flex-row sm:justify-end">
            {!readOnly && !showResult && <button type="button" disabled={busy || blocked}
              onClick={() => setResultVisible((current) => ({ ...current, [activePlatform]: true }))}
              className="rounded-lg border border-neutral-700 px-4 py-2.5 text-sm font-semibold text-neutral-100 hover:bg-neutral-800 disabled:opacity-50">
              Preparar manualmente
            </button>}
            {!readOnly && <button
              type="button"
              disabled={busy || blocked}
              onClick={() => onGenerate(activePlatform)}
              className="inline-flex items-center justify-center gap-2 rounded-lg border border-neutral-700 px-4 py-2.5 text-sm font-semibold text-neutral-100 transition hover:bg-neutral-800 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {generating === activePlatform ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}
              Generar
            </button>}
            {!readOnly && <button
              type="button"
              disabled={busy || !canSave}
              onClick={() => onSave(activePlatform)}
              className="inline-flex items-center justify-center gap-2 rounded-lg bg-primary px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-primary-dark disabled:cursor-not-allowed disabled:bg-neutral-700 disabled:text-neutral-400"
            >
              {saving === activePlatform ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
              Guardar
            </button>}
          </div>
        </div>

        {showResult ? (
          <SocialPreview
            news={news}
            platform={activePlatform}
            content={content}
            onCopy={copyText}
          />
        ) : (
          <aside className="rounded-xl border border-dashed border-neutral-700 bg-neutral-900/40 p-5 text-sm leading-6 text-neutral-400">
            Genera el contenido para {platformLabel(activePlatform)}. El resultado aparecera aca para revisar, editar, previsualizar y copiar.
          </aside>
        )}
      </div>
    </section>
  );
}

type PreviewProps = {
  news: News;
  platform: SocialPlatform;
  content: NewsSocialContentInput;
  onCopy: (label: string, value?: string | null) => void;
};

export function SocialPreview({ news, platform, content, onCopy }: PreviewProps) {
  const copyAll = getCopyText(platform, content);

  return (
    <aside className="rounded-xl border border-neutral-800 bg-neutral-900/70 p-4">
      <div className="mb-3 flex items-center justify-between gap-2">
        <p className="text-xs font-medium uppercase tracking-wide text-primary-light">
          Vista previa de {platformLabel(platform)}
        </p>
        <button
          type="button"
          disabled={!copyAll}
          onClick={() => onCopy("Contenido completo", copyAll)}
          className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-neutral-700 text-neutral-200 hover:bg-neutral-800 disabled:opacity-40"
          aria-label="Copiar contenido completo"
        >
          <Clipboard className="h-3.5 w-3.5" />
        </button>
      </div>

      <div className={platform === "INSTAGRAM" ? "mx-auto max-w-[320px] overflow-hidden rounded-xl border border-neutral-700 bg-black" : "rounded-xl border border-neutral-700 bg-neutral-950"}>
        <div className="flex items-center gap-3 border-b border-neutral-800 px-3 py-3">
          <div className="h-9 w-9 rounded-full bg-primary/80" />
          <div>
            <p className="text-sm font-semibold text-neutral-100">Reserva Natural Lago Escondido</p>
            <p className="text-xs text-neutral-500">{platformLabel(platform)}</p>
          </div>
        </div>

        {news.imageUrl && (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={news.imageUrl} alt={content.altText || news.title} className="aspect-square w-full object-cover" />
        )}

        <div className="space-y-3 p-3 text-sm leading-6 text-neutral-200">
          {platform === "INSTAGRAM" ? (
            <>
              <p className="whitespace-pre-wrap">{content.caption || "El caption generado aparecera aca."}</p>
              {content.callToAction && <p className="font-semibold text-primary-light">{content.callToAction}</p>}
              {content.hashtags && <p className="whitespace-pre-wrap text-sky-300">{content.hashtags}</p>}
              {content.altText && (
                <p className="border-t border-neutral-800 pt-3 text-xs leading-5 text-neutral-400">
                  Alt text: {content.altText}
                </p>
              )}
            </>
          ) : (
            <>
              <p className="whitespace-pre-wrap">{content.body || "El texto adaptado para Facebook aparecera aca."}</p>
              {content.callToAction && <p className="font-semibold text-primary-light">{content.callToAction}</p>}
              {content.hashtags && <p className="whitespace-pre-wrap text-sky-300">{content.hashtags}</p>}
            </>
          )}
        </div>
      </div>

      <div className="mt-3 grid gap-2 sm:grid-cols-2">
        {platform === "INSTAGRAM" && (
          <>
            <CopyButton label="Caption" value={content.caption} onCopy={onCopy} />
            <CopyButton label="Hashtags" value={content.hashtags} onCopy={onCopy} />
            <CopyButton label="Texto alternativo" value={content.altText} onCopy={onCopy} />
          </>
        )}
        {platform === "FACEBOOK" && (
          <>
            <CopyButton label="Texto" value={content.body} onCopy={onCopy} />
            <CopyButton label="Hashtags" value={content.hashtags} onCopy={onCopy} />
          </>
        )}
        <CopyButton label="CTA" value={content.callToAction} onCopy={onCopy} />
      </div>
    </aside>
  );
}

type CopyButtonProps = {
  label: string;
  value?: string | null;
  onCopy: (label: string, value?: string | null) => void;
};

function CopyButton({ label, value, onCopy }: CopyButtonProps) {
  return (
    <button
      type="button"
      disabled={!value?.trim()}
      onClick={() => onCopy(label, value)}
      className="inline-flex items-center justify-center gap-2 rounded-lg border border-neutral-700 px-3 py-2 text-xs font-semibold text-neutral-100 hover:bg-neutral-800 disabled:opacity-40"
    >
      <Clipboard className="h-3.5 w-3.5" />
      {label}
    </button>
  );
}
