import "server-only";
import { assertPublicUrl } from "@/lib/grid/runners/http";
import { findBrand, findPolicyLinks, findTrackers, htmlToText, metaDescription, pageTitle, productPhotos, productStats, type SearchSuggestions, type SiteFacts } from "./research";

const FETCH_TIMEOUT_MS = 10_000;
const MAX_BYTES = 1_500_000;
const MAX_HOPS = 4;
const PAGE_TEXT_CHARS = 5_000;

/**
 * GET a public page: refuses private and internal addresses at every hop of a
 * redirect (the same check the Tables HTTP column uses), bounds the time and
 * the size. Null when it cannot be read. `accept` is the content types allowed.
 */
export async function fetchPublicBytes(start: string, accept: RegExp, maxBytes = MAX_BYTES): Promise<{ url: string; body: Buffer; contentType: string } | null> {
  let url: URL;
  try {
    url = new URL(start);
  } catch {
    return null;
  }
  for (let hop = 0; hop <= MAX_HOPS; hop += 1) {
    if (!/^https?:$/.test(url.protocol)) return null;
    try {
      await assertPublicUrl(url);
      const response = await fetch(url, {
        redirect: "manual",
        signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
        headers: { "User-Agent": "Mozilla/5.0 (compatible; AgentSDR-research/1.0)", Accept: "text/html,application/json;q=0.9,*/*;q=0.5" },
      });
      if (response.status >= 300 && response.status < 400) {
        const location = response.headers.get("location");
        if (!location) return null;
        url = new URL(location, url);
        continue;
      }
      if (!response.ok || !response.body) return null;
      const contentType = response.headers.get("content-type") ?? "";
      if (!accept.test(contentType)) return null;
      const reader = response.body.getReader();
      const chunks: Uint8Array[] = [];
      let total = 0;
      while (total < maxBytes) {
        const { done, value } = await reader.read();
        if (done) break;
        chunks.push(value);
        total += value.byteLength;
      }
      await reader.cancel().catch(() => undefined);
      return { url: url.toString(), body: Buffer.concat(chunks), contentType };
    } catch {
      return null;
    }
  }
  return null;
}

export async function fetchPublicText(start: string): Promise<{ url: string; body: string; contentType: string } | null> {
  const page = await fetchPublicBytes(start, /text\/|json|xml/i);
  return page ? { url: page.url, body: new TextDecoder().decode(page.body), contentType: page.contentType } : null;
}

/**
 * What Google itself suggests when people start typing `seed`: the public
 * autocomplete, no account needed. `country` is a two-letter Google region
 * ("in") or null. Empty when it cannot be read.
 */
export async function googleSuggestions(seed: string, country: string | null): Promise<string[]> {
  try {
    const url = new URL("https://suggestqueries.google.com/complete/search");
    url.searchParams.set("client", "firefox");
    url.searchParams.set("hl", "en");
    if (country) url.searchParams.set("gl", country);
    url.searchParams.set("q", seed);
    const response = await fetch(url, { signal: AbortSignal.timeout(6_000), headers: { "User-Agent": "Mozilla/5.0 (compatible; AgentSDR-research/1.0)" } });
    if (!response.ok) return [];
    const data = (await response.json()) as unknown;
    const list = Array.isArray(data) && Array.isArray(data[1]) ? (data[1] as unknown[]) : [];
    return list.filter((entry): entry is string => typeof entry === "string").slice(0, 10);
  } catch {
    return [];
  }
}

/**
 * What a company's public site shows: the home page, up to three of its
 * policy or about pages, the tags its code carries and, on Shopify, the
 * product list. Anything unreadable is named in `unreadable` so a draft says
 * "we did not see" instead of guessing.
 */
export async function researchSite(domain: string, companyName = ""): Promise<SiteFacts> {
  return (await readSite(domain, companyName)).facts;
}

/** What `readSite` also keeps for the store check: the raw home page, the product list and each page's full text. */
export type SiteReading = { facts: SiteFacts; homeHtml: string | null; productsRaw: unknown; origin: string; policyTexts: Array<{ url: string; text: string }> };

export async function readSite(domain: string, companyName = ""): Promise<SiteReading> {
  const unreadable: string[] = [];
  const origin = `https://${domain}`;
  const home = await fetchPublicText(`${origin}/`);
  const facts: SiteFacts = { domain, readOn: new Date().toISOString().slice(0, 10), pages: [], brand: { logoUrl: null, color: null }, trackers: null, products: null, photos: [], searchSuggestions: [], unreadable };
  const reading: SiteReading = { facts, homeHtml: null, productsRaw: null, origin, policyTexts: [] };
  if (!home) {
    unreadable.push(`The home page of ${domain} could not be opened`);
    return reading;
  }
  reading.homeHtml = home.body;
  reading.origin = new URL(home.url).origin;
  reading.policyTexts.push({ url: home.url, text: htmlToText(home.body, 20_000) });
  const base = new URL(home.url);
  facts.trackers = findTrackers(home.body);
  facts.brand = findBrand(home.body, base);
  facts.pages.push({ url: home.url, title: pageTitle(home.body), description: metaDescription(home.body), text: htmlToText(home.body, PAGE_TEXT_CHARS) });

  const links = findPolicyLinks(home.body, base, 3);
  const pages = await Promise.all(links.map((link) => fetchPublicText(link)));
  pages.forEach((page, index) => {
    if (!page) unreadable.push(`${links[index]} could not be opened`);
    else {
      facts.pages.push({ url: page.url, title: pageTitle(page.body), description: metaDescription(page.body), text: htmlToText(page.body, PAGE_TEXT_CHARS) });
      reading.policyTexts.push({ url: page.url, text: htmlToText(page.body, 20_000) });
    }
  });

  if (facts.trackers.shopify) {
    const list = await fetchPublicText(`${base.origin}/products.json?limit=250`);
    if (list) {
      try {
        const parsed = JSON.parse(list.body) as unknown;
        reading.productsRaw = parsed;
        facts.products = productStats(parsed);
        facts.photos = productPhotos(parsed);
      } catch {
        unreadable.push("The product list could not be read");
      }
    } else {
      unreadable.push("The product list is not public");
    }
  }
  // Google's own suggestions for the brand and for what they sell: the words buyers type.
  const country = /₹|\.in$/i.test(`${domain} ${facts.pages[0]?.text ?? ""}`) ? "in" : null;
  const seeds = [...new Set([(companyName || domain.replace(/^www\./, "").split(".")[0]!).toLowerCase(), ...(facts.products?.topPhrases ?? [])])].slice(0, 5);
  const results = await Promise.all(seeds.map(async (seed): Promise<SearchSuggestions> => ({ seed, suggestions: await googleSuggestions(seed, country) })));
  facts.searchSuggestions = results.filter((entry) => entry.suggestions.length);
  if (!facts.searchSuggestions.length) unreadable.push("Google's search suggestions could not be read");
  unreadable.push("Ad accounts, spend, conversions and margins are not public, so none are shown");
  return reading;
}
