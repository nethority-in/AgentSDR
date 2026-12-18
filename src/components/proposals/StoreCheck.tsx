import type { ReactNode } from "react";
import { fieldRating, type AuditProduct, type SiteAudit } from "@/lib/proposals/audit";
import { upcomingOccasions } from "@/lib/proposals/calendar";
import { ProposalCalculator } from "./ProposalCalculator";

const money = (audit: SiteAudit, n: number) => `${audit.currency}${Math.round(n).toLocaleString("en-IN")}`;
const delay = (index: number, step = 70) => ({ "--d": `${Math.min(index, 6) * step}ms` }) as React.CSSProperties;
const tone = (score: number) => (score >= 70 ? "good" : score >= 45 ? "mid" : "bad");

function Gauge({ score }: { score: number }) {
  const radius = 54;
  const length = 2 * Math.PI * radius;
  return (
    <svg className={`pp-gauge ${tone(score)}`} viewBox="0 0 140 140" role="img" aria-label={`Store check score ${score} out of 100`}>
      <circle cx="70" cy="70" r={radius} className="track" />
      <circle cx="70" cy="70" r={radius} className="fill" strokeDasharray={`${(length * score) / 100} ${length}`} transform="rotate(-90 70 70)" />
      <text x="70" y="68" textAnchor="middle" className="num">{score}</text>
      <text x="70" y="90" textAnchor="middle" className="of">out of 100</text>
    </svg>
  );
}

function Block({ title, note, children, wide }: { title: string; note?: string; children: ReactNode; wide?: boolean }) {
  return (
    <div className={wide ? "pp-block wide" : "pp-block"} data-reveal data-from="up">
      <h3>{title}</h3>
      {note && <p className="pp-block-note">{note}</p>}
      {children}
    </div>
  );
}

function ProductCard({ audit, product, index }: { audit: SiteAudit; product: AuditProduct; index: number }) {
  return (
    <a className="pp-product pp-tilt" href={product.url ?? undefined} target="_blank" rel="noopener noreferrer" data-reveal data-from={index % 2 ? "right" : "left"} style={delay(index, 60)}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      {product.image ? <img src={product.image} alt="" loading="lazy" referrerPolicy="no-referrer" /> : <span className="pp-noimg" />}
      <b>{product.title}</b>
      <span>{money(audit, product.price)}{product.compareAt ? <s>{money(audit, product.compareAt)}</s> : null}</span>
    </a>
  );
}

