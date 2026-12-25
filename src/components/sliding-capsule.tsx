"use client";

export interface SlidingCapsuleOption<T extends string> {
  id: T;
  label: string;
  badge?: number;
}

interface SlidingCapsuleProps<T extends string> {
  options: SlidingCapsuleOption<T>[];
  value: T;
  onChange: (value: T) => void;
  ariaLabel?: string;
  compact?: boolean;
}

/**
 * Google / Gemini style capsule-inside-capsule selector with a smoothly sliding active pill.
 */
export function SlidingCapsule<T extends string>({
  options,
  value,
  onChange,
  ariaLabel,
  compact = false,
}: SlidingCapsuleProps<T>) {
  const activeIndex = Math.max(
    0,
    options.findIndex((o) => o.id === value),
  );
  const count = options.length;

  return (
    <div
      role="tablist"
      aria-label={ariaLabel}
      className={`relative grid w-full rounded-full border border-[var(--border)] bg-[var(--surface-muted)] ${
        compact ? "p-0.5" : "p-1"
      }`}
      style={{ gridTemplateColumns: `repeat(${count}, minmax(0, 1fr))` }}
    >
      {/* Sliding active pill */}
      <div
        aria-hidden="true"
        className={`pointer-events-none absolute top-1 bottom-1 rounded-full bg-[var(--accent)] shadow-sm transition-transform duration-200 ease-out ${
          compact ? "top-0.5 bottom-0.5 left-0.5" : "left-1"
        }`}
        style={{
          width: `calc((100% - ${compact ? "4px" : "8px"}) / ${count})`,
          transform: `translateX(${activeIndex * 100}%)`,
        }}
      />

      {options.map((opt) => {
        const active = opt.id === value;
        return (
          <button
            key={opt.id}
            role="tab"
            type="button"
            aria-selected={active}
            onClick={() => onChange(opt.id)}
            className={`relative z-10 flex items-center justify-center gap-1.5 rounded-full text-xs transition-colors duration-200 ${
              compact ? "min-h-8 px-2.5" : "min-h-10 px-2"
            } ${
              active
                ? "font-semibold text-[var(--accent-fg)]"
                : "font-medium text-[var(--fg-muted)] hover:text-[var(--fg)]"
            }`}
          >
            <span className="truncate">{opt.label}</span>
            {opt.badge !== undefined && (
              <span
                className={`rounded-full px-1.5 py-0.5 text-[11px] font-semibold leading-none tabular-nums transition-colors duration-200 ${
                  active
                    ? "bg-black/15 text-[var(--accent-fg)]"
                    : "bg-[var(--surface)] text-[var(--fg-muted)]"
                }`}
              >
                {opt.badge}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}
