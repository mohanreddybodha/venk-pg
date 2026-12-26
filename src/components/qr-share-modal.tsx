"use client";

import { useEffect, useState } from "react";
import QRCode from "qrcode";
import { Check, Copy, Download, Share2, X } from "lucide-react";
import { toast } from "sonner";

interface QrShareModalProps {
  open: boolean;
  pgName: string;
  inviteUrl: string;
  onClose: () => void;
}

export function QrShareModal({ open, pgName, inviteUrl, onClose }: QrShareModalProps) {
  const [qrDataUrl, setQrDataUrl] = useState<string>("");
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!open || !inviteUrl) return;
    let active = true;
    QRCode.toDataURL(inviteUrl, {
      width: 512,
      margin: 2,
      errorCorrectionLevel: "M",
      color: { dark: "#0a0a0b", light: "#ffffff" },
    })
      .then((url) => {
        if (active) setQrDataUrl(url);
      })
      .catch(() => {
        toast.error("Could not generate QR code.");
      });
    return () => {
      active = false;
    };
  }, [open, inviteUrl]);

  if (!open) return null;

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(inviteUrl);
      setCopied(true);
      toast.success("Invite link copied to clipboard.");
      setTimeout(() => setCopied(false), 3000);
    } catch {
      toast.error("Could not copy link. Please copy it manually.");
    }
  };

  const handleShare = async () => {
    if (typeof navigator !== "undefined" && typeof navigator.share === "function") {
      try {
        await navigator.share({
          title: `${pgName} — Tenant Application`,
          text: `Please fill out your tenant registration form for ${pgName}:`,
          url: inviteUrl,
        });
        return;
      } catch (err) {
        if (err instanceof Error && err.name === "AbortError") return;
      }
    }
    await handleCopy();
  };

  const handleDownload = () => {
    if (!qrDataUrl) return;
    const link = document.createElement("a");
    link.href = qrDataUrl;
    link.download = `${pgName.toLowerCase().replace(/[^a-z0-9]+/g, "-")}-qr.png`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    toast.success("QR code downloaded.");
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="qr-modal-title"
    >
      <div className="w-full max-w-sm rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5 shadow-xl">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 id="qr-modal-title" className="text-base font-semibold">
              Invite Link &amp; QR Code
            </h2>
            <p className="text-xs text-[var(--fg-muted)]">
              Tenants scan this to open the 3-step application form.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1 text-[var(--fg-muted)] hover:bg-[var(--surface-muted)]"
            aria-label="Close QR dialog"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="mt-4 flex flex-col items-center rounded-xl border border-[var(--border)] bg-white p-4">
          {qrDataUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={qrDataUrl}
              alt={`QR code for ${pgName}`}
              className="h-48 w-48"
            />
          ) : (
            <div className="flex h-48 w-48 items-center justify-center text-xs text-slate-500">
              Generating QR...
            </div>
          )}
        </div>

        <div className="mt-3 rounded-xl border border-[var(--border)] bg-[var(--surface-muted)] px-3 py-2 text-xs break-all text-[var(--fg-muted)]">
          {inviteUrl}
        </div>

        <div className="mt-4 grid grid-cols-3 gap-2">
          <button
            type="button"
            onClick={handleShare}
            className="inline-flex flex-col items-center justify-center gap-1 rounded-xl bg-[var(--accent)] px-2 py-2.5 text-xs font-semibold text-[var(--accent-fg)] hover:opacity-95"
          >
            <Share2 className="h-4 w-4" />
            Share
          </button>
          <button
            type="button"
            onClick={handleCopy}
            className={`inline-flex flex-col items-center justify-center gap-1 rounded-xl border px-2 py-2.5 text-xs font-medium transition ${
              copied
                ? "border-emerald-500/40 bg-emerald-500/15 text-emerald-600 dark:text-emerald-400"
                : "border-[var(--border)] hover:bg-[var(--surface-muted)]"
            }`}
          >
            {copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
            {copied ? "Copied" : "Copy"}
          </button>
          <button
            type="button"
            onClick={handleDownload}
            disabled={!qrDataUrl}
            className="inline-flex flex-col items-center justify-center gap-1 rounded-xl border border-[var(--border)] px-2 py-2.5 text-xs font-medium hover:bg-[var(--surface-muted)] disabled:opacity-50"
          >
            <Download className="h-4 w-4" />
            Save PNG
          </button>
        </div>
      </div>
    </div>
  );
}
