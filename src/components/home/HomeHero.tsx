"use client";

import { useEffect, useState } from "react";
import Image from "next/image";
import type { HomeContent } from "@/types/home";

export const HERO_FALLBACK_IMAGE = "/img/home-hero-fallback.webp";
export function heroImageSource(source: string): string {
  return source && source !== "/img/home.jpg" ? source : HERO_FALLBACK_IMAGE;
}
export function heroImageAfterError(current: string): string {
  return current === HERO_FALLBACK_IMAGE ? current : HERO_FALLBACK_IMAGE;
}

export function heroPlaceholderForImage(
  source: string,
  image: string,
  placeholder?: HomeContent["heroImagePlaceholder"],
): string | null {
  return image === source && placeholder?.imageUrl === source
    && placeholder.dataUrl.startsWith("data:image/webp;base64,")
    ? placeholder.dataUrl : null;
}

function HeroBackground({ source, placeholder }: { source: string; placeholder?: HomeContent["heroImagePlaceholder"] }) {
  const [image, setImage] = useState(heroImageSource(source));
  const [decoded, setDecoded] = useState(false);
  const [showPlaceholder, setShowPlaceholder] = useState(true);
  const tinyImage = showPlaceholder ? heroPlaceholderForImage(source, source, placeholder) : null;

  useEffect(() => {
    if (!decoded || !tinyImage) return;
    const timeout = window.setTimeout(() => setShowPlaceholder(false), 350);
    return () => window.clearTimeout(timeout);
  }, [decoded, tinyImage]);

  return (
    <>
      {tinyImage && (
        <Image
          src={tinyImage}
          alt=""
          aria-hidden="true"
          fill
          unoptimized
          loading="eager"
          sizes="100vw"
          className="absolute inset-0 h-full w-full object-cover object-center lg:object-[center_25%]"
        />
      )}
      <Image
        src={image}
        alt="Reserva Natural Lago Escondido"
        fill
        unoptimized
        priority
        fetchPriority="high"
        sizes="100vw"
        className={`object-cover object-center lg:object-[center_25%] ${tinyImage && image === source ? "transition-opacity duration-300 ease-out motion-reduce:transition-none" : ""} ${tinyImage && !decoded ? "opacity-0" : "opacity-100"}`}
        onLoad={(event) => {
          const element = event.currentTarget;
          const loadedSource = element.currentSrc;
          void element.decode().then(() => {
            if (element.currentSrc === loadedSource) setDecoded(true);
          }).catch(() => {
            if (element.currentSrc === loadedSource) {
              setImage(heroImageAfterError);
              setDecoded(false);
            }
          });
        }}
        onError={() => {
          setImage(heroImageAfterError);
          setDecoded(false);
        }}
      />
    </>
  );
}

export default function HomeHero({ content }: { content: HomeContent }) {
  return (
    <section className="relative isolate min-h-[520px] overflow-hidden bg-neutral-950 text-white sm:min-h-[600px] lg:min-h-[44vh]">
      <HeroBackground key={content.heroImageUrl} source={content.heroImageUrl} placeholder={content.heroImagePlaceholder} />
      <div className="relative mx-auto flex min-h-[520px] max-w-7xl items-start px-6 pb-0 pt-80 sm:min-h-[70vh] sm:px-8 xl:px-0 lg:pb-10 lg:pt-66">
        <div className="max-w-[590px]">
          {/* <p className="mb-4 text-xs font-bold uppercase tracking-[0.18em] text-white/80 [text-shadow:0_2px_12px_rgba(0,0,0,0.55)]">
            Reserva Natural Lago Escondido
          </p> */}
          <h1 className="text-[34px] font-bold leading-[1.08] text-white [text-shadow:0_5px_30px_rgba(0,0,0,0.95)] sm:text-[40px] lg:text-[40px]">
            {content.heroTitle}
          </h1>
          <p className="mt-2 max-w-[430px] text-base font-medium leading-7 text-white/90 [text-shadow:0_4px_24px_rgba(0,0,0,0.95)] sm:text-lg">
            {content.heroSubtitle}
          </p>
        </div>
      </div>
    </section>
  );
}
