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

/**
 * The "motion" look: a dark stage with a 3D hero (a turning cube and rings in the
 * page's colour), cards that lean towards the pointer and sections that rise into
 * view. Pure CSS plus the small ProposalMotion script; with reduced motion, or no
 * script, everything simply shows.
 */
/**
 * The "motion" look: a dark stage with a 3D hero (a turning cube and rings in the
 * page's colour), cards that lean towards the pointer and sections that rise into
 * view. Pure CSS plus the small ProposalMotion script; with reduced motion, or no
 * script, everything simply shows.
 */
export const MOTION_CSS = `
.pp.m3d{--ink:#f2f3f8;--muted:#9aa0b6;--line:rgba(255,255,255,.1);--bg:#06070c;--glass:rgba(255,255,255,.055);scroll-behavior:smooth;background:radial-gradient(1200px 700px at 78% -8%,var(--accent-soft-dark),transparent 60%),radial-gradient(900px 600px at 0% 40%,var(--accent-soft),transparent 60%),var(--bg);color:var(--ink);min-height:100vh;overflow-x:clip}
html:has(.pp.m3d){scroll-behavior:smooth}
.m3d [id]{scroll-margin-top:90px}

/* header: a floating glass bar with a reading-progress line and a lit current section */
.m3d .pp-top{position:sticky;top:12px;z-index:20;width:min(1120px,calc(100% - 24px));margin:12px auto 0;background:rgba(10,11,18,.66);backdrop-filter:blur(18px) saturate(1.5);border:1px solid var(--line);border-radius:999px;box-shadow:0 18px 50px -20px rgba(0,0,0,.8);overflow:hidden}
.m3d .pp-top .pp-wrap{max-width:none;padding:0 10px 0 14px;height:58px;gap:14px}
.m3d .pp-progress{position:absolute;left:0;top:0;height:3px;width:calc(var(--sp,0) * 100%);background:linear-gradient(90deg,var(--accent),var(--accent-on-dark));box-shadow:0 0 14px var(--accent)}
.m3d .pp-brand img{background:#fff;border-radius:10px;padding:3px 8px;height:36px}
.m3d .pp-nav{gap:4px;margin-left:6px}
.m3d .pp-nav a{padding:7px 12px;border-radius:999px;transition:background .25s,color .25s}
.m3d .pp-nav a:hover{background:rgba(255,255,255,.07);color:var(--ink)}
.m3d .pp-nav a.on{background:var(--accent-soft);color:#fff;box-shadow:0 0 0 1px var(--accent-soft-dark) inset}
.m3d .pp-btn{background:#fff;border-color:#fff;color:#06070c;transition:transform .25s,box-shadow .25s}
.m3d .pp-btn.accent{background:var(--accent);border-color:var(--accent);color:var(--accent-ink);box-shadow:0 10px 30px -10px var(--accent)}
.m3d .pp-btn:hover{transform:translateY(-2px) scale(1.03)}
.m3d .pp-btn.ghost{background:transparent;color:var(--ink);border-color:rgba(255,255,255,.28)}
.m3d .pp-btn.ghost:hover{background:rgba(255,255,255,.08)}

/* hero */
.m3d .pp-hero{position:relative;padding:96px 0 56px;perspective:1200px}
.m3d .pp-hero>*:not(.pp-scene){position:relative;z-index:1}
.m3d .pp-h1{font-weight:600;letter-spacing:-.035em;max-width:13em;background:linear-gradient(180deg,#fff 30%,#aab0c8);-webkit-background-clip:text;background-clip:text;color:transparent}
.m3d .pp-h1 .pp-hl{background:linear-gradient(100deg,var(--accent-on-dark),#fff);-webkit-background-clip:text;background-clip:text;color:transparent;padding:0;margin:0}
.m3d .pp-intro,.m3d .pp-body{color:#c3c7d8}
.m3d .pp-kicker{color:var(--accent-on-dark)}
.m3d .pp-h2{font-weight:600;letter-spacing:-.03em}
.m3d .pp-h2 .pp-hl{background:none;color:var(--accent-on-dark);padding:0;margin:0}

/* cards: one transform for slide-in and lean, so they never fight */
.m3d [data-reveal],.m3d .pp-tilt{transform:perspective(900px) translate3d(var(--tx,0px),var(--ty,0px),0) scale(var(--sc,1)) rotateX(var(--rx,0deg)) rotateY(var(--ry,0deg));will-change:transform}
.m3d .pp-tilt{transition:transform .25s ease-out,box-shadow .25s,border-color .25s}
.m3d .pp-tilt:hover{box-shadow:0 24px 50px -24px var(--accent);border-color:var(--accent-soft-dark)}
.m3d.js [data-reveal]:not(.in){opacity:0;--ty:44px}
.m3d.js [data-reveal][data-from=left]:not(.in){--tx:-110px;--ty:0px;--ry:14deg}
.m3d.js [data-reveal][data-from=right]:not(.in){--tx:110px;--ty:0px;--ry:-14deg}
.m3d.js [data-reveal][data-from=zoom]:not(.in){--ty:0px;--sc:.86}
.m3d.js [data-reveal]{transition:opacity .85s cubic-bezier(.2,.7,.2,1),transform .85s cubic-bezier(.2,.7,.2,1),box-shadow .25s,border-color .25s;transition-delay:var(--d,0ms)}
.m3d.js [data-reveal].in{opacity:1}

/* sections: a big outlined number, cards in a grid, a soft glow behind each */
.m3d .pp-sec{position:relative;border-top:1px solid var(--line);padding:96px 0}
.m3d .pp-sec::before{content:"";position:absolute;width:480px;height:480px;border-radius:50%;background:radial-gradient(circle,var(--accent-soft),transparent 68%);pointer-events:none;top:40px;left:-160px;opacity:.7}
.m3d .pp-sec:nth-of-type(even)::before{left:auto;right:-160px}
.m3d .pp-sec:nth-of-type(even){background:linear-gradient(180deg,rgba(255,255,255,.025),transparent)}
.m3d .pp-sec .pp-wrap{position:relative}
.m3d .pp-grid{grid-template-columns:minmax(160px,300px) 1fr;align-items:end}
.m3d .pp-label{flex-direction:column;align-items:flex-start;gap:4px;padding-top:0}
.m3d .pp-num{font-family:ui-sans-serif,system-ui,sans-serif;font-style:normal;font-weight:700;font-size:clamp(72px,10vw,128px);line-height:.9;letter-spacing:-.04em;background:linear-gradient(180deg,var(--accent-on-dark),transparent 95%);-webkit-background-clip:text;background-clip:text;color:transparent;opacity:.9}
.m3d .pp-rows .pp-num,.m3d .pp-list .pp-mark{font-size:13px;line-height:1;color:var(--accent-on-dark);-webkit-text-fill-color:var(--accent-on-dark);background:none;opacity:1;letter-spacing:.06em}
.m3d .pp-stats{border-top:0;gap:16px}
.m3d .pp-stat,.m3d .pp-rows li,.m3d .pp-list li,.m3d .pp-chips li{background:var(--glass);border:1px solid var(--line);border-radius:18px;backdrop-filter:blur(6px)}
.m3d .pp-stat{padding:24px 22px 18px}
.m3d .pp-stat b{font-weight:600;background:linear-gradient(120deg,#fff,var(--accent-on-dark));-webkit-background-clip:text;background-clip:text;color:transparent}
.m3d .pp-rows,.m3d .pp-list{border-top:0;display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,290px),1fr));gap:16px}
.m3d .pp-cols{grid-template-columns:1fr 340px;gap:24px}
.m3d .pp-cols.single{grid-template-columns:1fr}
.m3d .pp-rows li,.m3d .pp-list li{padding:22px 24px;border-bottom:1px solid var(--line);grid-template-columns:1fr;gap:10px;align-content:start}
.m3d .pp-list li{grid-template-columns:26px 1fr}
.m3d .pp-list li:first-child{border-top:1px solid var(--line)}
.m3d .pp-rest{color:#b9bed1}
.m3d .pp-chips li{color:var(--ink);padding:9px 18px;border-radius:999px}
.m3d .pp-aside{background:linear-gradient(160deg,var(--accent-soft-dark),rgba(255,255,255,.04));border:1px solid var(--line);border-radius:22px;position:sticky;top:96px}
.m3d .pp-note{color:var(--muted)}
.m3d .pp-photos{perspective:1000px;gap:16px}
.m3d .pp-photos figure{margin:0}
.m3d .pp-photos img{border-radius:18px;box-shadow:0 30px 60px -25px rgba(0,0,0,.8),0 0 0 1px var(--line)}

/* closing block: one glowing centred card */
.m3d .pp-cta{background:radial-gradient(900px 500px at 50% 120%,var(--accent-soft-dark),transparent 70%),#04050a;border-top:1px solid var(--line);padding:110px 0;text-align:center}
.m3d .pp-cta .pp-grid{grid-template-columns:1fr;justify-items:center;gap:0}
.m3d .pp-cta .pp-label{display:none}
.m3d .pp-cta .pp-h2{margin:0 auto;max-width:15em}
.m3d .pp-cta .pp-body{margin:22px auto 0}
.m3d .pp-cta .pp-actions{justify-content:center}
.m3d .pp-cta .pp-btn.accent{animation:ppPulse 2.6s ease-in-out infinite}
.m3d .pp-who{justify-content:center;text-align:left}
@keyframes ppPulse{0%,100%{box-shadow:0 10px 30px -10px var(--accent)}50%{box-shadow:0 10px 50px 0 var(--accent)}}

/* footer */
.m3d .pp-foot3d{position:relative;overflow:hidden;border-top:1px solid var(--line);padding:64px 0 34px;background:#04050a}
.m3d .pp-ghost{position:absolute;left:50%;bottom:-.22em;transform:translateX(-50%);font-size:clamp(70px,17vw,230px);font-weight:800;letter-spacing:-.05em;white-space:nowrap;color:transparent;-webkit-text-stroke:1px rgba(255,255,255,.08);pointer-events:none;user-select:none}
.m3d .pp-foot-grid{position:relative;display:grid;grid-template-columns:1.4fr 1fr 1fr;gap:40px}
.m3d .pp-foot-brand img{height:40px;max-width:180px;object-fit:contain;background:#fff;border-radius:10px;padding:4px 10px;margin-bottom:16px}
.m3d .pp-foot-brand p,.m3d .pp-foot3d p{margin:0 0 8px;font-size:13.5px;color:var(--muted);max-width:30em}
.m3d .pp-foot3d h4{margin:0 0 14px;font-size:12px;letter-spacing:.12em;text-transform:uppercase;color:var(--accent-on-dark)}
.m3d .pp-foot3d nav a,.m3d .pp-foot3d .pp-foot-grid>div a{display:block;font-size:14px;color:#c3c7d8;text-decoration:none;padding:4px 0;transition:color .2s,transform .2s}
.m3d .pp-foot3d a:hover{color:#fff;transform:translateX(4px)}
.m3d .pp-up{margin-top:14px;color:var(--accent-on-dark)!important}
.m3d .pp-foot-line{position:relative;margin-top:44px!important;padding-top:18px;border-top:1px solid var(--line);font-size:12.5px!important}

/* 3D hero scene */
.m3d .pp-scene{position:absolute;right:-110px;top:60px;width:min(40vw,440px);height:520px;z-index:0;pointer-events:none;transform:translateY(calc(var(--sy,0) * -.18px));opacity:.95}
.m3d .pp-stage{position:absolute;inset:0;transform-style:preserve-3d;transform:rotateY(calc(var(--mx,0) * 16deg)) rotateX(calc(var(--my,0) * -12deg));transition:transform .2s ease-out;perspective:900px}
.m3d .pp-cube{position:absolute;left:50%;top:50%;width:170px;height:170px;margin:-85px 0 0 -85px;transform-style:preserve-3d;animation:ppSpin 22s linear infinite}
.m3d .pp-cube i{position:absolute;inset:0;border:1.5px solid var(--accent-on-dark);background:linear-gradient(135deg,var(--accent-soft-dark),transparent 70%);box-shadow:0 0 40px -6px var(--accent) inset,0 0 24px -8px var(--accent)}
.m3d .pp-cube i:nth-child(1){transform:translateZ(85px)}
.m3d .pp-cube i:nth-child(2){transform:rotateY(180deg) translateZ(85px)}
.m3d .pp-cube i:nth-child(3){transform:rotateY(90deg) translateZ(85px)}
.m3d .pp-cube i:nth-child(4){transform:rotateY(-90deg) translateZ(85px)}
.m3d .pp-cube i:nth-child(5){transform:rotateX(90deg) translateZ(85px)}
.m3d .pp-cube i:nth-child(6){transform:rotateX(-90deg) translateZ(85px)}
.m3d .pp-ring{position:absolute;left:50%;top:50%;border-radius:50%;border:1.5px solid var(--accent-soft-dark);transform-style:preserve-3d}
.m3d .pp-ring.r1{width:360px;height:360px;margin:-180px 0 0 -180px;animation:ppRing1 16s linear infinite}
.m3d .pp-ring.r2{width:470px;height:470px;margin:-235px 0 0 -235px;border-color:var(--line);animation:ppRing2 26s linear infinite}
.m3d .pp-orb{position:absolute;left:12%;top:62%;width:74px;height:74px;border-radius:50%;background:radial-gradient(circle at 32% 28%,#fff,var(--accent) 45%,#000 120%);box-shadow:0 20px 50px -10px var(--accent);animation:ppFloat 7s ease-in-out infinite}
@keyframes ppSpin{from{transform:rotateX(-24deg) rotateY(0)}to{transform:rotateX(-24deg) rotateY(360deg)}}
@keyframes ppRing1{from{transform:rotateX(72deg) rotateZ(0)}to{transform:rotateX(72deg) rotateZ(360deg)}}
@keyframes ppRing2{from{transform:rotateX(62deg) rotateY(14deg) rotateZ(360deg)}to{transform:rotateX(62deg) rotateY(14deg) rotateZ(0)}}
@keyframes ppFloat{0%,100%{transform:translateY(0)}50%{transform:translateY(-26px)}}

/* phones and tablets */
@media (max-width:980px){.m3d .pp-cols{grid-template-columns:1fr}.m3d .pp-aside{position:static}.m3d .pp-foot-grid{grid-template-columns:1fr 1fr}.m3d .pp-foot-brand{grid-column:1/-1}}
@media (max-width:860px){
  .m3d .pp-top{border-radius:26px;top:8px;width:calc(100% - 16px)}
  .m3d .pp-top .pp-wrap{height:auto;flex-wrap:wrap;padding:10px 12px;row-gap:6px}
  .m3d .pp-brand{flex:1}
  .m3d .pp-nav{display:flex;order:3;width:100%;margin:0;padding-bottom:2px}
  .m3d .pp-top .pp-btn{padding:8px 14px;font-size:13px}
  .m3d .pp-scene{opacity:.3;width:84vw;right:-24vw;top:30px}
  .m3d .pp-hero{padding:56px 0 32px}
  .m3d .pp-sec{padding:64px 0}
  .m3d .pp-grid{grid-template-columns:1fr;gap:8px}
  .m3d .pp-num{font-size:72px}
  .m3d.js [data-reveal][data-from=left]:not(.in){--tx:-48px}
  .m3d.js [data-reveal][data-from=right]:not(.in){--tx:48px}
  .m3d .pp-cta{padding:72px 0}
}
@media (max-width:520px){.m3d .pp-wrap{padding:0 18px}.m3d .pp-foot-grid{grid-template-columns:1fr;gap:28px}.m3d .pp-photos{grid-template-columns:1fr 1fr}.m3d .pp-stats{grid-template-columns:1fr 1fr}}
@media (prefers-reduced-motion:reduce){.m3d .pp-cube,.m3d .pp-ring,.m3d .pp-orb,.m3d .pp-btn{animation:none}.m3d [data-reveal],.m3d .pp-tilt{transform:none!important}.m3d [data-reveal]{opacity:1!important}}
@media print{.m3d [data-reveal]{opacity:1!important;transform:none!important}.pp.m3d{background:#06070c;-webkit-print-color-adjust:exact;print-color-adjust:exact}.pp-scene{display:none}.m3d .pp-top{position:static}}
`;
