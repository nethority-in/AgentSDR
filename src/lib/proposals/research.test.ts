import { describe, expect, it } from "bun:test";
import { findPolicyLinks, findTrackers, htmlToText, metaDescription, pageTitle, productStats } from "./research";

const html = `<html><head><title>Acme &amp; Sons | Sarees</title><meta name="description" content="Party wear sarees"><script>var secret = 1;</script></head>
<body><h1>Shop</h1><p>Free delivery &#8377; 999</p><style>.a{}</style><a href="/policies/refund-policy">Refund policy</a><a href="https://other.com/returns">Returns elsewhere</a><a href="/pages/about-us">About</a>
<script>fbq('init', '2114007335677399'); gtag('config','G-ABCDE12345'); gtag('config','AW-17291573382')</script><img src="https://cdn.shopify.com/x.png"></body></html>`;

describe("proposal research", () => {
  it("reads text without scripts or styles", () => {
    const text = htmlToText(html);
    expect(text).toContain("Shop");
    expect(text).toContain("Free delivery");
    expect(text).not.toContain("secret");
    expect(text).not.toContain(".a{}");
  });

  it("reads the title and description", () => {
    expect(pageTitle(html)).toBe("Acme & Sons | Sarees");
    expect(metaDescription(html)).toBe("Party wear sarees");
  });

  it("finds the tags the page carries", () => {
    const trackers = findTrackers(html);
    expect(trackers.metaPixelIds).toEqual(["2114007335677399"]);
    expect(trackers.ga4Ids).toEqual(["G-ABCDE12345"]);
    expect(trackers.googleAdsIds).toEqual(["AW-17291573382"]);
    expect(trackers.shopify).toBe(true);
    expect(findTrackers("<p>nothing</p>").metaPixelIds).toEqual([]);
  });

  it("picks same-site policy pages, refund first, and ignores other sites", () => {
    const links = findPolicyLinks(html, new URL("https://acme.com/"));
    expect(links[0]).toBe("https://acme.com/policies/refund-policy");
    expect(links).toContain("https://acme.com/pages/about-us");
    expect(links.some((link) => link.includes("other.com"))).toBe(false);
  });

  it("summarises a Shopify product list", () => {
    const stats = productStats({ products: [{ title: "A", variants: [{ price: "1799.00" }] }, { title: "B", variants: [{ price: "4049.00" }] }, { title: "C", variants: [{ price: "8650.00" }] }] });
    expect(stats).toMatchObject({ count: 3, priceMin: 1799, priceMedian: 4049, priceMax: 8650 });
    expect(productStats({ nope: true })).toBeNull();
    expect(productStats({ products: [] })).toBeNull();
  });
});

import { findBrand } from "./research";
import { normalizeHex, parseProposalContent, readableOn, safeLogoUrl, defaultProposalContent } from "./contract";

describe("brand", () => {
  const base = new URL("https://acme.com/");
  it("prefers the structured-data logo and reads theme-color", () => {
    const page = `<head><meta name="theme-color" content="#E91E63"><link rel="apple-touch-icon" href="/touch.png"><script type="application/ld+json">{"@type":"Organization","logo":"https:\\/\\/acme.com\\/media\\/logo.svg"}</script></head><body><img class="site-logo" src="/other.png"></body>`;
    expect(findBrand(page, base)).toEqual({ logoUrl: "https://acme.com/media/logo.svg", color: "#e91e63" });
  });
  it("falls back to a header image called a logo, then the touch icon", () => {
    expect(findBrand(`<img alt="Acme logo" src="/img/a.png">`, base).logoUrl).toBe("https://acme.com/img/a.png");
    expect(findBrand(`<link rel="apple-touch-icon" href="/t.png">`, base).logoUrl).toBe("https://acme.com/t.png");
    expect(findBrand(`<p>nothing</p>`, base)).toEqual({ logoUrl: null, color: null });
  });
  it("never accepts a non-https logo or a bad colour", () => {
    expect(safeLogoUrl("http://acme.com/a.png")).toBeNull();
    expect(safeLogoUrl("javascript:alert(1)")).toBeNull();
    expect(normalizeHex("#abc")).toBe("#aabbcc");
    expect(normalizeHex("red")).toBeNull();
    expect(readableOn("#ffffff")).toBe("#000000");
    expect(readableOn("#111111")).toBe("#ffffff");
  });
  it("keeps a valid brand through the editor's parse and drops a bad one", () => {
    const base2 = defaultProposalContent("Acme", { name: "A", email: "a@b.co", role: "" });
    const ok = parseProposalContent({ ...base2, brand: { logoUrl: "https://acme.com/l.png", color: "#abc" } });
    expect(ok.ok && ok.content.brand).toEqual({ logoUrl: "https://acme.com/l.png", color: "#aabbcc" });
    const bad = parseProposalContent({ ...base2, brand: { logoUrl: "http://x/l.png", color: "nope" } });
    expect(bad.ok && bad.content.brand).toEqual({ logoUrl: null, color: null });
  });
});

import { productPhotos, topPhrases } from "./research";

describe("search phrases, photos and uploaded logos", () => {
  it("topPhrases finds what most titles share", () => {
    const titles = ["Georgette Black Sequin Saree for Women", "Net Gold Sequin Saree", "Sequin Saree Party Wear", "Satin Plum Saree"];
    expect(topPhrases(titles)[0]).toBe("sequin saree");
  });
  it("productPhotos takes one https photo per product", () => {
    const raw = { products: [{ images: [{ src: "https://cdn.example.com/a.jpg" }] }, { images: [{ src: "http://x/b.jpg" }] }, { images: [] }, { images: [{ src: "https://cdn.example.com/c.jpg" }] }] };
    expect(productPhotos(raw)).toEqual(["https://cdn.example.com/a.jpg", "https://cdn.example.com/c.jpg"]);
  });
  it("an uploaded PNG or SVG logo is kept, other data is not", () => {
    expect(safeLogoUrl("data:image/svg+xml;base64,PHN2Zz48L3N2Zz4=")).toContain("svg+xml");
    expect(safeLogoUrl("data:image/png;base64,iVBORw0KGgo=")).not.toBeNull();
    expect(safeLogoUrl("data:text/html;base64,PGI+")).toBeNull();
    expect(safeLogoUrl("javascript:alert(1)")).toBeNull();
  });
});

describe("logo with escaped characters", () => {
  it("decodes \\u0026 in the structured-data logo address", () => {
    const html = '<script type="application/ld+json">{"logo":"https://x.com/a.svg?v=1\\u0026width=500"}</script>';
    expect(findBrand(html, new URL("https://x.com/")).logoUrl).toBe("https://x.com/a.svg?v=1&width=500");
  });
});
