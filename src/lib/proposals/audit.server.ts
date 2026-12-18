import "server-only";
import { analyseCatalog, analyseHome, analyseOfferChecks, analyseOffers, analysePolicies, analyseReviews, finalizeAudit, liteProducts, parseCrux, type FieldSpeed, type AuditProduct, type SiteAudit } from "./audit";
import { fetchPublicText, readSite } from "./research.server";
import { isLightLogo } from "./logo.server";
import { getPagespeedKey } from "./settings.server";
import type { ProposalBrand } from "./contract";
import type { SiteFacts } from "./research";

export type AuditResult = { audit: SiteAudit; brand: ProposalBrand; photos: string[]; pagesRead: string[]; unreadable: string[]; readOk: boolean; facts: SiteFacts };

const PSI_TIMEOUT_MS = 45_000;

/** Google's own mobile speed test (PageSpeed Insights, public). Null when it is busy or refuses. */
async function mobileSpeed(origin: string, key: string | null): Promise<SiteAudit["speed"]> {
  try {
    const url = new URL("https://www.googleapis.com/pagespeedonline/v5/runPagespeed");
    url.searchParams.set("url", `${origin}/`);
    url.searchParams.set("strategy", "mobile");
    url.searchParams.set("category", "performance");
    if (key) url.searchParams.set("key", key);
    const response = await fetch(url, { signal: AbortSignal.timeout(PSI_TIMEOUT_MS) });
    if (!response.ok) return null;
    const data = (await response.json()) as { lighthouseResult?: { categories?: { performance?: { score?: number } }; audits?: Record<string, { displayValue?: string }> } };
    const score = data.lighthouseResult?.categories?.performance?.score;
    if (typeof score !== "number") return null;
    const audits = data.lighthouseResult?.audits ?? {};
    return {
      score: Math.round(score * 100),
      lcp: audits["largest-contentful-paint"]?.displayValue ?? null,
      cls: audits["cumulative-layout-shift"]?.displayValue ?? null,
      tbt: audits["total-blocking-time"]?.displayValue ?? null,
    };
  } catch {
    return null;
  }
}

/** Real visitors' mobile speed from the Chrome UX Report (needs the Google key; null when there is no key or no data). */
async function fieldSpeed(origin: string, key: string | null): Promise<FieldSpeed | null> {
  if (!key) return null;
  try {
    const response = await fetch(`https://chromeuxreport.googleapis.com/v1/records:queryRecord?key=${encodeURIComponent(key)}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ origin, formFactor: "PHONE" }),
      signal: AbortSignal.timeout(15_000),
    });
    return response.ok ? parseCrux((await response.json()) as unknown) : null;
  } catch {
    return null;
  }
}

async function bestSellers(origin: string, defaultOrder: AuditProduct[]): Promise<{ list: AuditProduct[]; from: "best-selling" | "newest" | null }> {
  const tries = [`${origin}/collections/all/products.json?sort_by=best-selling&limit=8`, `${origin}/collections/best-sellers/products.json?limit=8`, `${origin}/collections/bestsellers/products.json?limit=8`, `${origin}/collections/best-selling/products.json?limit=8`];
  for (const url of tries) {
    const page = await fetchPublicText(url);
    if (!page) continue;
    try {
      const list = liteProducts(JSON.parse(page.body) as unknown, origin);
      const sameAsDefault = list.length > 0 && list.every((p, at) => p.title === defaultOrder[at]?.title);
      // A sorted list that comes back in the default order proves nothing: only keep it when it differs or is a named collection.
      if (list.length && (!sameAsDefault || !url.includes("/collections/all/"))) return { list, from: "best-selling" };
    } catch {
      // try the next address
    }
  }
  return { list: defaultOrder.slice(0, 6), from: defaultOrder.length ? "newest" : null };
}

/**
 * The script that reads a company's public site and builds its store check:
 * tags, catalogue, best sellers, sold-out items, offers, policies, search
 * basics, mobile speed, social links and Google's suggestions. No AI.
 */
export async function runStoreAudit(domain: string, companyName: string): Promise<AuditResult> {
  const reading = await readSite(domain, companyName);
  const { facts } = reading;
  const empty = finalizeAudit({
    domain, readOn: facts.readOn, currency: "$", shopify: false, tracking: [], catalog: null, bestSellers: [], bestSellersFrom: null, soldOutItems: [],
    offers: { codes: [], percentOff: [], freeShippingFrom: null }, policies: { returnPage: false, returnDays: [], deliveryDays: [], contradiction: null },
    seo: { titleLength: null, descriptionLength: null, productSchema: false, ratingSchema: false, ogImage: false, sitemap: null }, speed: null, social: [], keywords: [],
    reviews: { app: null, ratingValue: null, reviewCount: null, checkedUrl: null }, offerChecks: [], field: null,
  });
  if (!reading.homeHtml) return { audit: empty, brand: facts.brand, photos: [], pagesRead: [], unreadable: facts.unreadable, readOk: false, facts };

  const home = analyseHome(reading.homeHtml);
  const catalog = analyseCatalog(reading.productsRaw, reading.origin);
  const defaultOrder = reading.productsRaw ? liteProducts(reading.productsRaw, reading.origin, 8) : [];
  const key = await getPagespeedKey().catch(() => null);
  const [speed, field, sitemap, best] = await Promise.all([
    mobileSpeed(reading.origin, key),
    fieldSpeed(reading.origin, key),
    fetchPublicText(`${reading.origin}/sitemap.xml`),
    home.shopify ? bestSellers(reading.origin, defaultOrder) : Promise.resolve({ list: [] as AuditProduct[], from: null }),
  ]);
  const unreadable = [...facts.unreadable];
  if (!speed) unreadable.push("Google's mobile speed test was not available (add a PageSpeed API key in Settings → Proposal content), so no speed score is shown");
  // One product page tells us about stars and the reviews app: the first best seller, else the home page.
  const productUrl = best.list.find((p) => p.url)?.url ?? null;
  const productPage = productUrl ? await fetchPublicText(productUrl) : null;
  const reviews = analyseReviews(productPage?.body ?? reading.homeHtml, productPage ? productUrl : null);
  if (key && !field) unreadable.push("No real-visitor speed data (Chrome UX Report) for this site, or its API is not enabled for the key");
  const text = reading.policyTexts.map((page) => page.text).join("\n");
  const policies = analysePolicies(reading.policyTexts);
  const audit = finalizeAudit({
    domain,
    readOn: facts.readOn,
    currency: home.currency,
    shopify: home.shopify,
    tracking: home.tracking,
    catalog: catalog.catalog,
    bestSellers: best.list,
    bestSellersFrom: best.from,
    soldOutItems: catalog.soldOutItems,
    offers: analyseOffers(text),
    policies,
    reviews,
    offerChecks: analyseOfferChecks(text, policies),
    field,
    seo: { ...home.seo, sitemap: sitemap ? /<urlset|<sitemapindex/i.test(sitemap.body) : null },
    speed,
    social: home.social,
    keywords: facts.searchSuggestions,
  });
  const brand: ProposalBrand = { ...facts.brand, ...((await isLightLogo(facts.brand.logoUrl)) ? { logoDark: true } : {}) };
  return { audit, brand, photos: facts.photos, pagesRead: facts.pages.map((page) => page.url), unreadable, readOk: true, facts };
}
