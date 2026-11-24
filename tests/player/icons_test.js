#!/usr/bin/env node
/* Player — drawn icons instead of emoji under the input (lot 1, the owner's review of 22 Nov.: « the icons are not clear »; emoji are drawn by
   the visitor's system — on Windows the arrows of « Export » and « Resume » could not be told apart and « Start over » was white on light
   blue). The owner, 22 Nov. 16:44: « the new icons at the bottom are very good; put back the ones at the top »: the header (Home, Open a
   .cof, Settings, Integrate as a memory, the theme) keeps the emoji of E34; Send and the fold / handle chevrons keep the drawn ones;
   « Illustrate » is a little wider than its neighbours (4 px more padding each side, a few more on a phone).
   - every button icon is an inline SVG (`<use>` of a symbol of the page's own sprite, no file, no font), hidden from screen readers, with no
     emoji left in an icon;
   - one style: each symbol but « Illustrate » is the same light grey rounded chip with a dark grey symbol; « Illustrate » is coloured (blue
     sky, yellow sun, green hills);
   - the chip is the same in the light and the dark theme (its pixels inside the chip are identical on both);
   - « Export » (arrow up out of a line) and « Resume » (arrow down onto a line) differ at the button's real size; the theme button and Send /
     Stop change their drawn icon.
   Usage: node tests/player/icons_test.js [repo-root]. Exit code 1 on any failure. */
"use strict";
const fs = require("fs"), path = require("path"), http = require("http");
const { chromium } = require("playwright");
const ROOT = path.resolve(process.argv[2] || path.join(__dirname, "..", ".."));
let ok = true;
const check = (cond, msg) => { console.log((cond ? "ok   " : "FAIL ") + msg); ok = ok && !!cond; };
const mime = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".json": "application/json", ".svg": "image/svg+xml", ".png": "image/png" };
const server = http.createServer((q, s) => { let f = path.join(ROOT, decodeURIComponent(q.url.split("?")[0])); if (!f.startsWith(ROOT)) { s.writeHead(403); return s.end(); } try { if (fs.statSync(f).isDirectory()) f = path.join(f, "index.html"); s.writeHead(200, { "content-type": mime[path.extname(f)] || "application/octet-stream" }); s.end(fs.readFileSync(f)); } catch (e) { s.writeHead(404); s.end(); } });
const HEAD = { btnHome: "🏠", btnOpen: "📂", btnSettings: "⚙", btnLived: "🕰️" };   // the header: emoji, as before b563496 (18fabf3)
const WANT = { btnIllustrate: "illustrate", btnExport: "export", btnResume: "resume", btnRestart: "restart", btnFold: "fold", sideHandle: "unfold" };
const EMOJI = /[\u{1F300}-\u{1FAFF}☀-➿←-⇿■-◿]/u;

