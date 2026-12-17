import "server-only";
import { assertPublicUrl } from "@/lib/grid/runners/http";
import { findBrand, findPolicyLinks, findTrackers, htmlToText, metaDescription, pageTitle, productStats, type SiteFacts } from "./research";

const FETCH_TIMEOUT_MS = 10_000;
const MAX_BYTES = 1_500_000;
const MAX_HOPS = 4;
const PAGE_TEXT_CHARS = 9_000;

/**
 * GET a public page: refuses private and internal addresses at every hop of a
 * redirect (the same check the Tables HTTP column uses), bounds the time and
 * the size, and only reads text. Null when it cannot be read.
 */
export async function fetchPublicText(start: string): Promise<{ url: string; body: string; contentType: string } | null> {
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
      if (!/text\/|json|xml/i.test(contentType)) return null;
      const reader = response.body.getReader();
      const chunks: Uint8Array[] = [];
      let total = 0;
      while (total < MAX_BYTES) {
        const { done, value } = await reader.read();
        if (done) break;
        chunks.push(value);
        total += value.byteLength;
      }
      await reader.cancel().catch(() => undefined);
      return { url: url.toString(), body: new TextDecoder().decode(Buffer.concat(chunks)), contentType };
    } catch {
      return null;
    }
  }
  return null;
}

/**
 * What a company's public site shows: the home page, up to three of its
 * policy or about pages, the tags its code carries and, on Shopify, the
 * product list. Anything unreadable is named in `unreadable` so a draft says
 * "we did not see" instead of guessing.
 */
export async function researchSite(domain: string): Promise<SiteFacts> {
  const unreadable: string[] = [];
  const origin = `https://${domain}`;
  const home = await fetchPublicText(`${origin}/`);
  const facts: SiteFacts = { domain, readOn: new Date().toISOString().slice(0, 10), pages: [], brand: { logoUrl: null, color: null }, trackers: null, products: null, unreadable };
  if (!home) {
    unreadable.push(`The home page of ${domain} could not be opened`);
    return facts;
  }
  const base = new URL(home.url);
  facts.trackers = findTrackers(home.body);
  facts.brand = findBrand(home.body, base);
  facts.pages.push({ url: home.url, title: pageTitle(home.body), description: metaDescription(home.body), text: htmlToText(home.body, PAGE_TEXT_CHARS) });

  const links = findPolicyLinks(home.body, base, 3);
  const pages = await Promise.all(links.map((link) => fetchPublicText(link)));
  pages.forEach((page, index) => {
    if (!page) unreadable.push(`${links[index]} could not be opened`);
    else facts.pages.push({ url: page.url, title: pageTitle(page.body), description: metaDescription(page.body), text: htmlToText(page.body, PAGE_TEXT_CHARS) });
  });

  if (facts.trackers.shopify) {
    const list = await fetchPublicText(`${base.origin}/products.json?limit=250`);
    if (list) {
      try {
        facts.products = productStats(JSON.parse(list.body));
      } catch {
        unreadable.push("The product list could not be read");
      }
    } else {
      unreadable.push("The product list is not public");
    }
  }
  unreadable.push("Ad accounts, spend, conversions and margins are not public, so none are shown");
  return facts;
}
