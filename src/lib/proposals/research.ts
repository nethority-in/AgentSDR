/**
 * Reading a company's public website for a proposal. Pure: the server half
 * (research.server.ts) fetches, this turns what came back into facts. Only what
 * is literally on the page becomes a fact, so the draft that follows has
 * something real to cite.
 */

import { normalizeHex, safeLogoUrl, safePhotoUrl, type ProposalBrand } from "./contract";

export type Trackers = { metaPixelIds: string[]; ga4Ids: string[]; googleAdsIds: string[]; tagManagerIds: string[]; shopify: boolean };

export type ProductStats = { count: number; priceMin: number; priceMedian: number; priceMax: number; sampleTitles: string[]; topPhrases: string[] };

export type SearchSuggestions = { seed: string; suggestions: string[] };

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

const PHRASE_STOP = new Set(["for", "and", "with", "the", "women", "womens", "men", "mens", "of", "in", "a", "to", "online", "new", "set", "pack", "combo", "by", "on", "buy"]);

/** The two-word phrases most product titles share ("sequin saree"), most common first: what to ask Google about. */
export function topPhrases(titles: string[], limit = 4): string[] {
  const counts = new Map<string, number>();
  for (const title of titles) {
    const words = title.toLowerCase().replace(/[^a-z\s]/g, " ").split(/\s+/).filter((word) => word.length > 2);
    const seen = new Set<string>();
    for (let at = 0; at < words.length - 1; at += 1) {
      const [a, b] = [words[at]!, words[at + 1]!];
      if (PHRASE_STOP.has(a) || PHRASE_STOP.has(b)) continue;
      seen.add(`${a} ${b}`);
    }
    for (const phrase of seen) counts.set(phrase, (counts.get(phrase) ?? 0) + 1);
  }
  return [...counts.entries()].filter(([, n]) => n >= 2).sort((a, b) => b[1] - a[1]).slice(0, limit).map(([phrase]) => phrase);
}

/** Up to `limit` product photos (https), one per product, from a Shopify `/products.json` answer. */
export function productPhotos(raw: unknown, limit = 4): string[] {
  const products = (raw as { products?: unknown } | null)?.products;
  if (!Array.isArray(products)) return [];
  const photos: string[] = [];
  for (const product of products) {
    const src = (product as { images?: Array<{ src?: unknown }> }).images?.[0]?.src;
    const url = safePhotoUrl(src);
    if (url && !photos.includes(url)) photos.push(url);
    if (photos.length >= limit) break;
  }
  return photos;
}

/** Counts and prices from a Shopify `/products.json` answer; null when it is not one. */
export function productStats(raw: unknown): ProductStats | null {
  const products = (raw as { products?: unknown } | null)?.products;
  if (!Array.isArray(products) || !products.length) return null;
  const prices: number[] = [];
  const titles: string[] = [];
  const allTitles: string[] = [];
  for (const product of products) {
    const row = product as { title?: unknown; variants?: Array<{ price?: unknown }> };
    const price = Number(row.variants?.[0]?.price);
    if (Number.isFinite(price) && price > 0) prices.push(price);
    if (typeof row.title === "string") {
      allTitles.push(row.title);
      if (titles.length < 8) titles.push(row.title.slice(0, 120));
    }
  }
  if (!prices.length) return null;
  prices.sort((a, b) => a - b);
  return { count: products.length, priceMin: prices[0]!, priceMedian: prices[Math.floor(prices.length / 2)]!, priceMax: prices[prices.length - 1]!, sampleTitles: titles, topPhrases: topPhrases(allTitles) };
}

const attr = (tag: string, name: string) => tag.match(new RegExp(`${name}=["']([^"']*)["']`, "i"))?.[1] ?? null;

/**
 * The company's logo and main colour as its own page declares them: the
 * logo from its structured data, then a header image called a logo, then the
 * touch icon; the colour from `theme-color`. Anything else is not guessed.
 */
export function findBrand(html: string, base: URL): ProposalBrand {
  const resolve = (value: string | null) => {
    if (!value) return null;
    try {
      return safeLogoUrl(new URL(decode(value), base).toString());
    } catch {
      return null;
    }
  };
  const candidates: Array<string | null> = [];
  for (const block of html.matchAll(/<script[^>]+application\/ld\+json[^>]*>([\s\S]*?)<\/script>/gi)) {
    const logo = block[1]!.match(/"logo"\s*:\s*(?:"([^"]+)"|\{[^}]*?"url"\s*:\s*"([^"]+)")/);
    if (logo) candidates.push((logo[1] ?? logo[2] ?? "").replace(/\\\//g, "/").replace(/\\u([0-9a-f]{4})/gi, (_m, hex: string) => String.fromCharCode(parseInt(hex, 16))));
  }
  for (const tag of html.match(/<img\b[^>]*>/gi) ?? []) {
    if (/logo/i.test(`${attr(tag, "class") ?? ""} ${attr(tag, "alt") ?? ""} ${attr(tag, "src") ?? ""}`)) {
      candidates.push(attr(tag, "src") ?? attr(tag, "data-src"));
      break;
    }
  }
  for (const tag of html.match(/<link\b[^>]*>/gi) ?? []) {
    if (/apple-touch-icon/i.test(attr(tag, "rel") ?? "")) candidates.push(attr(tag, "href"));
  }
  const logoUrl = candidates.map(resolve).find(Boolean) ?? null;
  const themeTag = (html.match(/<meta\b[^>]*>/gi) ?? []).find((tag) => /^(theme-color|msapplication-tilecolor)$/i.test(attr(tag, "name") ?? ""));
  return { logoUrl, color: themeTag ? normalizeHex(attr(themeTag, "content")) : null };
}

export type SiteFacts = {
  domain: string;
  readOn: string;
  pages: Array<{ url: string; title: string | null; description: string | null; text: string }>;
  brand: ProposalBrand;
  trackers: Trackers | null;
  products: ProductStats | null;
  /** Their own product photos (kept out of what the AI is sent). */
  photos: string[];
  /** What Google suggests when people start typing their products and name, read on the day. */
  searchSuggestions: SearchSuggestions[];
  /** What could not be read, so the draft says "we did not see" and never guesses. */
  unreadable: string[];
};
