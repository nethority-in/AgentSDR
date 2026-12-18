/**
 * The store check: facts about a company's public site, read by a script (no
 * AI), scored, and turned into a fix list. Pure: audit.server.ts fetches, this
 * reads what came back. Only what is literally on the pages becomes a fact; a
 * thing that could not be read is `null`, never a guess.
 */
import { safePhotoUrl } from "./contract";
import { findTrackers, htmlToText, metaDescription, pageTitle, topPhrases, type SearchSuggestions } from "./research";

export type AuditProduct = { title: string; price: number; compareAt: number | null; image: string | null; url: string | null; available: boolean };
export type TrackingItem = { key: string; label: string; found: boolean; detail: string };
export type Effort = "Easy" | "Medium" | "Big";
export type AuditFix = { title: string; why: string; effort: Effort };
export type AuditScores = { tracking: number | null; speed: number | null; seo: number | null; offers: number | null; trust: number | null; overall: number | null };

export type ReviewsInfo = { app: string | null; ratingValue: number | null; reviewCount: number | null; checkedUrl: string | null };
/** Real visitors' mobile speed (Chrome UX Report, 75th percentile). */
export type FieldSpeed = { lcpMs: number | null; cls: number | null; inpMs: number | null };

export type SiteAudit = {
  domain: string;
  readOn: string;
  currency: string;
  shopify: boolean;
  tracking: TrackingItem[];
  catalog: null | {
    count: number;
    priceMin: number;
    priceMedian: number;
    priceMax: number;
    onSale: number;
    avgDiscountPct: number | null;
    soldOut: number;
    thinDescriptions: number;
    missingAlt: number;
    newIn30d: number;
    untyped: number;
    types: Array<{ name: string; count: number }>;
  };
  bestSellers: AuditProduct[];
  /** How the best sellers were found: the shop's own best-selling order, or just its newest products. */
  bestSellersFrom: "best-selling" | "newest" | null;
  soldOutItems: AuditProduct[];
  offers: { codes: string[]; percentOff: number[]; freeShippingFrom: number | null };
  policies: { returnPage: boolean; returnDays: number[]; deliveryDays: number[]; contradiction: string | null };
  seo: { titleLength: number | null; descriptionLength: number | null; productSchema: boolean; ratingSchema: boolean; ogImage: boolean; sitemap: boolean | null };
  speed: null | { score: number; lcp: string | null; cls: string | null; tbt: string | null };
  social: string[];
  reviews: ReviewsInfo;
  offerChecks: TrackingItem[];
  field: FieldSpeed | null;
  marketplaces: string[];
  keywords: SearchSuggestions[];
  scores: AuditScores;
  fixes: AuditFix[];
};

const clamp = (n: number, lo = 0, hi = 100) => Math.max(lo, Math.min(hi, Math.round(n)));
const unique = <T,>(values: T[]) => [...new Set(values)];

/* ------------------------------------------------------------------ home page */

export function detectCurrency(text: string): string {
  if (/₹|\bINR\b|\bRs\.?\s?\d/i.test(text)) return "₹";
  if (/£/.test(text)) return "£";
  if (/€/.test(text)) return "€";
  if (/\bAED\b/.test(text)) return "AED ";
  return "$";
}

const REVIEW_APPS: Array<[RegExp, string]> = [
  [/judge\.me|judgeme|jdgm/i, "Judge.me"],
  [/yotpo/i, "Yotpo"],
  [/stamped\.io/i, "Stamped"],
  [/loox\.io/i, "Loox"],
  [/okendo/i, "Okendo"],
  [/trustpilot/i, "Trustpilot"],
  [/reviews\.io|ryviu|fera\.ai/i, "a reviews app"],
];

export const reviewApp = (html: string): string | null => REVIEW_APPS.find(([re]) => re.test(html))?.[1] ?? null;

