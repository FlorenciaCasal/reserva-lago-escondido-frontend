import { Trash2 } from "lucide-react";
import type { ButtonHTMLAttributes, ReactNode } from "react";

export default function MainMediaRemoveButton({ children, className = "", ...props }: ButtonHTMLAttributes<HTMLButtonElement> & { children: ReactNode }) {
  return (
    <button
      {...props}
      type="button"
      className={`inline-flex min-h-11 items-center justify-center gap-2 rounded-lg border border-red-700 bg-red-950/40 px-4 py-2 text-sm font-semibold text-red-100 transition hover:border-red-500 hover:bg-red-950/70 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-400 disabled:cursor-not-allowed disabled:opacity-50 ${className}`}
    >
      <Trash2 className="h-4 w-4 shrink-0" aria-hidden="true" />
      {children}
    </button>
  );
}
