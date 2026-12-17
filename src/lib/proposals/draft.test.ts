import { describe, expect, it } from "bun:test";
import { proposalDraftJsonSchema, proposalFromDraftOutput } from "./draft";

const sender = { name: "Asha", email: "asha@example.com", role: "" };
const answer = {
  headline: "Your sarees on Meta and Google, held to one target",
  intro: "We read acme.com on 16 December.",
  stats: [{ value: "95", label: "sarees", source: "product list" }],
  sections: [{ title: "What we saw from outside", body: "Reviews are strong.", items: ["5.0 stars on the home page"] }],
  ctaTitle: "Reply with your budget",
  ctaBody: "[[What happens after they reply]]",
};

describe("proposal draft", () => {
  it("turns the writer's answer into a page with our own button and footer", () => {
    const result = proposalFromDraftOutput(JSON.stringify(answer), "Acme", sender, new Date("2026-12-16T10:00:00Z"));
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.content.ctaLabel).toBe("Reply to Asha");
    expect(result.content.kicker).toContain("Acme");
    expect(result.content.sections[0]!.id).toMatch(/^s[a-z0-9]+$/);
    expect(result.content.footer).toContain("Private");
  });

  it("rejects an answer that is not JSON or is too long", () => {
    expect(proposalFromDraftOutput("not json", "Acme", sender).ok).toBe(false);
    expect(proposalFromDraftOutput(JSON.stringify({ ...answer, headline: "x".repeat(300) }), "Acme", sender).ok).toBe(false);
    expect(proposalFromDraftOutput("null", "Acme", sender).ok).toBe(false);
  });

  it("keeps the schema strict about what it asks for", () => {
    const schema = proposalDraftJsonSchema() as { required: string[]; additionalProperties: boolean };
    expect(schema.additionalProperties).toBe(false);
    expect(schema.required).toContain("sections");
  });
});
