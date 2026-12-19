"use client";

import React from "react";
import { getYouTubeThumbnailUrl, parseYouTubeVideoId } from "@/lib/youtube";

const fallbackImage = "/img/home.jpg";

export function contentThumbnailUrl(imageUrl?: string | null, videoUrl?: string | null, failedSources: ReadonlySet<string> = new Set()) {
  const videoId = imageUrl ? null : parseYouTubeVideoId(videoUrl);
  const primary = imageUrl || (videoId ? getYouTubeThumbnailUrl(videoId) : null);
  if (primary && !failedSources.has(primary)) return primary;
  return failedSources.has(fallbackImage) ? null : fallbackImage;
}

export default function AdminContentThumbnail({ imageUrl, videoUrl, title, className }: {
  imageUrl?: string | null;
  videoUrl?: string | null;
  title: string;
  className: string;
}) {
  const [failedSources, setFailedSources] = React.useState<Set<string>>(() => new Set());
  const source = contentThumbnailUrl(imageUrl, videoUrl, failedSources);
  if (!source) return <div className={`${className} bg-neutral-800`} aria-hidden="true" />;
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={source} alt={source === fallbackImage ? "Paisaje de la reserva" : imageUrl ? title : `Video principal de ${title}`} className={className} onError={() => setFailedSources((current) => new Set(current).add(source))} />
  );
}
