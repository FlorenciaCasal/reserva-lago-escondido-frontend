"use client";
/* eslint-disable @next/next/no-img-element -- La imagen pública conserva su URL original y se difiere por visibilidad. */

import { useEffect, useRef, useState } from "react";

type Props = {
  src: string;
  alt: string;
  className: string;
  containerClassName?: string;
  revealWhenDecoded?: boolean;
};

export default function DeferredHomeImage({ src, alt, className, containerClassName = "block h-full w-full", revealWhenDecoded = false }: Props) {
  const containerRef = useRef<HTMLSpanElement>(null);
  const [shouldLoad, setShouldLoad] = useState(false);
  const [decodedSource, setDecodedSource] = useState<string | null>(null);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    if (typeof IntersectionObserver === "undefined") {
      setShouldLoad(true);
      return;
    }

    const observer = new IntersectionObserver(([entry]) => {
      if (!entry?.isIntersecting) return;
      setShouldLoad(true);
      observer.disconnect();
    }, { rootMargin: "400px", threshold: 0 });
    observer.observe(container);
    return () => observer.disconnect();
  }, []);

  const hiddenUntilDecoded = revealWhenDecoded && decodedSource !== src;

  return (
    <span ref={containerRef} className={containerClassName}>
      {shouldLoad && (
        <img
          src={src}
          alt={alt}
          loading="lazy"
          className={`${className}${hiddenUntilDecoded ? " opacity-0" : ""}`}
          onLoad={(event) => {
            if (!revealWhenDecoded) return;
            const image = event.currentTarget;
            const loadedUrl = image.currentSrc;
            const reveal = () => {
              if (image.isConnected && image.currentSrc === loadedUrl) setDecodedSource(src);
            };
            if (typeof image.decode === "function") {
              void image.decode().then(reveal).catch(reveal);
            } else {
              reveal();
            }
          }}
        />
      )}
      <noscript>
        <img src={src} alt={alt} loading="lazy" className={className} />
      </noscript>
    </span>
  );
}
