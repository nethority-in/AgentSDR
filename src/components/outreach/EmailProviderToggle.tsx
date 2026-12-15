"use client";

import { useState, type ReactNode } from "react";

export type EmailProviderOption = { key: string; label: string; hint: string; panel: ReactNode };

/**
 * Switches which way of adding a mailbox is shown — Unipile or Mailjet — when
 * the organization has both connected. Only the view changes; mailboxes of
 * either kind keep working side by side, each sending through its own provider.
 */
export default function EmailProviderToggle({ options }: { options: EmailProviderOption[] }) {
  const [active, setActive] = useState(options[0]?.key);
  const current = options.find((option) => option.key === active) ?? options[0];
  if (!current) return null;
  return (
    <div className="flex flex-col gap-2">
      {options.length > 1 && (
        <div role="tablist" aria-label="Email provider" className="inline-flex w-fit rounded-lg bg-bg-weak-50 p-0.5">
          {options.map((option) => (
            <button
              key={option.key}
              type="button"
              role="tab"
              aria-selected={option.key === current.key}
              onClick={() => setActive(option.key)}
              className={`rounded-md px-3 py-1 text-label-sm ${
                option.key === current.key ? "bg-bg-white-0 text-text-strong-950 shadow-sm" : "text-text-sub-600"
              }`}
            >
              {option.label}
            </button>
          ))}
        </div>
      )}
      <p className="text-paragraph-xs text-text-sub-600">{current.hint}</p>
      {current.panel}
    </div>
  );
}
