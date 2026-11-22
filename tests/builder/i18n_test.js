#!/usr/bin/env node
/* P28 (lot 1 of 1.2.4): no French sentence on a page in another language.
   1. Static: every string literal passed to t() or tp() in builder/index.html has an entry in each of the five dictionaries
      (I18N.en, de, es, zh, ja — read from the loaded page, so every Object.assign block counts).
   2. Rendered: an en-US browser walks the main screens (welcome screen and its tiles, the random draw and its progress
      screen, the eight steps of the advanced mode with the checks run, Mode simple, the 📖 guide, ⚙ Paramétrage, the
      guided mode) and no visible text, title, placeholder or aria-label looks French (a word list: two French function
      words, or one with a French accent, in a text of more than 12 characters).
   3. The progress screen of an AI generation (asAutoHtml, while it runs) ends with its « Rien n'est téléchargé… » line in
      the page's language, in the six languages.
   Usage: node tests/builder/i18n_test.js [repo-root]. Exit code 1 on any failure. */
const fs = require("fs"), path = require("path"), http = require("http");
const { chromium } = require("playwright");
const ROOT = path.resolve(process.argv[2] || path.join(__dirname, "..", ".."));
let ok = true;
const check = (cond, msg) => { console.log((cond ? "ok   " : "FAIL ") + msg); ok = ok && !!cond; };
const mime = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".json": "application/json", ".svg": "image/svg+xml", ".png": "image/png", ".webp": "image/webp" };
const server = http.createServer((q, s) => { let f = path.join(ROOT, decodeURIComponent(q.url.split("?")[0])); if (!f.startsWith(ROOT)) { s.writeHead(403); return s.end(); } try { if (fs.statSync(f).isDirectory()) f = path.join(f, "index.html"); const b = fs.readFileSync(f); s.writeHead(200, { "content-type": mime[path.extname(f)] || "application/octet-stream" }); s.end(b); } catch (e) { s.writeHead(404); s.end(); } });
// the literal keys of t("…") / tp("…") (template literals without ${…} too)
const src = fs.readFileSync(path.join(ROOT, "builder/index.html"), "utf8");
const keys = new Set(); { const re = /(?<![\w.$])(t|tp)\(\s*("(?:[^"\\\n]|\\.)*"|'(?:[^'\\\n]|\\.)*'|`(?:[^`\\$]|\\.)*`)\s*[,)]/g; let m;
  while ((m = re.exec(src))) { let s = m[2]; try { s = s[0] === "`" ? s.slice(1, -1) : JSON.parse(s[0] === "'" ? '"' + s.slice(1, -1).replace(/"/g, '\\"').replace(/\\'/g, "'") + '"' : s); } catch (e) { continue; } keys.add(s); } }
const FR = /(^|[^\p{L}])(le|la|les|des|du|une|est|sont|vous|votre|vos|pour|avec|dans|sur|pas|aucun|aucune|cette|être|où|qui|que|ou|et|en|au|aux|sans|ici|il|elle|ne|se|ce|son|sa|ses|leur|par|plus|tout|rien)(?=[^\p{L}]|$)/giu;
const isFr = s => { const w = (s.match(FR) || []).length; return s.length > 12 && (w >= 2 || /[éèêàùçœ]/i.test(s) && w >= 1); };
const P28 = { fr: "Rien n'est téléchargé", en: "Nothing is downloaded", de: "Es wird nichts heruntergeladen", es: "No se descarga nada", zh: "不会下载任何内容", ja: "何もダウンロードされません" };

