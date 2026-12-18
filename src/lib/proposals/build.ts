/**
 * Builds a whole proposal from the script's audit and our own settings, with
 * no AI: deterministic text from facts. What the audit and the settings do not
 * cover stays a `[[placeholder]]`, so nothing is published half-written.
 */
import { defaultProposalContent, newSectionId, type ProposalBrand, type ProposalContent, type ProposalSection, type ProposalSender, type ProposalStat } from "./contract";
import type { SiteAudit } from "./audit";
import { splitParts, type ProposalSettingsContent } from "./settings";

const money = (audit: SiteAudit, n: number) => `${audit.currency}${Math.round(n).toLocaleString("en-IN")}`;
const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** "Right: …" and "Problem: …" points, from the facts. Each says what was read. */
export function seenPoints(audit: SiteAudit): string[] {
  const out: string[] = [];
  const found = audit.tracking.filter((t) => t.found && ["meta", "ga4", "ads", "gtm"].includes(t.key));
  const missing = audit.tracking.filter((t) => !t.found && ["meta", "ga4", "ads"].includes(t.key));
  if (found.length) out.push(`Right: tags in place | ${found.map((t) => t.label).join(", ")} ${found.length === 1 ? "is" : "are"} in the page code.`);
  if (missing.length) out.push(`Problem: ${missing.map((t) => t.label).join(", ")} not seen | Not in the page code we can read, so ads and sales may not be matched up. We would confirm this with you.`);
  if (audit.catalog) {
    const c = audit.catalog;
    out.push(`Right: a real catalogue | ${plural(c.count, "product")} on the public list, from ${money(audit, c.priceMin)} to ${money(audit, c.priceMax)}, median ${money(audit, c.priceMedian)}.`);
    if (c.newIn30d > 0) out.push(`Right: fresh products | ${c.newIn30d} added in the last 30 days.`);
    if (c.soldOut >= 3) out.push(`Problem: sold-out products | ${plural(c.soldOut, "product")} show as sold out; ads sent to them waste spend.`);
    if (c.avgDiscountPct !== null && c.avgDiscountPct > 50) out.push(`Problem: deep discounts | ${c.onSale} products are marked down by ${c.avgDiscountPct}% on average.`);
    if (c.thinDescriptions >= Math.ceil(c.count * 0.2)) out.push(`Problem: thin product pages | ${c.thinDescriptions} of ${c.count} products have almost no description.`);
  }
  if (audit.policies.contradiction) out.push(`Problem: pages give different times | ${audit.policies.contradiction}. Worth checking they describe the same step.`);
  else if (audit.policies.returnPage) out.push(`Right: a returns page | ${audit.policies.returnDays.length ? `It states ${audit.policies.returnDays[0]} days.` : "There is a returns page."}`);
  if (audit.speed && audit.speed.score >= 70) out.push(`Right: a fast mobile page | Google rates it ${audit.speed.score} out of 100.`);
  if (audit.speed && audit.speed.score < 50) out.push(`Problem: slow on mobile | Google rates the mobile page ${audit.speed.score} out of 100.`);
  if (audit.seo.productSchema) out.push("Right: product data for Google | Product structured data is on the home page.");
  return out.slice(0, 10);
}

function statsFrom(audit: SiteAudit): ProposalStat[] {
  const stats: ProposalStat[] = [];
  const source = `Read on ${audit.readOn}`;
  if (audit.catalog) {
    stats.push({ value: String(audit.catalog.count), label: "products on the public list", source: `${audit.domain}/products.json, ${audit.readOn}` });
    stats.push({ value: money(audit, audit.catalog.priceMedian), label: "median product price", source: "Product list" });
    if (audit.catalog.onSale) stats.push({ value: String(audit.catalog.onSale), label: audit.catalog.avgDiscountPct !== null ? `products on sale, ${audit.catalog.avgDiscountPct}% off on average` : "products on sale", source: "Product list" });
    if (audit.catalog.soldOut) stats.push({ value: String(audit.catalog.soldOut), label: "products sold out", source: "Product list" });
  }
  if (audit.scores.overall !== null) stats.push({ value: `${audit.scores.overall}/100`, label: "store check score", source });
  const tagsFound = audit.tracking.filter((t) => ["meta", "ga4", "ads", "gtm"].includes(t.key) && t.found).length;
  stats.push({ value: `${tagsFound} of 4`, label: "ad and analytics tags found", source: `${audit.domain} page code, ${audit.readOn}` });
  return stats.slice(0, 6);
}

