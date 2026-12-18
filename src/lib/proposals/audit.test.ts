import { describe, expect, test } from "bun:test";
import { analyseCatalog, analyseHome, analyseOfferChecks, analyseOffers, analysePolicies, analyseReviews, cleanAudit, finalizeAudit, findMarketplaces, fieldRating, parseCrux, type SiteAudit } from "./audit";
import { buildFromAudit } from "./build";
import { upcomingOccasions } from "./calendar";
import { defaultProposalContent, findPlaceholders, parseProposalContent } from "./contract";
import { parseProposalSettings } from "./settings";

const HOME = `<html><head><title>Celebrity Drapes | Sarees</title><meta name="description" content="Short."><meta property="og:image" content="x">
<script>fbq('init','1234567890123'); gtag('config','G-ABCDE12345');</script>
<script type="application/ld+json">{"@type":"Product","aggregateRating":{}}</script></head>
<body><a href="https://instagram.com/celebdrapes">ig</a><script src="https://cdn.shopify.com/x.js"></script>Rs. 1,299 · Use code WELCOME10 · 10% off</body></html>`;

const PRODUCTS = {
  products: [
    { title: "Sequin Saree Red", handle: "sequin-red", product_type: "Saree", created_at: new Date().toISOString(), body_html: "<p>" + "x".repeat(120) + "</p>", images: [{ src: "https://cdn.x.com/a.jpg", alt: "a" }], variants: [{ price: "1000.00", compare_at_price: "2000.00", available: true }] },
    { title: "Sequin Saree Blue", handle: "sequin-blue", product_type: "", created_at: "2020-01-01T00:00:00Z", body_html: "", images: [{ src: "https://cdn.x.com/b.jpg" }], variants: [{ price: "1500", compare_at_price: null, available: false }] },
  ],
};

