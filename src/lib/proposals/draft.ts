import { defaultProposalContent, newSectionId, parseProposalContent, type ParsedContent, type ProposalSender } from "./contract";

/** The function the writer answers through: the page's words, without ids, button or footer (code sets those). */
export function proposalDraftJsonSchema(): Record<string, unknown> {
  const text = { type: "string" };
  return {
    type: "object",
    additionalProperties: false,
    required: ["headline", "intro", "stats", "sections", "ctaTitle", "ctaBody"],
    properties: {
      headline: text,
      intro: text,
      stats: {
        type: "array",
        maxItems: 6,
        items: { type: "object", additionalProperties: false, required: ["value", "label", "source"], properties: { value: text, label: text, source: text } },
      },
      sections: {
        type: "array",
        maxItems: 8,
        items: {
          type: "object",
          additionalProperties: false,
          required: ["title", "body", "items"],
          properties: {
            title: text,
            body: text,
            items: { type: "array", maxItems: 12, items: text },
            layout: { type: "string", enum: ["rows", "arrows", "checks", "chips"] },
            note: text,
            aside: {
              type: "object",
              additionalProperties: false,
              required: ["title", "items"],
              properties: { title: text, items: { type: "array", maxItems: 8, items: text } },
            },
          },
        },
      },
      ctaTitle: text,
      ctaBody: text,
    },
  };
}

/**
 * The writer's answer, made into a page: our own kicker, button and footer,
 * fresh section ids, and the same size checks an edit goes through. Throws on a
 * malformed answer so the call is retried.
 */
export function proposalFromDraftOutput(output: string, companyName: string, sender: ProposalSender, today: Date = new Date(), organizationName = ""): ParsedContent {
  let raw: unknown;
  try {
    raw = JSON.parse(output);
  } catch {
    return { ok: false, error: "The draft was not valid JSON" };
  }
  if (!raw || typeof raw !== "object") return { ok: false, error: "The draft was empty" };
  const input = raw as Record<string, unknown>;
  const base = defaultProposalContent(companyName, sender, today, organizationName);
  const sections = Array.isArray(input.sections)
    ? input.sections.map((section) => ({ ...((section ?? {}) as Record<string, unknown>), id: newSectionId() }))
    : input.sections;
  return parseProposalContent({
    kicker: base.kicker,
    headline: input.headline,
    intro: input.intro,
    stats: input.stats,
    sections,
    ctaTitle: input.ctaTitle,
    ctaBody: input.ctaBody,
    ctaLabel: base.ctaLabel,
    footer: base.footer,
  });
}
