import { describe, expect, it } from "bun:test";
import { defaultProposalContent, findPlaceholders, isProposalSlug, parseProposalContent, publishBlocker, type ProposalContent } from "./contract";

const sender = { name: "Asha", email: "asha@example.com", role: "Founder" };

describe("proposal contract", () => {
  it("starts as a template that cannot be published", () => {
    const content = defaultProposalContent("Acme", sender, new Date("2026-12-16T10:00:00Z"));
    expect(content.kicker).toContain("Acme");
    expect(findPlaceholders(content).length).toBeGreaterThan(5);
    expect(publishBlocker(content)).toContain("placeholder");
  });

  it("can be published once every placeholder is replaced", () => {
    const content: ProposalContent = {
      ...defaultProposalContent("Acme", sender),
      headline: "Your store on Meta, held to one target",
      intro: "Read from public sources on 16 Dec.",
      stats: [{ value: "95", label: "products", source: "product feed" }],
      sections: [{ id: "a1", title: "What we saw", body: "Reviews are strong.", items: ["5.0 stars"] }],
      ctaTitle: "Reply with your budget",
      ctaBody: "We send the target in writing.",
    };
    expect(publishBlocker(content)).toBeNull();
  });

  it("refuses a blank headline", () => {
    const content = { ...defaultProposalContent("Acme", sender), headline: "  " };
    expect(publishBlocker(content)).toBe("Write a headline first");
  });

  it("parses what the editor sends and keeps ids unique", () => {
    const base = defaultProposalContent("Acme", sender);
    const parsed = parseProposalContent({ ...base, sections: [{ id: "x", title: "A", body: "", items: [] }, { id: "x", title: "B", body: "", items: ["one"] }] });
    expect(parsed.ok).toBe(true);
    if (parsed.ok) expect(new Set(parsed.content.sections.map((section) => section.id)).size).toBe(2);
  });

  it("rejects oversized or malformed content", () => {
    const base = defaultProposalContent("Acme", sender);
    expect(parseProposalContent(null).ok).toBe(false);
    expect(parseProposalContent({ ...base, headline: "x".repeat(300) }).ok).toBe(false);
    expect(parseProposalContent({ ...base, stats: Array.from({ length: 7 }, () => ({ value: "1", label: "a", source: "b" })) }).ok).toBe(false);
    expect(parseProposalContent({ ...base, sections: "nope" }).ok).toBe(false);
  });

  it("recognises a proposal slug", () => {
    expect(isProposalSlug("A".repeat(24))).toBe(true);
    expect(isProposalSlug("short")).toBe(false);
    expect(isProposalSlug("../etc/passwd/................")).toBe(false);
  });
});