describe("audit", () => {
  test("reads tags, search basics and social links from the home page", () => {
    const home = analyseHome(HOME);
    expect(home.tracking.find((t) => t.key === "meta")?.found).toBe(true);
    expect(home.tracking.find((t) => t.key === "ga4")?.found).toBe(true);
    expect(home.tracking.find((t) => t.key === "ads")?.found).toBe(false);
    expect(home.seo.descriptionLength).toBe(6);
    expect(home.seo.productSchema).toBe(true);
    expect(home.social).toEqual(["Instagram"]);
    expect(home.currency).toBe("₹");
    expect(home.shopify).toBe(true);
  });

  test("a Shopify sales-channel pixel is found in the page's web pixel settings", () => {
    const html = '{"configuration":"{\\"pixel_id\\":\\"2114007335677399\\",\\"pixel_type\\":\\"facebook_pixel\\"}"} cdn.shopify.com';
    const meta = analyseHome(html).tracking.find((t) => t.key === "meta");
    expect(meta?.found).toBe(true);
    expect(meta?.detail).toContain("2114007335677399");
    expect(meta?.detail).toContain("Shopify");
  });

  test("reviews, offer check and real visitor speed", () => {
    const page = '<script type="application/ld+json">{"@type":"Product","aggregateRating":{"ratingValue":"4.6","reviewCount":"212"}}</script><div class="jdgm-widget"></div>';
    expect(analyseReviews(page, "https://x.com/p")).toEqual({ app: "Judge.me", ratingValue: 4.6, reviewCount: 212, checkedUrl: "https://x.com/p" });
    const checks = analyseOfferChecks("Free shipping above Rs. 999. Cash on Delivery available. Extra 10% off on prepaid orders. Pay by UPI.", { returnPage: true, returnDays: [7], deliveryDays: [], contradiction: null });
    expect(Object.fromEntries(checks.map((c) => [c.key, c.found]))).toEqual({ free: true, cod: true, returns: true, prepaid: true, upi: true, emi: false, first: false });
    expect(parseCrux({ record: { metrics: { largest_contentful_paint: { percentiles: { p75: 3100 } }, cumulative_layout_shift: { percentiles: { p75: "0.05" } } } } })).toEqual({ lcpMs: 3100, cls: 0.05, inpMs: null });
    expect(parseCrux({ error: {} })).toBeNull();
    expect(fieldRating("lcp", 3100)).toBe("mid");
  });

  test("catalogue numbers: sale, sold out, gaps", () => {
    const { catalog, soldOutItems } = analyseCatalog(PRODUCTS, "https://shop.example");
    expect(catalog).toMatchObject({ count: 2, onSale: 1, avgDiscountPct: 50, soldOut: 1, thinDescriptions: 1, missingAlt: 1, newIn30d: 1, untyped: 1 });
    expect(soldOutItems[0]?.title).toBe("Sequin Saree Blue");
    expect(analyseCatalog({}, "https://x").catalog).toBeNull();
  });

  test("offers and policy contradictions", () => {
    expect(analyseOffers("Use code WELCOME10 now. 10% off. Free shipping above ₹999")).toEqual({ codes: ["WELCOME10"], percentOff: [10], freeShippingFrom: 999 });
    const policies = analysePolicies([
      { url: "https://x.com/policies/refund", text: "Returns accepted within 7 days of delivery." },
      { url: "https://x.com/pages/faq", text: "Returns are accepted within 14 days." },
    ]);
    expect(policies.returnPage).toBe(true);
    expect(policies.contradiction).toContain("Return windows differ");
  });

  test("scores, fixes and marketplaces", () => {
    const home = analyseHome(HOME);
    const audit = finalizeAudit({
      domain: "shop.example", readOn: "2026-12-18", currency: "₹", shopify: true, tracking: home.tracking, catalog: analyseCatalog(PRODUCTS, "https://shop.example").catalog,
      bestSellers: [], bestSellersFrom: null, soldOutItems: [], offers: analyseOffers(""), policies: { returnPage: false, returnDays: [], deliveryDays: [], contradiction: null },
      seo: { ...home.seo, sitemap: null }, speed: null, social: [], keywords: [{ seed: "saree", suggestions: ["saree myntra", "saree online"] }], reviews: { app: null, ratingValue: null, reviewCount: null, checkedUrl: "https://shop.example/products/a" }, offerChecks: analyseOfferChecks("", { returnPage: false, returnDays: [], deliveryDays: [], contradiction: null }), field: { lcpMs: 5200, cls: 0.02, inpMs: 150 },
    });
    expect(audit.scores.speed).toBeNull();
    expect(audit.scores.overall).toBeGreaterThan(0);
    expect(audit.marketplaces).toEqual(["Myntra"]);
    expect(audit.fixes.some((fix) => fix.title.includes("Google Ads"))).toBe(true);
    expect(audit.fixes[0]?.effort).toBe("Easy");
    expect(findMarketplaces([])).toEqual([]);
    expect(audit.fixes.some((fix) => fix.title.includes("star ratings"))).toBe(true);
    expect(audit.fixes.some((fix) => fix.title.includes("main image"))).toBe(true);
    expect(audit.fixes.some((fix) => fix.title.startsWith("Show free shipping"))).toBe(true);
  });

  test("a stored snapshot is made safe", () => {
    const audit = cleanAudit({ domain: "x.com", tracking: [{ key: "meta", label: "Meta", found: true, detail: "1" }], bestSellers: [{ title: "A", price: 5, image: "http://insecure/x.jpg", url: "https://x.com/p" }], speed: { score: 400 } });
    expect(audit?.bestSellers[0]?.image).toBeNull();
    expect(audit?.speed?.score).toBe(100);
    expect(cleanAudit({ nope: 1 })).toBeUndefined();
  });

  test("build: facts from the audit, our words from settings, placeholders for the rest", () => {
    const home = analyseHome(HOME);
    const audit = finalizeAudit({
      domain: "shop.example", readOn: "2026-12-18", currency: "₹", shopify: true, tracking: home.tracking, catalog: analyseCatalog(PRODUCTS, "https://shop.example").catalog,
      bestSellers: [], bestSellersFrom: null, soldOutItems: [], offers: analyseOffers(""), policies: { returnPage: false, returnDays: [], deliveryDays: [], contradiction: null },
      seo: { ...home.seo, sitemap: null }, speed: null, social: [], keywords: [], reviews: { app: null, ratingValue: null, reviewCount: null, checkedUrl: null }, offerChecks: [], field: null,
    });
    const sender = { name: "Kuldeep", email: "k@example.com", role: "" };
    const bare = buildFromAudit({ companyName: "Shop", audit, settings: {}, sender, brand: undefined, photos: [], pagesRead: 2 });
    expect(bare.sections[0]!.items.some((item) => item.startsWith("Problem:"))).toBe(true);
    expect(findPlaceholders(bare).length).toBeGreaterThan(0);
    const full = buildFromAudit({
      companyName: "Shop", audit, sender, brand: undefined, photos: [], pagesRead: 2,
      settings: parseProposalSettings({ ourLine: "We run ads.", plan: ["Set up | tracking"], stays: ["Accounts"], thirty: ["Day 0 | agree"], needs: ["Access | to work"], results: ["Acme | Retail | 3x | ROAS up"], faq: ["Cost? | Fixed."], ctaTitle: "Reply", ctaBody: "We start.", bookUrl: "https://cal.example/x" }),
    });
    expect(findPlaceholders(full)).toEqual([]);
    expect(full.extras?.bookUrl).toBe("https://cal.example/x");
    expect(parseProposalContent(JSON.parse(JSON.stringify(full))).ok).toBe(true);
  });

  test("calendar lists dated occasions with a start-ads date", () => {
    const list = upcomingOccasions(new Date("2026-12-18T00:00:00Z"), "in");
    expect(list.map((o) => o.name)).toEqual(["Christmas", "New Year's Eve", "Republic Day", "Valentine's Day", "Women's Day"]);
    expect(list[0]!.startAds).toBe("now");
    expect(upcomingOccasions(new Date("2026-12-18T00:00:00Z"), null).some((o) => o.name === "Republic Day")).toBe(false);
  });

  test("settings keep only what is valid", () => {
    expect(parseProposalSettings({ bookUrl: "http://no", whatsapp: "+91 98765 43210", plan: ["a", "", 3] })).toEqual({ plan: ["a"], whatsapp: "919876543210" });
  });
});

void (defaultProposalContent as unknown);
void ({} as SiteAudit);
