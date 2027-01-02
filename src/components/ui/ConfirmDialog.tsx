"use client";

import { useEffect, useState } from "react";
import { AlertTriangle, Loader2, X } from "lucide-react";

export interface ConfirmDialogOptions {
  title: string;
  description: string;
  confirmLabel?: string;
  cancelLabel?: string;
  variant?: "danger" | "default";
  onConfirm: () => Promise<void> | void;
}

export function ConfirmDialog({
  options,
  onClose,
}: {
  options: ConfirmDialogOptions | null;
  onClose: () => void;
}) {
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!options) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape" && !busy) {
        onClose();
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [options, busy, onClose]);

  if (!options) return null;

  const isDanger = options.variant !== "default";

  async function handleConfirm() {
    if (!options) return;
    setBusy(true);
    try {
      await options.onConfirm();
      onClose();
    } finally {
      setBusy(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4"
      onClick={() => {
        if (!busy) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        className="w-full max-w-md rounded-2xl border border-[#262626] bg-[#0a0a0a] p-6 text-white shadow-[0_24px_80px_rgba(0,0,0,0.85)] animate-fade-up"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-4">
          <div className="flex items-start gap-3.5">
            <div
              className={`mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border ${
                isDanger
                  ? "border-red-500/30 bg-red-500/10 text-red-400"
                  : "border-[#1CD86A]/30 bg-[#1CD86A]/10 text-[#1CD86A]"
              }`}
            >
              <AlertTriangle className="h-4 w-4" />
            </div>
            <div>
              <h2 className="text-sm font-semibold tracking-[-0.01em] text-white">
                {options.title}
              </h2>
              <p className="mt-1.5 text-xs leading-relaxed text-[#B9B9B5]">
                {options.description}
              </p>
            </div>
          </div>

          <button
            type="button"
            disabled={busy}
            onClick={onClose}
            className="rounded-lg p-1 text-zinc-500 hover:bg-[#141414] hover:text-white transition cursor-pointer disabled:opacity-40"
            aria-label="Close dialog"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="mt-6 flex items-center justify-end gap-2.5 border-t border-[#1a1a1a] pt-4">
          <button
            type="button"
            disabled={busy}
            onClick={onClose}
            className="rounded-lg border border-[#262626] bg-[#121212] px-3.5 py-2 text-xs font-medium text-zinc-300 hover:border-[#3c3c3c] hover:text-white transition cursor-pointer disabled:opacity-50"
          >
            {options.cancelLabel || "Cancel"}
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={handleConfirm}
            className={`inline-flex items-center gap-1.5 rounded-lg px-4 py-2 text-xs font-semibold transition cursor-pointer disabled:opacity-50 ${
              isDanger
                ? "bg-red-500 text-white hover:bg-red-400"
                : "bg-[#1CD86A] text-black hover:bg-[#19c460]"
            }`}
          >
            {busy && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
            {options.confirmLabel || "Delete"}
          </button>
        </div>
      </div>
    </div>
  );
}
