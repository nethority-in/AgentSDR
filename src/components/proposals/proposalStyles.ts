/**
 * The proposal page's own stylesheet. The page is a private document for one
 * company, so it does not use the app's theme: it carries its own type and
 * layout, and takes its one colour from `--accent` (their brand colour when the
 * site gave one). Plain CSS so it renders the same in the app, in the editor's
 * preview and as a standalone file.
 */
export const PROPOSAL_CSS = `
.pp{--ink:#111;--muted:#5b5b57;--line:#e7e5e0;--bg:#faf9f7;--card:#fff;background:var(--bg);color:var(--ink);font-family:Inter,ui-sans-serif,system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;line-height:1.55;-webkit-font-smoothing:antialiased}
.pp *{box-sizing:border-box}
.pp a{color:inherit}
.pp-wrap{max-width:1120px;margin:0 auto;padding:0 28px}
.pp-top{position:sticky;top:0;z-index:5;background:rgba(250,249,247,.92);backdrop-filter:blur(8px);border-bottom:1px solid var(--line)}
.pp-top .pp-wrap{display:flex;align-items:center;gap:20px;height:60px}
.pp-brand{display:flex;align-items:center;gap:12px;font-size:14px;font-weight:600;white-space:nowrap}
.pp-brand img{height:30px;max-width:140px;object-fit:contain}
.pp-x{color:var(--muted);font-weight:400}
.pp-nav{display:flex;gap:18px;overflow:auto;font-size:13px;color:var(--muted);margin-left:8px;flex:1;scrollbar-width:none}
.pp-nav a{text-decoration:none;white-space:nowrap}
.pp-nav a:hover{color:var(--ink)}
.pp-btn{display:inline-flex;align-items:center;gap:8px;border-radius:999px;padding:10px 18px;font-size:14px;font-weight:600;text-decoration:none;cursor:pointer;border:1px solid var(--ink);background:var(--ink);color:#fff;font-family:inherit}
.pp-btn.accent{background:var(--accent);border-color:var(--accent);color:var(--accent-ink)}
.pp-btn.ghost{background:transparent;color:var(--ink);border-color:#cfccc5;font-weight:500}
.pp-btn.ghost:hover{background:#fff}
.pp-hero{padding:72px 0 40px}
.pp-kicker{font-size:12px;letter-spacing:.14em;text-transform:uppercase;color:var(--muted)}
.pp-h1{font-size:clamp(38px,6vw,68px);line-height:1.04;font-weight:300;letter-spacing:-.025em;margin:18px 0 0;max-width:15em}
.pp-intro{font-size:19px;color:#2d2d2a;max-width:44em;margin:26px 0 0;white-space:pre-line}
.pp-actions{display:flex;flex-wrap:wrap;gap:10px;margin-top:30px}
.pp-hl{background:linear-gradient(transparent 58%,var(--accent-soft) 58%);padding:0 .08em;margin:0 -.04em;-webkit-box-decoration-break:clone;box-decoration-break:clone}
.pp-photos{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:12px;margin-top:44px}
.pp-photos img{width:100%;aspect-ratio:3/4;object-fit:cover;border-radius:14px;background:var(--accent-soft)}
.pp-stats{display:grid;grid-template-columns:repeat(auto-fit,minmax(190px,1fr));gap:0;margin-top:56px;border-top:1px solid var(--line)}
.pp-stat{padding:22px 24px 6px 0}
.pp-stat b{display:block;overflow-wrap:anywhere;font-size:clamp(28px,4vw,46px);font-weight:300;letter-spacing:-.02em;line-height:1.05}
.pp-stat span{display:block;font-size:14px;margin-top:8px}
.pp-stat small{display:block;font-size:12px;color:var(--muted);margin-top:4px}
.pp-sec{border-top:1px solid var(--line);padding:84px 0}
.pp-grid{display:grid;grid-template-columns:260px 1fr;gap:40px}
.pp-label{display:flex;align-items:baseline;gap:10px;font-size:12px;letter-spacing:.12em;text-transform:uppercase;color:var(--muted);padding-top:14px}
.pp-num{font-family:Georgia,"Times New Roman",serif;font-style:italic;font-size:20px;letter-spacing:0;color:var(--accent)}
.pp-h2{font-size:clamp(30px,4.4vw,50px);line-height:1.08;font-weight:300;letter-spacing:-.02em;margin:0;max-width:16em}
.pp-body{font-size:18px;color:#2d2d2a;max-width:40em;margin:22px 0 0;white-space:pre-line}
.pp-cols{display:grid;grid-template-columns:1fr 330px;gap:44px;margin-top:44px;align-items:start}
.pp-cols.single{grid-template-columns:1fr}
.pp-rows{list-style:none;margin:0;padding:0;border-top:1px solid var(--line)}
.pp-rows li{display:grid;grid-template-columns:44px 1fr;gap:6px;padding:22px 0;border-bottom:1px solid var(--line)}
.pp-rows .pp-num{padding-top:1px}
.pp-lead{font-weight:600;font-size:16px;display:block}
.pp-rest{display:block;font-size:15.5px;color:#34342f;margin-top:6px;white-space:pre-line}
.pp-chips{display:flex;flex-wrap:wrap;gap:10px;list-style:none;margin:0;padding:0}
.pp-chips li{border:1px solid var(--line);background:#fff;border-radius:999px;padding:8px 16px;font-size:14.5px}
.pp-list{list-style:none;margin:0;padding:0}
.pp-list li{display:grid;grid-template-columns:28px 1fr;gap:4px;padding:14px 0;border-bottom:1px solid var(--line)}
.pp-list li:first-child{border-top:1px solid var(--line)}
.pp-mark{color:var(--accent);font-weight:700}
.pp-aside{background:#0c0c0b;color:#fff;border-radius:10px;padding:26px}
.pp-aside h3{margin:0 0 16px;font-size:12px;letter-spacing:.12em;text-transform:uppercase;color:var(--accent-on-dark)}
.pp-aside ul{list-style:none;margin:0;padding:0}
.pp-aside li{position:relative;padding:0 0 12px 20px;font-size:14.5px;line-height:1.5}
.pp-aside li::before{content:"";position:absolute;left:0;top:8px;width:6px;height:6px;border-radius:50%;background:var(--accent-on-dark)}
.pp-note{font-size:12.5px;color:var(--muted);margin-top:22px}
.pp-cta{background:#0c0c0b;color:#fff;padding:96px 0}
.pp-cta .pp-h2{color:#fff}
.pp-cta .pp-hl{background:linear-gradient(transparent 58%,var(--accent-soft-dark) 58%)}
.pp-cta .pp-body{color:#d6d4cf}
.pp-who{display:flex;align-items:center;gap:14px;margin-top:40px;font-size:14px;color:#d6d4cf}
.pp-avatar{width:44px;height:44px;border-radius:50%;background:var(--accent);color:var(--accent-ink);display:flex;align-items:center;justify-content:center;font-weight:700}
.pp-who b{display:block;color:#fff}
.pp-foot{padding:28px 0 48px;font-size:12.5px;color:var(--muted)}
@media (max-width:860px){.pp-grid{grid-template-columns:1fr;gap:10px}.pp-cols{grid-template-columns:1fr;gap:28px}.pp-sec{padding:56px 0}.pp-nav{display:none}.pp-hero{padding:44px 0 24px}}
@media print{.pp-top,.pp-actions,.no-print{display:none!important}.pp{background:#fff}.pp-sec,.pp-aside,.pp-stat{break-inside:avoid}.pp-cta,.pp-aside{-webkit-print-color-adjust:exact;print-color-adjust:exact}@page{margin:14mm}}
`;
