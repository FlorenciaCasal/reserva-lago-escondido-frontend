"use client";

import React from "react";

export function shouldScrollToOpenedForm(top: number, viewportHeight: number) {
  return top < 96 || top >= viewportHeight - 96;
}

/** Bring a newly opened inline editor into view without moving an already visible form. */
export function useScrollToOpenedForm(open: boolean, identity: string | null) {
  const ref = React.useRef<HTMLDivElement>(null);
  React.useEffect(() => {
    if (!open) return;
    const frame = window.requestAnimationFrame(() => {
      const node = ref.current;
      if (!node) return;
      const top = node.getBoundingClientRect().top;
      if (!shouldScrollToOpenedForm(top, window.innerHeight)) return;
      const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      node.scrollIntoView({ block: "start", behavior: reduced ? "instant" : "smooth" });
    });
    return () => window.cancelAnimationFrame(frame);
  }, [open, identity]);
  return ref;
}
