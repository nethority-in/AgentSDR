/**
 * Reading a company's public website for a proposal. Pure: the server half
 * (research.server.ts) fetches, this turns what came back into facts. Only what
 * is literally on the page becomes a fact, so the draft that follows has
 * something real to cite.
 */

export type Trackers = { metaPixelIds: string[]; ga4Ids: string[]; googleAdsIds: string[]; tagManagerIds: string[]; shopify: boolean };

export type ProductStats = { count: number; priceMin: number; priceMedian: number; priceMax: number; sampleTitles: string[] };

const ENTITIES: Record<string, string> = { "&amp;": "&", "&lt;": "<", "&gt;": ">", "&quot;": '"', "&#39;": "'", "&apos;": "'", "&nbsp;": " ", "&rsquo;": "'", "&lsquo;": "'", "&ndash;": "-", "&mdash;": "-", "&rupee;": "₹" };

function decode(text: string): string {
  return text
    .replace(/&#(\d+);/g, (_m, code: string) => String.fromCodePoint(Math.min(Number(code), 0x10ffff)))
    .replace(/&[a-z]+;|&#39;/gi, (entity) => ENTITIES[entity.toLowerCase()] ?? " ");
}

/** The readable text of a page: scripts, styles and markup gone, whitespace collapsed. */
export function htmlToText(html: string, maxChars = 12_000): string {
  const text = html
    .replace(/<(script|style|noscript|svg|template)[\s\S]*?<\/\1>/gi, " ")
    .replace(/<!--[\s\S]*?-->/g, " ")
    .replace(/<\/(p|div|li|h[1-6]|tr|section|article|br)\s*>|<br\s*\/?>/gi, "\n")
    .replace(/<[^>]+>/g, " ");
  return decode(text)
    .split("\n")
    .map((line) => line.replace(/\s+/g, " ").trim())
    .filter(Boolean)
    .join("\n")
    .slice(0, maxChars);
}

export function pageTitle(html: string): string | null {
  const match = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  return match ? decode(match[1]!).replace(/\s+/g, " ").trim() || null : null;
}

export function metaDescription(html: string): string | null {
  const tag = html.match(/<meta[^>]+name=["']description["'][^>]*>/i)?.[0];
  const content = tag?.match(/content=["']([^"']*)["']/i)?.[1];
  return content ? decode(content).replace(/\s+/g, " ").trim() || null : null;
}

const unique = (values: Iterable<string>) => [...new Set(values)];

/** Ad and analytics tags the page's own code carries. */
export function findTrackers(html: string): Trackers {
  return {
    metaPixelIds: unique([...html.matchAll(/fbq\(\s*['"]init['"]\s*,\s*['"](\d{8,})['"]/g)].map((m) => m[1]!)),
    ga4Ids: unique(html.match(/\bG-[A-Z0-9]{8,12}\b/g) ?? []),
    googleAdsIds: unique(html.match(/\bAW-\d{8,12}\b/g) ?? []),
    tagManagerIds: unique(html.match(/\bGTM-[A-Z0-9]{5,8}\b/g) ?? []),
    shopify: /cdn\.shopify\.com|Shopify\.theme|myshopify\.com/i.test(html),
  };
}

const POLICY_WORDS = /shipping|delivery|refund|return|exchange|about|faq|terms/i;

/** Same-site pages worth reading next (policies, about), most useful first, at most `limit`. */
export function findPolicyLinks(html: string, base: URL, limit = 4): string[] {
  const found = new Map<string, number>();
  for (const match of html.matchAll(/<a\b[^>]*\bhref=["']([^"'#]+)["'][^>]*>([\s\S]*?)<\/a>/gi)) {
    let url: URL;
    try {
      url = new URL(match[1]!, base);
    } catch {
      continue;
    }
    if (url.hostname.replace(/^www\./, "") !== base.hostname.replace(/^www\./, "")) continue;
    if (!/^https?:$/.test(url.protocol)) continue;
    const label = decode(match[2]!.replace(/<[^>]+>/g, " ")).replace(/\s+/g, " ").trim();
    if (!POLICY_WORDS.test(`${url.pathname} ${label}`)) continue;
    const key = `${url.origin}${url.pathname}`;
    const score = /refund|return|exchange/i.test(url.pathname) ? 3 : /shipping|delivery/i.test(url.pathname) ? 2 : 1;
    found.set(key, Math.max(found.get(key) ?? 0, score));
  }
  return [...found.entries()].sort((a, b) => b[1] - a[1]).slice(0, limit).map(([key]) => key);
}

/** Counts and prices from a Shopify `/products.json` answer; null when it is not one. */
export function productStats(raw: unknown): ProductStats | null {
  const products = (raw as { products?: unknown } | null)?.products;
  if (!Array.isArray(products) || !products.length) return null;
  const prices: number[] = [];
  const titles: string[] = [];
  for (const product of products) {
    const row = product as { title?: unknown; variants?: Array<{ price?: unknown }> };
    const price = Number(row.variants?.[0]?.price);
    if (Number.isFinite(price) && price > 0) prices.push(price);
    if (typeof row.title === "string" && titles.length < 8) titles.push(row.title.slice(0, 120));
  }
  if (!prices.length) return null;
  prices.sort((a, b) => a - b);
  return { count: products.length, priceMin: prices[0]!, priceMedian: prices[Math.floor(prices.length / 2)]!, priceMax: prices[prices.length - 1]!, sampleTitles: titles };
}

export type SiteFacts = {
  domain: string;
  readOn: string;
  pages: Array<{ url: string; title: string | null; description: string | null; text: string }>;
  trackers: Trackers | null;
  products: ProductStats | null;
  /** What could not be read, so the draft says "we did not see" and never guesses. */
  unreadable: string[];
};