const entries = (lines: string[] | undefined, fallback: string[]) => (lines && lines.length ? lines : fallback);

function section(title: string, body: string, items: string[], extra: Partial<ProposalSection> = {}): ProposalSection {
  return { id: newSectionId(), title, body, items, ...extra };
}

/** The full proposal: facts from the audit, our words from the settings, a placeholder for the rest. */
export function buildFromAudit(input: {
  companyName: string;
  audit: SiteAudit;
  settings: ProposalSettingsContent;
  sender: ProposalSender;
  brand: ProposalBrand | undefined;
  photos: string[];
  pagesRead: number;
  today?: Date;
}): ProposalContent {
  const { companyName, audit, settings, sender } = input;
  const base = defaultProposalContent(companyName, sender, input.today);
  const problems = seenPoints(audit).filter((p) => p.startsWith("Problem")).length;
  const intro = [
    `We read the public side of ${audit.domain} on ${audit.readOn}: ${plural(input.pagesRead, "page")}${audit.catalog ? ` and the product list (${plural(audit.catalog.count, "product")})` : ""}, the tags in the page code and Google's search suggestions.`,
    "We have not seen your ad accounts, spend, sales or margins, so nothing here is about those.",
    settings.ourLine ?? "[[One sentence: what we do for a company like this]]",
  ].join(" ");
  const headline = problems
    ? `${companyName}: *${plural(problems, "thing")}* to fix so more ad spend turns into sales`
    : `${companyName}: a clean start, and *where to grow* from here`;

  const results = (settings.results ?? []).map((line) => {
    const [client, industry, big, what] = splitParts(line);
    return `${big || "[[result]]"} | ${client || "[[client]]"}${industry ? ` (${industry})` : ""}: ${what || "[[what happened]]"}`;
  });

  const sections: ProposalSection[] = [
    section("What we saw from *outside*", "Only what is on your public pages, with the date we read it.", seenPoints(audit), {
      layout: "arrows",
      note: `Read on ${audit.readOn}. Ad accounts, spend, conversions and margins are not public, so none are shown.`,
    }),
    section(`What we would *do*`, settings.ourLine || settings.plan?.length ? "" : `[[Our plan for ${companyName} in plain words.]]`, entries(settings.plan, ["[[First thing | what it is and why]]", "[[Second thing | what it is and why]]", "[[Third thing | what it is and why]]"]), {
      layout: "rows",
      aside: { title: "What stays with you", items: entries(settings.stays, ["[[Something that stays theirs, for example their accounts and data]]"]) },
    }),
    section("The first *30 days*, step by step", "", entries(settings.thirty, ["[[Day 0 | what is agreed]]", "[[Days 1 to 5 | what we set up]]", "[[Days 6 to 30 | what we run and how we report]]"]), { layout: "rows" }),
    section(`What we *need* from ${companyName}`, "", entries(settings.needs, ["[[Access or information we need | why]]"]), { layout: "rows" }),
    section("Results from *our own clients*", settings.resultsNote ?? (results.length ? `Real results from our own clients, each with what it was measured on. Not a forecast for ${companyName}.` : `[[Real results only, each with what it was measured on. Not a forecast for ${companyName}.]]`), results.length ? results : ["[[Result | client: what happened, and how it was measured]]"], { layout: "arrows" }),
  ];
  const faq = (settings.faq ?? []).map(splitParts).filter((parts) => parts[0] && parts[1]);
  if (faq.length) sections.push(section("*Questions* we usually get", "", faq.map(([q, a]) => `${q} | ${a}`), { layout: "arrows" }));

  return {
    ...base,
    headline,
    intro,
    stats: statsFrom(audit),
    sections,
    ctaTitle: settings.ctaTitle ?? base.ctaTitle,
    ctaBody: settings.ctaBody ?? base.ctaBody,
    ...(input.brand ? { brand: input.brand } : {}),
    ...(input.photos.length ? { photos: input.photos } : {}),
    audit,
    extras: {
      ...(settings.bookUrl ? { bookUrl: settings.bookUrl } : {}),
      ...(settings.videoUrl ? { videoUrl: settings.videoUrl } : {}),
      ...(settings.whatsapp ? { whatsapp: settings.whatsapp } : {}),
    },
  };
}