/** The store check: the script's findings as blocks. Everything here is read from their public site, never an AI's guess. */
export function StoreCheck({ audit, companyName, logo, logoDark, hide, preview }: { audit: SiteAudit; companyName: string; logo: string | null; logoDark?: boolean; hide: string[]; preview?: boolean }) {
  const show = (key: string) => !hide.includes(key);
  const { scores } = audit;
  const bars: Array<[string, number | null]> = [["Tracking", scores.tracking], ["Mobile speed", scores.speed], ["Search basics", scores.seo], ["Offers", scores.offers], ["Trust", scores.trust]];
  const hero = audit.bestSellers.find((p) => p.image) ?? null;
  const occasions = upcomingOccasions(new Date(), audit.currency === "₹" ? "in" : null);
  return (
    <section id="store-check" className="pp-sec pp-check">
      <div className="pp-wrap">
        <div className="pp-grid" data-reveal data-from="left">
          <div className="pp-label"><span className="pp-num">✓</span>Store check</div>
          <div>
            <h2 className="pp-h2">What your store shows <span className="pp-hl">before a single ad</span></h2>
            <p className="pp-body">Read by a script from {audit.domain} on {audit.readOn}: no one&rsquo;s opinion, only what the pages show. We have not seen your ad accounts.</p>
          </div>
        </div>

        <div className="pp-blocks">
          {show("score") && scores.overall !== null && (
            <Block title="Store check score" note="Five checks, each out of 100. Not measured means the page could not be tested.">
              <div className="pp-score">
                <Gauge score={scores.overall} />
                <ul className="pp-bars">
                  {bars.map(([label, value]) => (
                    <li key={label}>
                      <span>{label}</span>
                      {value === null ? <em>not measured</em> : <i className={tone(value)} style={{ "--w": `${value}%` } as React.CSSProperties}><b>{value}</b></i>}
                    </li>
                  ))}
                </ul>
              </div>
              {audit.speed && <p className="pp-block-note">Mobile test by Google PageSpeed{audit.speed.lcp ? `: main content in ${audit.speed.lcp}` : ""}{audit.speed.tbt ? `, blocking ${audit.speed.tbt}` : ""}{audit.speed.cls ? `, layout shift ${audit.speed.cls}` : ""}.</p>}
            </Block>
          )}

          {show("tracking") && (
            <Block title="Tracking map" note="Tags that sit in the page code. A tag set up in another way (for example inside Google Tag Manager) can look missing here.">
              <ul className="pp-track">
                {audit.tracking.map((item, index) => (
                  <li key={item.key} className={item.found ? "ok" : "no"} data-reveal data-from="zoom" style={delay(index, 40)}>
                    <span aria-hidden="true">{item.found ? "✓" : "✕"}</span>
                    <b>{item.label}</b>
                    <small>{item.detail}</small>
                  </li>
                ))}
              </ul>
            </Block>
          )}

          {show("bestsellers") && audit.bestSellers.length > 0 && (
            <Block wide title={audit.bestSellersFrom === "best-selling" ? "Your best sellers" : "Your newest products"} note={audit.bestSellersFrom === "best-selling" ? "In your shop's own best-selling order." : "Your shop does not show a best-seller order publicly, so these are the first products on your list."}>
              <div className="pp-products">{audit.bestSellers.map((product, index) => <ProductCard key={index} audit={audit} product={product} index={index} />)}</div>
              {audit.soldOutItems.length > 0 && (
                <>
                  <p className="pp-sub">Sold out right now{audit.catalog ? ` (${audit.catalog.soldOut} in all)` : ""}: ads that point here waste spend.</p>
                  <ul className="pp-soldout">{audit.soldOutItems.map((product, index) => <li key={index}>{product.title}<em>{money(audit, product.price)}</em></li>)}</ul>
                </>
              )}
            </Block>
          )}

          {show("ads") && hero && (
            <Block wide title="How your ads could look" note={`An illustration made from your own product photo, name and price. Not a live ad and not a promise of results.`}>
              <div className="pp-mocks">
                <div className="pp-meta pp-tilt" data-reveal data-from="left">
                  <header>
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    {logo ? <img className={logoDark ? "dark" : undefined} src={logo} alt="" referrerPolicy="no-referrer" /> : <span className="pp-dot" />}
                    <div><b>{companyName}</b><small>Sponsored</small></div>
                  </header>
                  <p>{hero.title}. Now {money(audit, hero.price)}.</p>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img className="pp-mock-img" src={hero.image!} alt="" referrerPolicy="no-referrer" />
                  <footer><span>{audit.domain}</span><u>Shop now</u></footer>
                </div>
                <div className="pp-shop pp-tilt" data-reveal data-from="right">
                  <small>Sponsored · Google Shopping</small>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img className="pp-mock-img" src={hero.image!} alt="" referrerPolicy="no-referrer" />
                  <b>{money(audit, hero.price)}{hero.compareAt ? <s>{money(audit, hero.compareAt)}</s> : null}</b>
                  <p>{hero.title}</p>
                  <small>{companyName}</small>
                </div>
              </div>
            </Block>
          )}

          {show("fixes") && audit.fixes.length > 0 && (
            <Block wide title="Fix first" note="Easiest first. Each one comes from something we read above.">
              <ol className="pp-fixes">
                {audit.fixes.map((fix, index) => (
                  <li key={index} className="pp-tilt" data-reveal data-from={index % 2 ? "right" : "left"} style={delay(index, 50)}>
                    <i className={fix.effort.toLowerCase()}>{fix.effort}</i>
                    <div><b>{fix.title}</b><span>{fix.why}</span></div>
                  </li>
                ))}
              </ol>
            </Block>
          )}

          {show("marketplaces") && audit.marketplaces.length > 0 && (
            <Block title="Where buyers also look" note="Marketplaces that appear in what Google suggests when people type your products.">
              <ul className="pp-chips">{audit.marketplaces.map((name) => <li key={name}>{name}</li>)}</ul>
              {audit.keywords[0] && <p className="pp-sub">Google suggests for &ldquo;{audit.keywords[0].seed}&rdquo;: {audit.keywords[0].suggestions.slice(0, 5).join(", ")}.</p>}
            </Block>
          )}

          {show("reviews") && audit.reviews.checkedUrl && (
            <Block title="Reviews and stars" note="Read from one product page: your best seller.">
              <div className="pp-rev">
                <b>{audit.reviews.ratingValue !== null ? `${audit.reviews.ratingValue.toFixed(1)} ★` : "No star rating"}</b>
                <span>{audit.reviews.reviewCount !== null ? `${audit.reviews.reviewCount.toLocaleString("en-IN")} reviews declared to Google` : "No review count declared to Google"}</span>
                <small>{audit.reviews.app ? `Reviews app: ${audit.reviews.app}` : "No reviews app found on the page"}</small>
              </div>
            </Block>
          )}

          {show("offers") && audit.offerChecks.length > 0 && (
            <Block title="Offer check" note="What a shopper looks for first, on the pages we read.">
              <ul className="pp-track">
                {audit.offerChecks.map((item, index) => (
                  <li key={item.key} className={item.found ? "ok" : "no"} data-reveal data-from="zoom" style={delay(index, 40)}>
                    <span aria-hidden="true">{item.found ? "✓" : "✕"}</span>
                    <b>{item.label}</b>
                    <small>{item.detail}</small>
                  </li>
                ))}
              </ul>
            </Block>
          )}

          {show("field") && audit.field && (
            <Block title="Real visitor speed" note="What real people on phones experienced on your site over the last 28 days (Chrome UX Report, typical visitor).">
              <ul className="pp-field">
                {audit.field.lcpMs !== null && <li className={fieldRating("lcp", audit.field.lcpMs)}><b>{(audit.field.lcpMs / 1000).toFixed(1)}s</b><span>Main content appears</span><small>Google wants 2.5s or less</small></li>}
                {audit.field.inpMs !== null && <li className={fieldRating("inp", audit.field.inpMs)}><b>{Math.round(audit.field.inpMs)}ms</b><span>Reply to a tap</span><small>Google wants 200ms or less</small></li>}
                {audit.field.cls !== null && <li className={fieldRating("cls", audit.field.cls)}><b>{audit.field.cls}</b><span>Page jumping</span><small>Google wants 0.1 or less</small></li>}
              </ul>
            </Block>
          )}

          {show("calendar") && occasions.length > 0 && (
            <Block title="Dates to plan around" note="Fixed-date occasions in the next 90 days. Ads usually need about three weeks to build up before the day.">
              <ul className="pp-dates">
                {occasions.slice(0, 5).map((o) => (
                  <li key={o.name}><b>{o.date}</b><span>{o.name}</span><em>{o.startAds === "now" ? "start ads now" : `start ads ${o.startAds}`}</em></li>
                ))}
              </ul>
            </Block>
          )}

          {show("calculator") && (
            <Block wide title="Your numbers" note="Type your own figures. This is arithmetic on what you enter, not a forecast.">
              <ProposalCalculator currency={audit.currency} />
            </Block>
          )}
        </div>
        {preview && <p className="pp-note">Preview: the buttons on this page do nothing until it is published.</p>}
      </div>
    </section>
  );
}
