"use client";

import { AlertCircle, CheckCircle2, X } from "lucide-react";

export interface ToastMessage {
  id: string;
  type: "success" | "error";
  message: string;
}

export function ToastStack({
  toasts,
  onDismiss,
}: {
  toasts: ToastMessage[];
  onDismiss: (id: string) => void;
}) {
  if (toasts.length === 0) return null;

  return (
    <div className="fixed bottom-5 right-5 z-50 flex flex-col gap-2 max-w-sm w-[calc(100vw-2.5rem)] pointer-events-none">
      {toasts.map((t) => (
        <div
          key={t.id}
          className={`pointer-events-auto flex items-center justify-between gap-3 rounded-xl border px-3.5 py-3 text-xs shadow-2xl backdrop-blur-md animate-fade-up ${
            t.type === "error"
              ? "border-red-500/35 bg-[#120909]/95 text-red-200"
              : "border-[#1CD86A]/35 bg-[#0a0f0c]/95 text-zinc-100"
          }`}
        >
          <div className="flex items-center gap-2.5 min-w-0">
            {t.type === "error" ? (
              <AlertCircle className="h-4 w-4 shrink-0 text-red-400" />
            ) : (
              <CheckCircle2 className="h-4 w-4 shrink-0 text-[#1CD86A]" />
            )}
            <span className="truncate font-medium">{t.message}</span>
          </div>
          <button
            type="button"
            onClick={() => onDismiss(t.id)}
            className="rounded p-0.5 text-zinc-500 hover:text-white transition cursor-pointer shrink-0"
            aria-label="Dismiss notification"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      ))}
    </div>
  );
}
