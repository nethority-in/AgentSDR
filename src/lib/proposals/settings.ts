/**
 * Our side of every proposal: what we do, how we work, proof. Written once per
 * organization (Settings → Proposal content) and pasted into each proposal by
 * the script, so a proposal can be built and published without an AI call.
 * Pure and client-safe. Lines use " | " to separate the parts of one entry.
 */
import { safePhotoUrl } from "./contract";

export type ProposalSettingsContent = {
  /** One sentence: what we do for a company like this. Used in the introduction. */
  ourLine?: string;
  /** "First thing | what it is and why" */
  plan?: string[];
  /** What stays with them, one per line. */
  stays?: string[];
  /** "Day 0 | what is agreed" */
  thirty?: string[];
  /** "Access we need | why" */
  needs?: string[];
  /** "Client | Industry | Big number | What happened" (real results only) */
  results?: string[];
  resultsNote?: string;
  /** "Question | Answer" */
  faq?: string[];
  ctaTitle?: string;
  ctaBody?: string;
  /** Where "Book a call" goes (https). */
  bookUrl?: string;
  /** A short intro video (https). */
  videoUrl?: string;
  /** WhatsApp number, digits with the country code. */
  whatsapp?: string;
  /** Encrypted Google PageSpeed API key; never sent to the browser (settings.server.ts). */
  pagespeedKeyEnc?: string;
};

export const SETTINGS_LIMITS = { lines: 20, line: 600, text: 1200 } as const;

const lines = (value: unknown): string[] =>
  Array.isArray(value) ? value.filter((entry): entry is string => typeof entry === "string").map((entry) => entry.trim().slice(0, SETTINGS_LIMITS.line)).filter(Boolean).slice(0, SETTINGS_LIMITS.lines) : [];
const text = (value: unknown, max: number = SETTINGS_LIMITS.text) => (typeof value === "string" ? value.trim().slice(0, max) : "");

/** What the settings form sends, cleaned and bounded; empty fields are dropped. */
export function parseProposalSettings(raw: unknown): ProposalSettingsContent {
  const input = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const out: ProposalSettingsContent = {};
  for (const key of ["plan", "stays", "thirty", "needs", "results", "faq"] as const) {
    const value = lines(input[key]);
    if (value.length) out[key] = value;
  }
  for (const key of ["ourLine", "resultsNote", "ctaTitle", "ctaBody"] as const) {
    const value = text(input[key]);
    if (value) out[key] = value;
  }
  const book = safePhotoUrl(input.bookUrl);
  if (book) out.bookUrl = book;
  const video = safePhotoUrl(input.videoUrl);
  if (video) out.videoUrl = video;
  const whatsapp = text(input.whatsapp, 20).replace(/\D/g, "");
  if (whatsapp.length >= 8) out.whatsapp = whatsapp;
  return out;
}

/** "A | B | C" → ["A", "B", "C"]. */
export const splitParts = (line: string): string[] => line.split("|").map((part) => part.trim());
