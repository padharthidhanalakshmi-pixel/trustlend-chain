"use client";

import { useRef } from "react";

/** Six single-digit boxes: auto-advance, backspace to previous, paste a full code. */
export default function OtpInput({
  value,
  onChange,
  onComplete,
  disabled,
  invalid,
}: {
  value: string;
  onChange: (v: string) => void;
  onComplete?: (v: string) => void;
  disabled?: boolean;
  invalid?: boolean;
}) {
  const refs = useRef<(HTMLInputElement | null)[]>([]);
  const digits = Array.from({ length: 6 }, (_, i) => value[i] ?? "");

  const set = (next: string) => {
    const clean = next.replace(/\D/g, "").slice(0, 6);
    onChange(clean);
    if (clean.length === 6) onComplete?.(clean);
  };

  return (
    <div
      className="flex justify-between gap-2"
      onPaste={e => {
        e.preventDefault();
        const pasted = e.clipboardData.getData("text").replace(/\D/g, "").slice(0, 6);
        set(pasted);
        refs.current[Math.min(pasted.length, 5)]?.focus();
      }}
    >
      {digits.map((d, i) => (
        <input
          key={i}
          ref={el => {
            refs.current[i] = el;
          }}
          value={d}
          disabled={disabled}
          inputMode="numeric"
          autoComplete={i === 0 ? "one-time-code" : "off"}
          aria-label={`Digit ${i + 1}`}
          maxLength={1}
          autoFocus={i === 0}
          onFocus={e => e.target.select()}
          onChange={e => {
            const ch = e.target.value.replace(/\D/g, "").slice(-1);
            if (!ch) return;
            const arr = [...digits];
            arr[i] = ch;
            set(arr.join(""));
            refs.current[i + 1]?.focus();
          }}
          onKeyDown={e => {
            if (e.key === "Backspace") {
              e.preventDefault();
              const arr = [...digits];
              if (arr[i]) arr[i] = "";
              else if (i > 0) {
                arr[i - 1] = "";
                refs.current[i - 1]?.focus();
              }
              onChange(arr.join(""));
            } else if (e.key === "ArrowLeft") refs.current[i - 1]?.focus();
            else if (e.key === "ArrowRight") refs.current[i + 1]?.focus();
          }}
          className={`size-12 rounded-xl border bg-surface text-center font-mono text-xl font-bold text-navy outline-none transition sm:size-14 sm:text-2xl ${
            invalid
              ? "border-red-300 bg-red-50/50"
              : d
                ? "border-steel shadow-sm"
                : "border-mist focus:border-steel focus:shadow-[0_0_0_4px_rgb(199_210_254/.35)]"
          }`}
        />
      ))}
    </div>
  );
}
