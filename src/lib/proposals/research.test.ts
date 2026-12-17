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
