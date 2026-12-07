"use client";

import type { ButtonHTMLAttributes, ReactNode } from "react";

type Props = Omit<ButtonHTMLAttributes<HTMLButtonElement>, "aria-label" | "children"> & {
  label: string;
  disabledReason?: string;
  children: ReactNode;
};

export default function ActionIconButton({ label, disabledReason, children, type = "button", ...buttonProps }: Props) {
  const description = disabledReason ? `${label}: ${disabledReason}` : label;

  return (
    <span className="group relative inline-flex shrink-0">
      <button {...buttonProps} type={type} aria-label={description}>
        {children}
      </button>
      <span
        role="tooltip"
        className="pointer-events-none absolute bottom-full right-0 z-30 mb-2 w-max max-w-56 rounded-lg border border-neutral-700 bg-neutral-950 px-3 py-2 text-xs font-medium leading-relaxed text-neutral-100 opacity-0 shadow-2xl shadow-black/50 transition-opacity duration-150 group-hover:opacity-100 group-focus-within:opacity-100"
      >
        {description}
      </span>
    </span>
  );
}