(async () => {
  await new Promise(r => server.listen(0, r)); const BASE = `http://localhost:${server.address().port}/`;
  const browser = await chromium.launch(); const errors = [];
  const open = async (scheme, width = 1400, height = 900) => {
    const ctx = await browser.newContext({ viewport: { width, height }, colorScheme: scheme, locale: "en-US", deviceScaleFactor: 2 }); await ctx.route(/^https?:\/\/(?!localhost)/, rt => rt.abort());
    const p = await ctx.newPage(); p.on("pageerror", e => errors.push(e.message)); p.on("dialog", d => d.accept().catch(() => {}));
    await p.goto(BASE + "player/?lang=en"); await p.waitForTimeout(300);
    await p.click("#landExample"); await p.waitForSelector("#dlgSetup.on", { timeout: 15000 }); await p.click("#btnSuDemo"); await p.waitForTimeout(800);
    await p.fill("#inp", "Hello Clara."); await p.click("#btnSend"); await p.waitForFunction(() => !window.__player.P.busy, null, { timeout: 30000 }); await p.waitForTimeout(300);   // the buttons enabled (not dimmed)
    return { ctx, p };
  };
  const { ctx, p } = await open("dark");
  const info = await p.evaluate(([want, HEAD]) => {
    const out = {};
    for (const [id, name] of Object.entries(want)) { const b = document.getElementById(id); const ic = b && b.querySelector("[aria-hidden=true]"); const u = ic && ic.querySelector("svg use");
      out[id] = { href: u ? u.getAttribute("href") : null, text: ic ? ic.textContent.trim() : null, symbol: !!(u && document.querySelector(u.getAttribute("href"))) }; }
    const th = document.querySelector("#btnTheme [aria-hidden=true] use");
    const sym = id => document.getElementById("ico-" + id);
    const style = [...document.querySelectorAll("symbol[id^=ico-]")].map(s => ({ id: s.id, chip: !!s.querySelector(":scope > use[href='#ico-chip']"), strokes: [...new Set([...s.querySelectorAll("[stroke]")].map(e => e.getAttribute("stroke")))],
      fills: [...new Set([...s.querySelectorAll("[fill]")].map(e => e.getAttribute("fill")).filter(f => f !== "none"))], vb: s.getAttribute("viewBox") }));
    const head = Object.fromEntries(Object.keys(HEAD).map(id => { const b = document.getElementById(id); const ic = b && b.querySelector(".ic[aria-hidden=true]"); return [id, ic ? [ic.textContent, !!ic.querySelector("svg")] : null]; }));
    const thIc = document.querySelector("#btnTheme .ic[aria-hidden=true]");
    const pad = id => { const b = document.getElementById(id); const c = getComputedStyle(b); return [parseFloat(c.paddingLeft), parseFloat(c.paddingRight), b.getBoundingClientRect().height]; };
    return { head, thIc: thIc ? [thIc.textContent, !!thIc.querySelector("svg")] : null, pads: { ill: pad("btnIllustrate"), ex: pad("btnExport") }, out, theme: th ? th.getAttribute("href") : null, style, chip: (document.querySelector("#ico-chip rect") || {}).outerHTML || "", files: [...document.querySelectorAll("button img, button [src]")].length };
  }, [WANT, HEAD]);
  for (const [id, name] of Object.entries(WANT)) { const o = info.out[id];
    check(o.href === "#ico-" + name && o.symbol && o.text === "" && !EMOJI.test(o.text || ""), `${id}: the drawn icon « ${name} » (${o.href}), hidden from screen readers, no emoji`); }
  for (const [id, e] of Object.entries(HEAD)) check(info.head[id] && info.head[id][0] === e && !info.head[id][1], `${id}: the header keeps its emoji « ${e} » (no drawn icon)`);
  check(info.theme === null && info.thIc && info.thIc[0] === "☀️" && !info.thIc[1] && info.files === 0, "the theme button keeps its emoji (dark theme: « ☀️ Light »); no picture file in a button " + JSON.stringify(info.thIc));
  check(info.pads.ill[0] === info.pads.ex[0] + 4 && info.pads.ill[1] === info.pads.ex[1] + 4 && info.pads.ill[2] === info.pads.ex[2], "« Illustrate »: 4 px more padding each side than its neighbours, same height " + JSON.stringify(info.pads));
  const grey = info.style.filter(s => s.id !== "ico-illustrate");
  check(grey.length >= 5 && grey.every(s => s.chip && s.vb === "0 0 24 24" && s.strokes.every(c => c === "#353d3b") && s.fills.every(c => c === "#353d3b" || c === "#e3e8e6")), "one style: every symbol but « Illustrate » (send and stop gone, owner 23 Nov.) sits on the same grey chip, drawn in the same dark grey (" + grey.map(s => s.id.slice(4)).join(", ") + ")");
  check(/rx="6"/.test(info.chip) && /fill="#e3e8e6"/.test(info.chip), "the chip: a light grey rounded square (" + info.chip + ")");
  { const il = info.style.find(s => s.id === "ico-illustrate"); check(il && !il.chip && il.fills.length >= 4, "« Illustrate » is the coloured one: " + (il ? il.fills.join(" ") : "missing")); }

  // the pixels: Export ≠ Resume at the button's size; the chip identical in both themes
  const px = async (page, sel) => { const b = await page.$(sel); return await b.screenshot(); };
  const { PNG } = (() => { try { return require("pngjs"); } catch (e) { return {}; } })();
  const decode = async (page, buf) => page.evaluate(async b64 => { const img = new Image(); img.src = "data:image/png;base64," + b64; await img.decode(); const c = document.createElement("canvas"); c.width = img.width; c.height = img.height; const x = c.getContext("2d"); x.drawImage(img, 0, 0); return { w: c.width, h: c.height, d: Array.from(x.getImageData(0, 0, c.width, c.height).data) }; }, buf.toString("base64"));
  const exB = await px(p, "#btnExport .ico"), reB = await px(p, "#btnResume .ico"); if (process.env.ICO_DUMP) { fs.writeFileSync(process.env.ICO_DUMP + "-ex.png", exB); fs.writeFileSync(process.env.ICO_DUMP + "-re.png", reB); }
  const ex = await decode(p, exB), re = await decode(p, reB);
  let diff = 0; for (let i = 0; i < ex.d.length; i += 4) if (Math.abs(ex.d[i] - re.d[i]) > 60) diff++;
  // the height of the arrowhead: the mean height of the dark-grey pixels off the stem, above the base line (0 = top, 1 = bottom)
  const head = img => { let n = 0, sy = 0; for (let y = Math.round(img.h * 0.12); y < img.h * 0.7; y++) for (let x = Math.round(img.w * 0.15); x < img.w * 0.85; x++) { const k = (y * img.w + x) * 4; if (img.d[k] + img.d[k + 1] + img.d[k + 2] < 300 && Math.abs(x - img.w / 2) > img.w * 0.1) { n++; sy += y / img.h; } } return n ? sy / n : 1; };   // inside the chip only
  check(ex.w <= 44 && diff > ex.w * ex.h * 0.08, `Export and Resume differ at the button's size (${ex.w / 2}×${ex.h / 2} CSS px, ${diff} of ${ex.w * ex.h} pixels differ)`);
  check(head(ex) < 0.42 && head(re) > 0.45, `Export's arrowhead is high (up, out: ${head(ex).toFixed(2)}), Resume's low (down, in: ${head(re).toFixed(2)})`);
  const inner = img => { const o = []; for (let y = Math.round(img.h * 0.25); y < img.h * 0.75; y++) for (let x = Math.round(img.w * 0.25); x < img.w * 0.75; x++) { const i = (y * img.w + x) * 4; o.push(img.d[i], img.d[i + 1], img.d[i + 2]); } return o; };
  const L = await open("light");
  for (const id of ["btnExport", "btnResume", "btnRestart"]) {
    const a = inner(await decode(p, await px(p, `#${id} .ico`))), b = inner(await decode(L.p, await px(L.p, `#${id} .ico`)));
    let d = 0; for (let i = 0; i < a.length; i++) d += Math.abs(a[i] - b[i]); d = d / a.length;   // mean difference (a sub-pixel shift of the button moves the edges a little)
    check(d <= 8, `${id}: the same chip and symbol in the dark and the light theme (mean difference ${d.toFixed(1)} of 255 inside the chip)`);
  }
  check(await L.p.evaluate(() => { const i = document.querySelector("#btnTheme .ic[aria-hidden=true]"); return i && i.textContent === "🌙" && !i.querySelector("svg"); }), "light theme: the theme button keeps its emoji (« 🌙 Dark »)");
  check(await L.p.evaluate(() => !document.querySelector("#ico-home,#ico-open,#ico-settings,#ico-memory,#ico-light,#ico-dark")), "the unused header symbols are gone from the sprite");
  // Send ⇄ Stop
  await p.evaluate(() => { window.__player.P.busy = true; window.__player.P.abort = new AbortController(); window.__player.updateButtons && window.__player.updateButtons(); });
  /* owner's test of 23 Nov. (P1): « Send » and « Stop » show their word only — no drawn icon — and keep their accessible name */
  const sendNow = () => p.evaluate(() => { const b = document.getElementById("btnSend"); return { svg: !!b.querySelector("svg, .ic"), text: b.textContent.trim() }; });
  const stopS = await sendNow(); await p.evaluate(() => { window.__player.P.busy = false; window.__player.P.abort = null; window.__player.updateButtons && window.__player.updateButtons(); }); const sendS = await sendNow();
  check(!stopS.svg && stopS.text === "Stop" && !sendS.svg && sendS.text === "Send" && await p.getByRole("button", { name: "Send", exact: true }).count() === 1, "Send / Stop: the word only, no icon, in both states; the accessible name kept " + JSON.stringify([stopS, sendS]));
  check(await p.evaluate(() => !document.querySelector("#ico-send,#ico-stop")), "the send and stop symbols are gone from the sprite");
  /* owner's test of 23 Nov. (P1): « Transparent | Immersive », two symmetric segments; the « ? » its own round button just to the right; the
     selected segment in the header's « Integrate as a memory » green, readable — dark and light */
  /* owner, 23 Nov. (correction): the disabled « Intégrer en souvenir » green in dark (#16302b, text #b9d9d0), a pale mint in light (#bfeee2, text #0f4f44) */
  const WANTBG = { dark: "rgb(22, 48, 43)", light: "rgb(191, 238, 226)" }, WANTINK = { dark: "rgb(185, 217, 208)", light: "rgb(15, 79, 68)" };
  for (const [S_, scheme] of [[{ p }, "dark"], [L, "light"]]) { const q = S_.p;
    for (const mode of ["transparent", "immersive"]) { await q.click(`#modeSeg [data-mode=${mode}]`); await q.waitForTimeout(150);
      const g = await q.evaluate(() => { const seg = document.getElementById("modeSeg"), B = [...seg.querySelectorAll("[data-mode]")], info = document.getElementById("modeInfo"), lived = document.getElementById("btnLived");
        const cs = e => getComputedStyle(e), r = e => e.getBoundingClientRect(), on = B.find(b => b.getAttribute("aria-checked") === "true");
        const lum = c => { const m = c.match(/[\d.]+/g).slice(0, 3).map(Number).map(v => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }); return 0.2126 * m[0] + 0.7152 * m[1] + 0.0722 * m[2]; };
        const ratio = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
        return { w: B.map(b => Math.round(r(b).width)), pad: B.map(b => cs(b).paddingLeft + "/" + cs(b).paddingRight), rad: [cs(B[0]).borderTopLeftRadius, cs(B[1]).borderTopRightRadius], inSeg: seg.contains(info),
          infoRight: Math.round(r(info).left - r(seg).right), round: cs(info).borderRadius, infoW: Math.round(r(info).width), infoH: Math.round(r(info).height), bg: cs(on).backgroundColor, ink: cs(on).color, w8: [cs(on).fontWeight, cs(B.find(b => b !== on)).fontWeight, cs(B.find(b => b !== on)).backgroundColor], contrast: ratio(cs(on).backgroundColor, cs(on).color) }; });
      check(g.w[0] === g.w[1] && g.pad[0] === g.pad[1] && g.rad[0] === g.rad[1] && parseFloat(g.rad[0]) > 100 && !g.inSeg && g.infoRight >= 2 && g.infoRight <= 10 && g.round === "50%" && g.infoW === g.infoH && g.bg === WANTBG[scheme] && g.ink === WANTINK[scheme] && g.w8[0] === "600" && g.w8[1] === "400" && g.w8[2] === "rgba(0, 0, 0, 0)" && g.contrast >= 4.5,
        `${scheme}, ${mode} selected: the two segments have the same width, padding and rounded end; the « ? » round, just to the right, outside the pill; the selected segment a calm green, bold, the other transparent (${g.bg} / ${g.ink}), contrast ${g.contrast.toFixed(1)} ` + JSON.stringify(g)); } }
  { const M = await open("light", 390, 844);   // the phone: the header's emoji buttons keep their height (the drawn icons' line-height:0 flattened them)
    const hs = await M.p.evaluate(() => ["btnHome", "btnOpen", "btnSettings", "btnLived", "btnTheme"].map(id => Math.round(document.getElementById(id).getBoundingClientRect().height)));
    check(hs.every(h => h >= 26), "390 px: the header's emoji buttons are not flattened (heights " + hs.join(", ") + " px)"); await M.ctx.close(); }
  await L.ctx.close(); await ctx.close();
  check(errors.length === 0, "no page error" + (errors.length ? " — " + errors.slice(0, 3).join(" | ") : ""));
  await browser.close(); server.close(); console.log(ok ? "ALL OK" : "SOME CHECKS FAILED"); process.exit(ok ? 0 : 1);
})().catch(e => { console.error(e); process.exit(1); });