(async () => {
  await new Promise(r => server.listen(0, r)); const BASE = `http://localhost:${server.address().port}/`;
  const browser = await chromium.launch(); const errors = [];
  const ctx = await browser.newContext({ locale: "en-US", viewport: { width: 1400, height: 900 } }); await ctx.route(/^https?:\/\/(?!localhost)/, rt => rt.abort());
  const p = await ctx.newPage(); p.on("dialog", d => d.accept().catch(() => {})); p.on("pageerror", e => errors.push(e.message));
  await p.goto(BASE + "builder/"); await p.waitForTimeout(1200);
  check(await p.evaluate(() => LANG) === "en", "an en-US browser: the builder in English");

  /* 1. static */
  const miss = await p.evaluate(ks => { const out = []; for (const k of ks) { const ls = ["en", "de", "es", "zh", "ja"].filter(l => !(I18N[l] && Object.prototype.hasOwnProperty.call(I18N[l], k))); if (ls.length) out.push(ls.join(",") + " ← " + k.slice(0, 90)); } return out; }, [...keys]);
  check(keys.size > 1000 && miss.length === 0, `static: the ${keys.size} literal strings given to t() / tp() exist in en, de, es, zh, ja` + (miss.length ? " — missing: " + miss.slice(0, 8).join(" | ") : ""));

  /* 2. rendered, in English */
  const found=new Map();let scanned=0;
  check(isFr("Rien n'est téléchargé : le brouillon s'ouvre dans le builder.") && !isFr("Nothing is downloaded: the draft opens in the builder."), "the French detector tells the two apart");
  const grab=async(label,sel)=>{const xs=await p.evaluate(sel=>{const out=[];const roots=[...document.querySelectorAll(sel||"body")];for(const r of roots){const w=document.createTreeWalker(r,NodeFilter.SHOW_TEXT);while(w.nextNode()){const n=w.currentNode;const e=n.parentElement;if(!e||e.closest("script,style,textarea,option"))continue;const cs=getComputedStyle(e);if(e.getClientRects().length===0||cs.visibility==="hidden")continue;const t=n.data.trim();if(t)out.push(t)}for(const e of r.querySelectorAll("[title],[placeholder],[aria-label]"))for(const a of ["title","placeholder","aria-label"]){const v=e.getAttribute(a);if(v&&e.getClientRects().length)out.push("@"+a+": "+v)}}return out},sel);
   scanned+=xs.length;for(const x of xs)if(isFr(x.replace(/^@[\w-]+: /,""))){if(!found.has(x))found.set(x,label)}};
  await grab("welcome start");
  for(const id of ["create"]){await p.evaluate(id=>welcomeGo(id),id);await p.waitForTimeout(300);await grab("welcome "+id)}
  for(const how of ["easy","advanced","guided","source","random","auto"]){const el=await p.$(`#welcome [data-whow=${how}]`);if(!el)continue;await el.click();await p.waitForTimeout(150);await grab("welcome tile "+how)}
  // random progress screen
  if(await p.$("#welcome [data-whow=random]")){await p.click("#welcome [data-whow=random]");await p.click("#welcome [data-wstart]");await p.waitForTimeout(300);await grab("random setup");const sd=await p.$("#welcome [data-arnd=seed]");if(sd){await sd.fill("777");await p.click("#welcome [data-astart]");await p.waitForSelector("#welcome [data-afinish]:not([disabled])",{timeout:30000}).catch(()=>{});await grab("random progress","#welcome")}}
  await p.evaluate(()=>{welcomeClose(true);setMode("advanced")});await p.waitForTimeout(300);
  for(const st of ["identity","elements","memories","psyche","presets","rights","checks","build"]){await p.evaluate(s=>go(s),st);await p.waitForTimeout(400);if(st==="checks"){await p.click("#btnRunChecks").catch(()=>{});await p.waitForTimeout(400)}await grab("step "+st,"header,#nav,section.step.active,footer")}
  await p.evaluate(()=>setMode("easy"));await p.waitForTimeout(300);await grab("simple","header,#easy");
  await p.evaluate(()=>setMode("advanced"));await p.evaluate(()=>guideOpen());await p.waitForTimeout(300);await grab("guide","#guide");
  await p.evaluate(()=>{const g=document.getElementById("guide");if(g)g.remove()});
  await p.evaluate(()=>{openAiSettings()});await p.waitForTimeout(500);await grab("ai settings","#dlg,#aiset,.dlg");
  await p.keyboard.press("Escape");
  await p.evaluate(()=>{openGuided()});await p.waitForTimeout(500);await grab("guided","#welcome");
  
  check(scanned > 400, "rendered: " + scanned + " visible texts and attributes scanned");
  check(found.size === 0, "rendered: no French text on the main screens in English" + (found.size ? " — " + [...found].slice(0, 10).map(([x, l]) => l + ": " + x.slice(0, 100)).join(" | ") : ""));

  /* 3. the progress screen of an AI generation, while it runs, in the six languages */
  for (const l of ["fr", "en", "de", "es", "zh", "ja"]) {
    const tx = await p.evaluate(l => { setLang(l); const save = { phase: AS.phase, busy: AS.busy }; AS.phase = "run"; AS.busy = true; const d = document.createElement("div"); d.innerHTML = asAutoHtml(); Object.assign(AS, save); return d.querySelector(".hint:last-of-type") ? d.innerText : d.innerText; }, l);
    check(tx.includes(P28[l]) && (l === "fr" || !tx.includes(P28.fr)), `progress screen (${l}): « ${P28[l]}… »`);
  }
  check(errors.length === 0, "no page error " + errors.join(" | "));
  await browser.close(); server.close(); process.exit(ok ? 0 : 1);
})().catch(e => { console.error(e); process.exit(1); });
