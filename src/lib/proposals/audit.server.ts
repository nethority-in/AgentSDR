import "server-only";
import { analyseCatalog, analyseHome, analyseOffers, analysePolicies, finalizeAudit, liteProducts, type AuditProduct, type SiteAudit } from "./audit";
import { fetchPublicText, readSite } from "./research.server";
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
  });
  if (!reading.homeHtml) return { audit: empty, brand: facts.brand, photos: [], pagesRead: [], unreadable: facts.unreadable, readOk: false, facts };

  const home = analyseHome(reading.homeHtml);
  const catalog = analyseCatalog(reading.productsRaw, reading.origin);
  const defaultOrder = reading.productsRaw ? liteProducts(reading.productsRaw, reading.origin, 8) : [];
  const [speed, sitemap, best] = await Promise.all([
    getPagespeedKey().catch(() => null).then((key) => mobileSpeed(reading.origin, key)),
    fetchPublicText(`${reading.origin}/sitemap.xml`),
    home.shopify ? bestSellers(reading.origin, defaultOrder) : Promise.resolve({ list: [] as AuditProduct[], from: null }),
  ]);
  const unreadable = [...facts.unreadable];
  if (!speed) unreadable.push("Google's mobile speed test was not available (add a PageSpeed API key in Settings → Proposal content), so no speed score is shown");
  const text = reading.policyTexts.map((page) => page.text).join("\n");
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
    policies: analysePolicies(reading.policyTexts),
    seo: { ...home.seo, sitemap: sitemap ? /<urlset|<sitemapindex/i.test(sitemap.body) : null },
    speed,
    social: home.social,
    keywords: facts.searchSuggestions,
  });
  return { audit, brand: facts.brand, photos: facts.photos, pagesRead: facts.pages.map((page) => page.url), unreadable, readOk: true, facts };
}
