"use client";

import { useState, type ReactNode } from "react";
import { Check, ChevronDown } from "lucide-react";
import { BottomSheet } from "./bottom-sheet";

export interface ThemedSelectOption {
  value: string;
  label: string;
  labelNode?: ReactNode;
  subtitle?: string;
  subtitleNode?: ReactNode;
  badge?: string;
  badgeTone?: "neutral" | "success" | "danger";
  disabled?: boolean;
}

interface ThemedSelectProps {
  label: string;
  placeholder?: string;
  value: string;
  options: ThemedSelectOption[];
  onChange: (value: string) => void;
  error?: string;
  disabled?: boolean;
  sheetTitle?: string;
  sheetDescription?: string;
}

export function ThemedSelect({
  label,
  placeholder = "Select an option",
  value,
  options,
  onChange,
  error,
  disabled = false,
  sheetTitle,
  sheetDescription,
}: ThemedSelectProps) {
  const [open, setOpen] = useState(false);
  const selected = options.find((o) => o.value === value) ?? null;

  return (
    <div className="space-y-1">
      {label && (
        <span className="block text-xs font-medium text-[var(--fg-muted)]">{label}</span>
      )}
      <button
        type="button"
        disabled={disabled}
        onClick={() => setOpen(true)}
        className={`flex min-h-10 w-full items-center justify-between gap-2 rounded-full border bg-[var(--bg)] px-3.5 text-left text-sm transition active:scale-[0.99] disabled:opacity-50 ${
          error
            ? "border-red-500"
            : open
              ? "border-[var(--accent)]"
              : "border-[var(--border)] hover:border-[var(--accent)]/60"
        }`}
      >
        <span
          className={`truncate ${
            selected ? "font-medium text-[var(--fg)]" : "text-[var(--fg-muted)]"
          }`}
        >
          {selected ? selected.label : placeholder}
        </span>
        <ChevronDown className="h-4 w-4 shrink-0 text-[var(--fg-muted)]" />
      </button>
      {error && <p className="text-xs text-red-500">{error}</p>}

      <BottomSheet
        open={open}
        title={sheetTitle ?? label}
        description={sheetDescription}
        onClose={() => setOpen(false)}
      >
        <div className="divide-y divide-[var(--border)] overflow-hidden rounded-2xl border border-[var(--border)] bg-[var(--bg)]">
          {options.length === 0 ? (
            <p className="px-4 py-6 text-center text-xs text-[var(--fg-muted)]">
              No options available.
            </p>
          ) : (
            options.map((opt) => {
              const isSelected = opt.value === value;
              return (
                <button
                  key={opt.value}
                  type="button"
                  disabled={opt.disabled}
                  onClick={() => {
                    onChange(opt.value);
                    setOpen(false);
                  }}
                  className={`flex min-h-13 w-full items-center justify-between gap-3 px-4 py-3 text-left transition ${
                    opt.disabled
                      ? "cursor-not-allowed opacity-45"
                      : isSelected
                        ? "bg-[var(--accent)]/12"
                        : "hover:bg-[var(--surface-muted)]"
                  }`}
                >
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-sm font-medium tabular-nums">
                      {opt.labelNode ?? opt.label}
                    </div>
                    {(opt.subtitleNode || opt.subtitle) && (
                      <div className="mt-0.5 truncate text-xs tabular-nums text-[var(--fg-muted)]">
                        {opt.subtitleNode ?? opt.subtitle}
                      </div>
                    )}
                  </div>
                  <div className="flex shrink-0 items-center gap-2">
                    {opt.badge && (
                      <span
                        className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                          opt.badgeTone === "danger"
                            ? "bg-red-500/15 text-red-500"
                            : opt.badgeTone === "success"
                              ? "bg-emerald-500/15 text-emerald-600 dark:text-emerald-400"
                              : "bg-[var(--surface-muted)] text-[var(--fg-muted)]"
                        }`}
                      >
                        {opt.badge}
                      </span>
                    )}
                    {isSelected && <Check className="h-4 w-4 text-[var(--accent)]" />}
                  </div>
                </button>
              );
            })
          )}
        </div>
      </BottomSheet>
    </div>
  );
}