/** Ad, analytics and trust tags in the page's own code, as a found / not-found list. */
export function trackingMap(html: string): TrackingItem[] {
  const t = findTrackers(html);
  // Shopify's own sales-channel pixels are not in a script tag: the page carries them as web pixel settings
  // ("pixel_id":"123","pixel_type":"facebook_pixel"), in either order.
  const shopifyPixel = (type: string) =>
    [...html.matchAll(/pixel_id\\?":\\?"([\w-]{6,})\\?",\\?"pixel_type\\?":\\?"([a-z_]+)\\?"|pixel_type\\?":\\?"([a-z_]+)\\?",\\?"pixel_id\\?":\\?"([\w-]{6,})/g)]
      .filter((m) => (m[2] ?? m[3]) === type)
      .map((m) => m[1] ?? m[4]!);
  const metaIds = unique([...t.metaPixelIds, ...shopifyPixel("facebook_pixel")]);
  const tiktok = unique([...[...html.matchAll(/ttq\.load\(\s*['"]([A-Z0-9]{8,})['"]/g)].map((m) => m[1]!), ...shopifyPixel("tiktok_pixel")]);
  const merchant = /google-site-verification|merchant-center|gtag\(\s*['"]config['"]\s*,\s*['"]AW-\d+\/|gmc/i.test(html);
  const reviews = reviewApp(html);
  const tools = unique(
    [
      /clarity\.ms/i.test(html) ? "Microsoft Clarity" : "",
      /hotjar/i.test(html) ? "Hotjar" : "",
      /klaviyo/i.test(html) ? "Klaviyo" : "",
      /cdn\.webengage|webengage/i.test(html) ? "WebEngage" : "",
    ].filter(Boolean),
  );
  const item = (key: string, label: string, ids: string[], extra = ""): TrackingItem => ({ key, label, found: ids.length > 0, detail: ids.length ? `${ids.slice(0, 2).join(", ")}${extra}` : "Not found in the page code" });
  return [
    item("meta", "Meta Pixel", metaIds, t.metaPixelIds.length ? "" : " (via Shopify)"),
    item("ga4", "Google Analytics 4", t.ga4Ids),
    item("ads", "Google Ads tag", t.googleAdsIds),
    item("gtm", "Google Tag Manager", t.tagManagerIds),
    item("tiktok", "TikTok Pixel", tiktok),
    { key: "merchant", label: "Google Merchant link", found: merchant, detail: merchant ? "A Google verification or Merchant tag is present" : "No Merchant Center tag or verification in the page" },
    { key: "reviews", label: "Reviews on the page", found: !!reviews, detail: reviews ?? "No reviews app found in the page code" },
    { key: "tools", label: "Behaviour or email tools", found: tools.length > 0, detail: tools.length ? tools.join(", ") : "None found" },
  ];
}

export type HomeReading = { tracking: TrackingItem[]; seo: Omit<SiteAudit["seo"], "sitemap">; social: string[]; currency: string; shopify: boolean };

/** Tags, search basics and social links from the home page. */
export function analyseHome(html: string): HomeReading {
  const title = pageTitle(html);
  const description = metaDescription(html);
  const ld = [...html.matchAll(/<script[^>]+application\/ld\+json[^>]*>([\s\S]*?)<\/script>/gi)].map((m) => m[1]!).join(" ");
  const socialHosts: Array<[RegExp, string]> = [
    [/instagram\.com\/[\w.]+/i, "Instagram"],
    [/facebook\.com\/[\w.]+/i, "Facebook"],
    [/youtube\.com\/(?:@|c\/|channel\/|user\/)[\w.-]+/i, "YouTube"],
    [/(?:twitter|x)\.com\/\w+/i, "X"],
    [/linkedin\.com\/(?:company|in)\/[\w.-]+/i, "LinkedIn"],
    [/pinterest\.[a-z.]+\/[\w.]+/i, "Pinterest"],
  ];
  return {
    tracking: trackingMap(html),
    seo: {
      titleLength: title ? title.length : null,
      descriptionLength: description ? description.length : null,
      productSchema: /"@type"\s*:\s*"(?:Product|ProductGroup|Store|OnlineStore|Organization)"/i.test(ld) && /"@type"\s*:\s*"Product/i.test(ld),
      ratingSchema: /aggregateRating/i.test(ld),
      ogImage: /<meta[^>]+property=["']og:image["']/i.test(html),
    },
    social: socialHosts.filter(([re]) => re.test(html)).map(([, name]) => name),
    currency: detectCurrency(htmlToText(html, 4000)),
    shopify: findTrackers(html).shopify,
  };
}

/* -------------------------------------------------------------------- catalog */

type RawProduct = {
  title?: unknown;
  handle?: unknown;
  product_type?: unknown;
  created_at?: unknown;
  body_html?: unknown;
  images?: Array<{ src?: unknown; alt?: unknown }>;
  variants?: Array<{ price?: unknown; compare_at_price?: unknown; available?: unknown }>;
};

type Parsed = { lite: AuditProduct; type: string; bodyLength: number; images: number; noAlt: number; createdAt: number | null };

function parseOne(row: RawProduct, origin: string): Parsed | null {
  const variants = Array.isArray(row.variants) ? row.variants : [];
  const prices = variants.map((v) => Number(v.price)).filter((n) => Number.isFinite(n) && n > 0);
  if (!prices.length || typeof row.title !== "string") return null;
  const price = Math.min(...prices);
  const compare = variants.map((v) => Number(v.compare_at_price)).filter((n) => Number.isFinite(n) && n > price);
  const images = Array.isArray(row.images) ? row.images : [];
  const created = typeof row.created_at === "string" ? Date.parse(row.created_at) : NaN;
  return {
    lite: {
      title: row.title.slice(0, 120),
      price,
      compareAt: compare.length ? Math.max(...compare) : null,
      image: safePhotoUrl(images[0]?.src),
      url: typeof row.handle === "string" && /^[\w-]+$/.test(row.handle) ? `${origin}/products/${row.handle}` : null,
      available: variants.some((v) => v.available !== false),
    },
    type: typeof row.product_type === "string" ? row.product_type.trim() : "",
    bodyLength: typeof row.body_html === "string" ? htmlToText(row.body_html, 2000).length : 0,
    images: images.length,
    noAlt: images.filter((image) => !(typeof image.alt === "string" && image.alt.trim())).length,
    createdAt: Number.isFinite(created) ? created : null,
  };
}

export function parseProducts(raw: unknown, origin: string): Parsed[] {
  const list = (raw as { products?: unknown } | null)?.products;
  if (!Array.isArray(list)) return [];
  return list.map((row) => parseOne(row as RawProduct, origin)).filter((row): row is Parsed => !!row);
}

/** Counts, prices, discounts, gaps and sold-out items from a Shopify product list. */
export function analyseCatalog(raw: unknown, origin: string, now: Date = new Date()): { catalog: SiteAudit["catalog"]; soldOutItems: AuditProduct[]; phrases: string[] } {
  const products = parseProducts(raw, origin);
  if (!products.length) return { catalog: null, soldOutItems: [], phrases: [] };
  const prices = products.map((p) => p.lite.price).sort((a, b) => a - b);
  const discounted = products.filter((p) => p.lite.compareAt);
  const discounts = discounted.map((p) => 1 - p.lite.price / p.lite.compareAt!);
  const typeCounts = new Map<string, number>();
  for (const p of products) if (p.type) typeCounts.set(p.type, (typeCounts.get(p.type) ?? 0) + 1);
  const month = now.getTime() - 30 * 86_400_000;
  return {
    catalog: {
      count: products.length,
      priceMin: prices[0]!,
      priceMedian: prices[Math.floor(prices.length / 2)]!,
      priceMax: prices[prices.length - 1]!,
      onSale: discounted.length,
      avgDiscountPct: discounts.length ? Math.round((discounts.reduce((a, b) => a + b, 0) / discounts.length) * 100) : null,
      soldOut: products.filter((p) => !p.lite.available).length,
      thinDescriptions: products.filter((p) => p.bodyLength < 80).length,
      missingAlt: products.reduce((sum, p) => sum + p.noAlt, 0),
      newIn30d: products.filter((p) => p.createdAt !== null && p.createdAt >= month).length,
      untyped: products.filter((p) => !p.type).length,
      types: [...typeCounts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 5).map(([name, count]) => ({ name, count })),
    },
    soldOutItems: products.filter((p) => !p.lite.available).slice(0, 6).map((p) => p.lite),
    phrases: topPhrases(products.map((p) => p.lite.title)),
  };
}

/** The first products of a Shopify answer, for the best-seller list. */
export function liteProducts(raw: unknown, origin: string, limit = 6): AuditProduct[] {
  return parseProducts(raw, origin).slice(0, limit).map((p) => p.lite);
}

/* ------------------------------------------------------------ policies, offers */

const DAYS = /(\d{1,2})(?:\s*(?:-|–|to)\s*(\d{1,2}))?\s*(?:business\s+|working\s+)?days?/gi;

function daysNear(text: string, word: RegExp): number[] {
  const out: number[] = [];
  for (const sentence of text.split(/(?<=[.!?\n])\s+/)) {
    if (!word.test(sentence)) continue;
    for (const m of sentence.matchAll(DAYS)) out.push(Number(m[2] ?? m[1]));
  }
  return out.filter((n) => n > 0 && n <= 60);
}

/** Return and delivery windows as the pages state them, and whether two pages disagree. */
export function analysePolicies(pages: Array<{ url: string; text: string }>): SiteAudit["policies"] {
  const returnDays: number[] = [];
  const deliveryDays: number[] = [];
  const perPageReturn: Array<[string, number[]]> = [];
  const perPageDelivery: Array<[string, number[]]> = [];
  for (const page of pages) {
    const r = daysNear(page.text, /return|refund|exchange/i);
    const d = daysNear(page.text, /deliver|dispatch|ship/i);
    returnDays.push(...r);
    deliveryDays.push(...d);
    if (r.length) perPageReturn.push([page.url, unique(r)]);
    if (d.length) perPageDelivery.push([page.url, unique(d)]);
  }
  const disagree = (rows: Array<[string, number[]]>, what: string) => {
    if (rows.length < 2) return null;
    const sets = rows.map(([, n]) => Math.max(...n));
    return new Set(sets).size > 1 ? `${what} windows differ between pages (${unique(sets).join(" and ")} days)` : null;
  };
  return {
    returnPage: pages.some((page) => /return|refund|exchange/i.test(new URL(page.url).pathname)),
    returnDays: unique(returnDays).slice(0, 6),
    deliveryDays: unique(deliveryDays).slice(0, 6),
    contradiction: disagree(perPageReturn, "Return") ?? disagree(perPageDelivery, "Delivery"),
  };
}

/** Promo codes, percent-off banners and the free-shipping threshold in the page text. */
export function analyseOffers(text: string): SiteAudit["offers"] {
  const codes = unique([...text.matchAll(/\b(?:use\s+)?(?:code|coupon)\s*[:\-]?\s*([A-Z][A-Z0-9]{3,14})\b/g)].map((m) => m[1]!)).filter((c) => !/^(CODE|COUPON|APPLY|USE)$/.test(c)).slice(0, 4);
  const percentOff = unique([...text.matchAll(/\b(\d{1,2})\s?%\s*off\b/gi)].map((m) => Number(m[1]))).slice(0, 4);
  const free = text.match(/free\s+(?:shipping|delivery)[^.\n]{0,50}?(?:₹|rs\.?|\$|£|€)\s?([\d,]+)/i);
  return { codes, percentOff, freeShippingFrom: free ? Number(free[1]!.replace(/,/g, "")) : null };
}

const MARKETPLACES: Array<[RegExp, string]> = [
  [/\bamazon\b/i, "Amazon"],
  [/\bflipkart\b/i, "Flipkart"],
  [/\bmyntra\b/i, "Myntra"],
  [/\bnykaa\b/i, "Nykaa"],
  [/\bajio\b/i, "Ajio"],
  [/\bmeesho\b/i, "Meesho"],
  [/\betsy\b/i, "Etsy"],
  [/\bebay\b/i, "eBay"],
];

/** Marketplaces that appear in what Google suggests for their products. */
export function findMarketplaces(suggestions: SearchSuggestions[]): string[] {
  const all = suggestions.flatMap((entry) => entry.suggestions).join("\n");
  return MARKETPLACES.filter(([re]) => re.test(all)).map(([, name]) => name);
}

/* ------------------------------------------------- reviews, offer check, field speed */

/** Star rating and review count a product page declares in its structured data, and the reviews app it loads. */
export function analyseReviews(html: string, checkedUrl: string | null): ReviewsInfo {
  const ld = [...html.matchAll(/<script[^>]+application\/ld\+json[^>]*>([\s\S]*?)<\/script>/gi)].map((m) => m[1]!).join(" ");
  const rating = ld.match(/"ratingValue"\s*:\s*"?([\d.]+)"?/)?.[1];
  const count = ld.match(/"(?:reviewCount|ratingCount)"\s*:\s*"?(\d+)"?/)?.[1];
  const value = rating ? Number(rating) : null;
  return { app: reviewApp(html), ratingValue: value !== null && value > 0 && value <= 5 ? value : null, reviewCount: count ? Number(count) : null, checkedUrl };
}

/** What a shopper looks for first: delivery, payment and return promises, read from the text of the pages. */
export function analyseOfferChecks(text: string, policies: SiteAudit["policies"]): TrackingItem[] {
  const free = text.match(/free\s+(?:shipping|delivery)[^.\n]{0,60}/i)?.[0];
  const prepaid = text.match(/(\d{1,2})\s?%\s*off[^.\n]{0,30}prepaid|prepaid[^.\n]{0,40}?(\d{1,2})\s?%/i);
  const item = (key: string, label: string, found: boolean, yes: string, no = "Not seen on the pages we read"): TrackingItem => ({ key, label, found, detail: found ? yes : no });
  return [
    item("free", "Free shipping", !!free, free ? free.trim().slice(0, 80) : ""),
    item("cod", "Cash on delivery", /cash on delivery|\bCOD\b/i.test(text), "Offered"),
    item("returns", "Easy returns", policies.returnPage || /easy returns?|returns? (?:accepted|within)/i.test(text), policies.returnDays.length ? `Returns stated: ${policies.returnDays[0]} days` : "A returns page exists"),
    item("prepaid", "Prepaid discount", !!prepaid, prepaid ? `${prepaid[1] ?? prepaid[2]}% off for prepaid orders` : ""),
    item("upi", "UPI and wallets", /\bUPI\b|google ?pay|phonepe|paytm/i.test(text), "Shown"),
    item("emi", "EMI", /\bEMI\b/i.test(text), "Shown"),
    item("first", "First-order offer", /(?:first|1st)\s+(?:order|purchase)|welcome\s?\d*\b/i.test(text), "Shown"),
  ];
}

const metric = (v: unknown): number | null => {
  const n = typeof v === "number" ? v : typeof v === "string" ? Number(v) : NaN;
  return Number.isFinite(n) && n >= 0 ? n : null;
};

/** The 75th-percentile mobile numbers from a Chrome UX Report answer; null when there is no data for the site. */
export function parseCrux(raw: unknown): FieldSpeed | null {
  const m = ((raw as { record?: { metrics?: Record<string, { percentiles?: { p75?: unknown } }> } } | null)?.record?.metrics ?? {}) as Record<string, { percentiles?: { p75?: unknown } }>;
  const lcpMs = metric(m.largest_contentful_paint?.percentiles?.p75);
  const cls = metric(m.cumulative_layout_shift?.percentiles?.p75);
  const inpMs = metric(m.interaction_to_next_paint?.percentiles?.p75);
  return lcpMs === null && cls === null && inpMs === null ? null : { lcpMs, cls, inpMs };
}

/** Google's own thresholds: good / needs work / poor. */
export function fieldRating(kind: "lcp" | "cls" | "inp", value: number): "good" | "mid" | "bad" {
  const [good, poor] = kind === "lcp" ? [2500, 4000] : kind === "cls" ? [0.1, 0.25] : [200, 500];
  return value <= good ? "good" : value <= poor ? "mid" : "bad";
}

/* --------------------------------------------------------------------- scores */

/** Five 0 to 100 scores from the facts; one that could not be measured is null and left out of the overall. */
export function scoreAudit(audit: Pick<SiteAudit, "tracking" | "speed" | "seo" | "offers" | "policies" | "catalog">): AuditScores {
  const has = (key: string) => audit.tracking.find((t) => t.key === key)?.found ?? false;
  const tracking = clamp((has("meta") ? 30 : 0) + (has("ga4") ? 25 : 0) + (has("ads") ? 20 : 0) + (has("gtm") ? 10 : 0) + (has("merchant") ? 15 : 0));
  const speed = audit.speed ? audit.speed.score : null;
  const seo = clamp(
    (audit.seo.titleLength !== null && audit.seo.titleLength >= 20 && audit.seo.titleLength <= 65 ? 20 : audit.seo.titleLength ? 8 : 0) +
      (audit.seo.descriptionLength !== null && audit.seo.descriptionLength >= 70 && audit.seo.descriptionLength <= 165 ? 20 : audit.seo.descriptionLength ? 8 : 0) +
      (audit.seo.productSchema ? 20 : 0) +
      (audit.seo.ratingSchema ? 10 : 0) +
      (audit.seo.ogImage ? 10 : 0) +
      (audit.seo.sitemap ? 10 : 0) +
      (audit.catalog && audit.catalog.missingAlt <= audit.catalog.count ? 10 : audit.catalog ? 3 : 5),
  );
  const offers = clamp(
    (audit.offers.codes.length || audit.offers.percentOff.length ? 40 : 0) +
      (audit.offers.freeShippingFrom !== null ? 30 : 0) +
      (audit.catalog && audit.catalog.avgDiscountPct !== null && audit.catalog.avgDiscountPct <= 50 ? 30 : audit.catalog && audit.catalog.avgDiscountPct === null ? 15 : 10),
  );
  const trust = clamp((audit.policies.returnPage ? 35 : 0) + (has("reviews") ? 35 : 0) + (audit.policies.contradiction ? 0 : 30));
  const parts = [tracking, speed, seo, offers, trust].filter((n): n is number => n !== null);
  return { tracking, speed, seo, offers, trust, overall: parts.length ? clamp(parts.reduce((a, b) => a + b, 0) / parts.length) : null };
}

/** The fix-first list: what is missing or contradictory, easiest first within its weight. */
export function fixList(audit: Pick<SiteAudit, "tracking" | "speed" | "seo" | "offers" | "policies" | "catalog" | "marketplaces" | "reviews" | "offerChecks" | "field">): AuditFix[] {
  const fixes: AuditFix[] = [];
  const has = (key: string) => audit.tracking.find((t) => t.key === key)?.found ?? false;
  if (!has("meta")) fixes.push({ title: "Check the Meta Pixel", why: "It is not in the page code we can read (on Shopify it can be loaded another way). If it is really missing, Meta cannot learn who buys.", effort: "Easy" });
  if (!has("ga4")) fixes.push({ title: "Check Google Analytics 4", why: "It is not in the page code we can read. If it is missing, there is no way to see which ad or page led to a sale.", effort: "Easy" });
  if (!has("ads")) fixes.push({ title: "Check the Google Ads conversion tag", why: "It is not in the page code we can read. Without it Google Ads cannot optimise toward purchases.", effort: "Easy" });
  if (!has("merchant")) fixes.push({ title: "Connect Google Merchant Center", why: "Shopping ads and free product listings need a product feed.", effort: "Medium" });
  if (audit.policies.contradiction) fixes.push({ title: "Check the policy pages agree", why: `${audit.policies.contradiction}. If they describe the same step this is fine; if not, shoppers who see two promises hesitate or ask support.`, effort: "Easy" });
  if (!has("reviews")) fixes.push({ title: "Show reviews on product pages", why: "No reviews app was found; reviews are the first thing a new buyer looks for.", effort: "Medium" });
  if (audit.speed && audit.speed.score < 50) fixes.push({ title: "Speed up the mobile page", why: `Google rates the mobile page ${audit.speed.score} out of 100${audit.speed.lcp ? ` (main image loads in ${audit.speed.lcp})` : ""}. Slow pages waste ad clicks.`, effort: "Big" });
  if (audit.reviews.checkedUrl && audit.reviews.ratingValue === null) fixes.push({ title: "Show star ratings in Google", why: "The product page we checked does not declare a rating, so Google cannot show stars next to the result.", effort: "Medium" });
  const missingOffers = audit.offerChecks.filter((o) => !o.found && ["free", "cod", "returns"].includes(o.key));
  if (audit.offerChecks.length && missingOffers.length) fixes.push({ title: `Show ${missingOffers.map((o) => o.label.toLowerCase()).join(", ")} clearly`, why: "Shoppers look for these first; we did not see them on the pages we read.", effort: "Easy" });
  if (audit.field?.lcpMs != null && fieldRating("lcp", audit.field.lcpMs) !== "good") fixes.push({ title: "Make the main image load faster for real visitors", why: `Real mobile visitors wait ${(audit.field.lcpMs / 1000).toFixed(1)} seconds for the main content (Google wants 2.5 or less).`, effort: "Big" });
  if (!audit.seo.productSchema) fixes.push({ title: "Add product structured data", why: "Without it Google cannot show price and stock in results.", effort: "Medium" });
  if (audit.seo.descriptionLength === null || audit.seo.descriptionLength < 70) fixes.push({ title: "Write a proper home page description", why: "The search result snippet is missing or too short to sell the click.", effort: "Easy" });
  if (audit.seo.titleLength !== null && audit.seo.titleLength > 65) fixes.push({ title: "Shorten the home page title", why: `It is ${audit.seo.titleLength} characters; Google cuts it near 60.`, effort: "Easy" });
  if (audit.catalog && audit.catalog.thinDescriptions >= Math.ceil(audit.catalog.count * 0.2)) fixes.push({ title: "Write fuller product descriptions", why: `${audit.catalog.thinDescriptions} of ${audit.catalog.count} products have almost no description.`, effort: "Big" });
  if (audit.catalog && audit.catalog.missingAlt > 0) fixes.push({ title: "Add alt text to product photos", why: `${audit.catalog.missingAlt} product photos have none. It helps search and Shopping.`, effort: "Medium" });
  if (audit.catalog && audit.catalog.soldOut >= 3) fixes.push({ title: "Deal with sold-out products", why: `${audit.catalog.soldOut} products are sold out. Ads pointing at them waste spend.`, effort: "Easy" });
  if (audit.catalog && audit.catalog.avgDiscountPct !== null && audit.catalog.avgDiscountPct > 50) fixes.push({ title: "Review the depth of discounts", why: `Marked-down items average ${audit.catalog.avgDiscountPct}% off, which can train buyers to wait for a sale.`, effort: "Medium" });
  if (audit.offers.freeShippingFrom === null && !audit.offers.codes.length && !audit.offers.percentOff.length) fixes.push({ title: "State one clear offer", why: "No code, percent-off or free-shipping threshold was visible on the pages we read.", effort: "Easy" });
  if (audit.marketplaces.length) fixes.push({ title: `Win the searches that end on ${audit.marketplaces.slice(0, 2).join(" and ")}`, why: "Buyers typing their products also type those marketplaces' names.", effort: "Big" });
  const weight: Record<Effort, number> = { Easy: 0, Medium: 1, Big: 2 };
  return fixes.sort((a, b) => weight[a.effort] - weight[b.effort]).slice(0, 10);
}

/** Everything the script read, scored and turned into a fix list. */
export function finalizeAudit(base: Omit<SiteAudit, "scores" | "fixes" | "marketplaces"> & { marketplaces?: string[] }): SiteAudit {
  const marketplaces = base.marketplaces ?? findMarketplaces(base.keywords);
  const withMarkets = { ...base, marketplaces };
  return { ...withMarkets, scores: scoreAudit(withMarkets), fixes: fixList(withMarkets) };
}

/* ------------------------------------------------------------ stored snapshot */

const str = (v: unknown, max = 200) => (typeof v === "string" ? v.slice(0, max) : "");
const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : 0);
const numOrNull = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : null);
const arr = (v: unknown, max: number): unknown[] => (Array.isArray(v) ? v.slice(0, max) : []);
const obj = (v: unknown): Record<string, unknown> => (v && typeof v === "object" ? (v as Record<string, unknown>) : {});

function cleanProduct(v: unknown): AuditProduct {
  const p = obj(v);
  return { title: str(p.title, 120), price: num(p.price), compareAt: numOrNull(p.compareAt), image: safePhotoUrl(p.image), url: safePhotoUrl(p.url), available: p.available !== false };
}

/** A stored or submitted snapshot, made safe: bounded sizes, https addresses only. Undefined when it is not one. */
export function cleanAudit(raw: unknown): SiteAudit | undefined {
  const a = obj(raw);
  if (typeof a.domain !== "string" || !Array.isArray(a.tracking)) return undefined;
  const catalog = a.catalog ? obj(a.catalog) : null;
  const seo = obj(a.seo);
  const policies = obj(a.policies);
  const offers = obj(a.offers);
  const speed = a.speed ? obj(a.speed) : null;
  const clean: Omit<SiteAudit, "scores" | "fixes"> = {
    domain: str(a.domain),
    readOn: str(a.readOn, 20),
    currency: str(a.currency, 6) || "$",
    shopify: a.shopify === true,
    tracking: arr(a.tracking, 12).map((t) => ({ key: str(obj(t).key, 20), label: str(obj(t).label, 60), found: obj(t).found === true, detail: str(obj(t).detail, 160) })),
    catalog: catalog
      ? {
          count: num(catalog.count), priceMin: num(catalog.priceMin), priceMedian: num(catalog.priceMedian), priceMax: num(catalog.priceMax), onSale: num(catalog.onSale),
          avgDiscountPct: numOrNull(catalog.avgDiscountPct), soldOut: num(catalog.soldOut), thinDescriptions: num(catalog.thinDescriptions), missingAlt: num(catalog.missingAlt),
          newIn30d: num(catalog.newIn30d), untyped: num(catalog.untyped),
          types: arr(catalog.types, 5).map((t) => ({ name: str(obj(t).name, 60), count: num(obj(t).count) })),
        }
      : null,
    bestSellers: arr(a.bestSellers, 6).map(cleanProduct),
    bestSellersFrom: a.bestSellersFrom === "best-selling" || a.bestSellersFrom === "newest" ? a.bestSellersFrom : null,
    soldOutItems: arr(a.soldOutItems, 6).map(cleanProduct),
    offers: { codes: arr(offers.codes, 4).map((c) => str(c, 20)), percentOff: arr(offers.percentOff, 4).map(num), freeShippingFrom: numOrNull(offers.freeShippingFrom) },
    policies: { returnPage: policies.returnPage === true, returnDays: arr(policies.returnDays, 6).map(num), deliveryDays: arr(policies.deliveryDays, 6).map(num), contradiction: policies.contradiction ? str(policies.contradiction, 200) : null },
    seo: { titleLength: numOrNull(seo.titleLength), descriptionLength: numOrNull(seo.descriptionLength), productSchema: seo.productSchema === true, ratingSchema: seo.ratingSchema === true, ogImage: seo.ogImage === true, sitemap: typeof seo.sitemap === "boolean" ? seo.sitemap : null },
    speed: speed ? { score: clamp(num(speed.score)), lcp: speed.lcp ? str(speed.lcp, 20) : null, cls: speed.cls ? str(speed.cls, 20) : null, tbt: speed.tbt ? str(speed.tbt, 20) : null } : null,
    social: arr(a.social, 6).map((s) => str(s, 20)),
    reviews: { app: obj(a.reviews).app ? str(obj(a.reviews).app, 40) : null, ratingValue: numOrNull(obj(a.reviews).ratingValue), reviewCount: numOrNull(obj(a.reviews).reviewCount), checkedUrl: safePhotoUrl(obj(a.reviews).checkedUrl) },
    offerChecks: arr(a.offerChecks, 10).map((t) => ({ key: str(obj(t).key, 20), label: str(obj(t).label, 60), found: obj(t).found === true, detail: str(obj(t).detail, 160) })),
    field: a.field ? { lcpMs: numOrNull(obj(a.field).lcpMs), cls: numOrNull(obj(a.field).cls), inpMs: numOrNull(obj(a.field).inpMs) } : null,
    marketplaces: arr(a.marketplaces, 8).map((s) => str(s, 20)),
    keywords: arr(a.keywords, 5).map((k) => ({ seed: str(obj(k).seed, 80), suggestions: arr(obj(k).suggestions, 10).map((s) => str(s, 80)) })),
  };
  return finalizeAudit(clean);
}

/** A short, plain-text version of the audit for the AI to rewrite from: facts only. */
export function auditForAi(audit: SiteAudit): Record<string, unknown> {
  const { bestSellers, soldOutItems, ...rest } = audit;
  return { ...rest, bestSellers: bestSellers.map((p) => ({ title: p.title, price: p.price })), soldOutItems: soldOutItems.map((p) => p.title) };
}
