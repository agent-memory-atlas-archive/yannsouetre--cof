#!/usr/bin/env node
/* Builder (COF 1.2.3) — the welcome window (maquette accueil-builder, decided by Yann on 12 November) and the renamed modes.
   Shown at every opening; focus on « Vide », Tab kept inside, Escape and × close it as « Vide » in the current mode, Enter on
   « Vide » too; the mode switch (simple / advanced) and the header's refusal window for a file the simple mode cannot show; the
   assisted and automatic doors call openAssistedCreation (phase 2) and say « bientôt »; « Ne plus afficher au démarrage » is
   remembered; ?nowelcome and #nowelcome skip it; the 🏠 header button reopens it; any file opened or imported closes it (the
   open input, a drop on the window, a Character.AI export through the existing import, a PNG card in simple mode); « Vide »
   on a started character asks before starting again; six languages, light and dark, no horizontal scroll at 390 px; the header
   stays on one line at 1440 px; the header button reads « Mode simple / Mode avancé » in the six languages; the old stored mode
   (localStorage cof-mode = easy) still opens the simple mode. Screenshots in <work-dir>/shots.
   Usage: node tests/builder/welcome_test.js [repo-root] [work-dir]. Exit code 1 on any failure. */
const fs = require("fs"), path = require("path"), http = require("http"), { spawnSync } = require("child_process");
const { chromium } = require("playwright");
const ROOT = path.resolve(process.argv[2] || path.join(__dirname, "..", ".."));
const WORK = path.resolve(process.argv[3] || fs.mkdtempSync(path.join(require("os").tmpdir(), "cof-welcome-")));
const FX = path.join(ROOT, "tests", "fixtures", "platform-import");
const SHOTS = path.join(WORK, "shots"); fs.mkdirSync(SHOTS, { recursive: true });
let ok = true;
const check = (cond, msg) => { console.log((cond ? "ok   " : "FAIL ") + msg); ok = ok && !!cond; };
const py = (args, cwd) => spawnSync(process.env.PYTHON || "python3", args, { encoding: "utf8", cwd: cwd || path.join(ROOT, "cli") });
const src = path.join(WORK, "src10"); fs.rmSync(src, { recursive: true, force: true });
fs.cpSync(path.join(ROOT, "spec", "examples", "10-clara-mercier"), src, { recursive: true });   /* cof pack rewrites the folder it packs: never the repo's copy */
const clara = path.join(WORK, "clara.cof");
let r = py(["-m", "cof_cli.cli", "pack", src, "-o", clara]); if (r.status !== 0) throw new Error(r.stdout + r.stderr);

const mime = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".json": "application/json", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png" };
const server = http.createServer((q, s) => { let f = path.join(ROOT, decodeURIComponent(q.url.split("?")[0])); if (!f.startsWith(ROOT)) { s.writeHead(403); return s.end(); } try { if (fs.statSync(f).isDirectory()) f = path.join(f, "index.html"); const b = fs.readFileSync(f); s.writeHead(200, { "content-type": mime[path.extname(f)] || "application/octet-stream" }); s.end(b); } catch (e) { s.writeHead(404); s.end(); } });
const TITLE = { fr: "Bienvenue dans le builder COF", en: "Welcome to the COF builder", de: "Willkommen im COF-Builder", es: "Bienvenido al builder de COF", zh: "欢迎使用 COF builder", ja: "COF Builder へようこそ" };
const MODES = { fr: ["Mode simple", "Mode avancé"], en: ["Simple mode", "Advanced mode"], de: ["Einfacher Modus", "Erweiterter Modus"], es: ["Modo simple", "Modo avanzado"], zh: ["简易模式", "高级模式"], ja: ["シンプルモード", "詳細モード"] };

(async () => {
  await new Promise(r => server.listen(0, r)); const URL = `http://localhost:${server.address().port}/builder/`;
  const browser = await chromium.launch(); const errors = [];
  const open = async (opt = {}) => {
    const ctx = await browser.newContext({ viewport: opt.vp || { width: 1440, height: 900 }, colorScheme: opt.scheme || "light" });
    await ctx.route(/^https?:\/\/(?!localhost)/, rt => rt.abort());
    await ctx.addInitScript(o => { try { if (!sessionStorage.getItem("seeded")) { sessionStorage.setItem("seeded", "1"); localStorage.setItem("cof-lang", o.lang || "fr"); if (o.mode) localStorage.setItem("cof-mode", o.mode); else localStorage.removeItem("cof-mode"); localStorage.removeItem("cof-welcome"); } } catch (e) {} }, opt);
    const page = await ctx.newPage(); page.dialogs = []; page.answer = true;
    page.on("pageerror", e => errors.push(e.message)); page.on("dialog", d => { page.dialogs.push(d.message()); (page.answer ? d.accept() : d.dismiss()).catch(() => {}); });
    await page.goto(URL + (opt.suffix || "")); await page.waitForTimeout(500); return page;
  };
  const on = p => p.evaluate(() => !!document.getElementById("welcome")?.classList.contains("on"));
  const focusIn = p => p.evaluate(() => !!document.activeElement?.closest("#welcome"));

  /* 1. at opening, keyboard */
  let p = await open();
  check(await on(p), "shown at the opening of the builder");
  check(await p.evaluate(() => document.activeElement?.dataset?.wcreate === "empty"), "focus on « Vide » (Enter = the empty form)");
  check(await p.evaluate(() => { const w = document.getElementById("welcome"); return w.getAttribute("role") === "dialog" && w.getAttribute("aria-modal") === "true" && !!document.getElementById(w.getAttribute("aria-labelledby")); }), "role=dialog, aria-modal, labelled by its title");
  let inside = true; for (let i = 0; i < 30; i++) { await p.keyboard.press("Tab"); inside = inside && await focusIn(p); }
  for (let i = 0; i < 8; i++) { await p.keyboard.press("Shift+Tab"); inside = inside && await focusIn(p); }
  check(inside, "Tab and Shift+Tab stay inside the window (focus trap)");
  await p.keyboard.press("Escape");
  check(!(await on(p)) && await p.evaluate(() => MODE === "easy" && document.activeElement?.id === "e_name" && localStorage.getItem("cof-mode") === null), "Escape closes it as « Vide » in the preselected mode (Mode simple when none is stored, 1.2.3), focus on the character's name");
  await p.click("#btnWelcome"); check(await on(p), "the 🏠 header button reopens it");
  await p.keyboard.press("Enter"); check(!(await on(p)), "Enter on « Vide » closes it");
  await p.click("#btnWelcome"); await p.click("#welcome [data-wmode=easy]");
  check(await p.evaluate(() => MODE === "easy" && document.querySelector("#welcome [data-wmode=easy]").getAttribute("aria-pressed") === "true"), "« Mode simple » in the window switches the mode");
  await p.click("#welcome [data-wclose]");
  check(!(await on(p)) && await p.evaluate(() => getComputedStyle(document.getElementById("easy")).display !== "none" && document.activeElement?.id === "btnWelcome"), "× closes it: the simple-mode form, focus back on the 🏠 button that reopened it");
  check(await p.evaluate(() => document.getElementById("btnMode").textContent) === "Mode avancé", "header button reads « Mode avancé » in simple mode");
  await p.click("#btnWelcome"); await p.click("#welcome [data-wcreate=assisted]");
  check(await on(p) && await p.evaluate(() => !!document.querySelector("#welcome .wstep[data-wstep=assist] #aDesc") && typeof openAssistedCreation === "function"), "« Assisté » calls openAssistedCreation: the assisted panel in the window (tests/builder/assist_test.js covers it)");
  await p.click("#welcome [data-aback]");
  check(await p.evaluate(() => document.querySelectorAll("#welcome .soonb").length) >= 4 && await p.evaluate(() => !document.querySelector("#welcome [data-wcreate=assisted] .soonb")), "« bientôt » marks on ChatGPT, Claude, Gemini; « pas dans cette version » on the 1.3 line; none on Assisté / Automatique any more");
  await p.check("#welcome [data-wnever]");
  check(await p.evaluate(() => localStorage.getItem("cof-welcome")) === "off", "« Ne plus afficher au démarrage » stored");
  await p.reload(); await p.waitForTimeout(400);
  check(!(await on(p)) && await p.evaluate(() => MODE) === "easy", "not shown at the next opening; the mode is remembered");
  await p.click("#btnWelcome"); check(await p.isChecked("#welcome [data-wnever]"), "reopened from the header, the box is ticked");
  await p.uncheck("#welcome [data-wnever]"); await p.reload(); await p.waitForTimeout(400);
  check(await on(p), "unticked: shown again at the opening");
  await p.context().close();
  for (const suf of ["?nowelcome", "#nowelcome"]) { p = await open({ suffix: suf }); check(!(await on(p)), `${suf} skips it`); await p.context().close(); }
  p = await open({ mode: "easy" }); await p.keyboard.press("Escape");
  check(await p.evaluate(() => MODE === "easy" && document.getElementById("btnMode").textContent === "Mode avancé"), "a mode stored before 1.2.3 (cof-mode = easy) still opens the simple mode");
  await p.context().close();

  /* 2. the doors */
  p = await open();
  await p.setInputFiles("#fileOpen", clara); await p.waitForFunction(() => S.loadedManifest, null, { timeout: 60000 }); await p.waitForTimeout(500);
  check(!(await on(p)) && await p.evaluate(() => S.loadedManifest.name || S.identities[S.defaultIdentity].name) === "Clara Mercier", "« Ouvrir un .cof »: the existing open path, the window closes");
  p.dialogs.length = 0; await p.click("#btnWelcome"); await p.click("#welcome [data-wmode=easy]"); await p.waitForTimeout(200);
  check(p.dialogs.some(m => /^Ce personnage dépasse ce que le mode simple sait gérer :/.test(m) && /Restez en mode avancé/.test(m)) && await p.evaluate(() => MODE === "advanced" && document.querySelector("#welcome [data-wmode=advanced]").getAttribute("aria-pressed") === "true"), "a file the simple mode cannot show: the existing refusal window, the mode stays advanced");
  p.dialogs.length = 0; p.answer = false; await p.click("#welcome [data-wcreate=empty]"); await p.waitForTimeout(200);
  check(p.dialogs.some(m => /^Commencer un personnage vide \?/.test(m)) && await on(p) && await p.evaluate(() => !!S.loadedManifest), "« Vide » on a started character asks first (declined: nothing lost)");
  p.answer = true; await Promise.all([p.waitForNavigation(), p.click("#welcome [data-wcreate=empty]")]); await p.waitForTimeout(400);
  check(!(await on(p)) && /nowelcome/.test(p.url()) && await p.evaluate(() => !S.loadedManifest && !S.identities[S.defaultIdentity].name), "accepted: an empty character, without the window");
  await p.context().close();
  p = await open();
  const b64 = fs.readFileSync(clara).toString("base64");
  await p.evaluate(b => { const bin = atob(b); const u = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i); const dt = new DataTransfer(); dt.items.add(new File([u], "clara.cof")); document.querySelector("#welcome .wdrop").dispatchEvent(new DragEvent("drop", { dataTransfer: dt, bubbles: true, cancelable: true })); }, b64);
  await p.waitForFunction(() => S.loadedManifest, null, { timeout: 60000 });
  check(!(await on(p)), "a .cof dropped on the window opens through the same path");
  await p.context().close();
  p = await open({ lang: "en" });
  const clickDlgs = async (until, n = 8) => { for (let i = 0; i < n; i++) { if (await until()) return; const has = await p.waitForSelector("#dlg.on .dbtns .primary", { timeout: 8000 }).catch(() => null); if (!has) return; await p.click("#dlg.on .dbtns .primary"); await p.waitForTimeout(300); } };
  await p.setInputFiles("#welcome [data-wcaifile]", [path.join(FX, "caitools-card.json"), path.join(FX, "Wren_Calloway_TavernHistory.zip")]);
  await clickDlgs(() => p.evaluate(() => Object.keys(S.memories || {}).length > 0 && !document.querySelector("#dlg.on")));
  const cai = await p.evaluate(() => ({ on: !!document.getElementById("welcome")?.classList.contains("on"), cards: Object.values(variants("personality")).filter(v => v.kind === "card").length, name: S.identities[S.defaultIdentity].name, mem: Object.keys(S.memories).length, step: S._step, mode: MODE }));
  check(!cai.on && cai.cards === 1 && /Wren/.test(cai.name) && cai.mem > 1 && cai.step === "memories", "« Un export Character.AI »: the card and the conversations through the existing import (" + JSON.stringify(cai) + ")");
  await p.context().close();
  p = await open({ mode: "easy" });
  await p.setInputFiles("#welcome [data-wcardfile]", path.join(FX, "caitools-card.png")); await clickDlgs(() => p.evaluate(() => Object.values(variants("personality")).some(v => v.kind === "card") && !document.querySelector("#dlg.on")));
  check(await p.evaluate(() => MODE === "easy" && Object.values(variants("personality")).some(v => v.kind === "card") && document.querySelectorAll("#e_icons .easy-icon.done").length >= 1), "« Une carte de personnage » (PNG) in simple mode: the simple-mode card import");
  await p.context().close();

  /* 3. six languages, header, layout, screenshots */
  for (const l of Object.keys(TITLE)) {
    p = await open({ lang: l });
    const t = await p.evaluate(() => document.getElementById("wcTitle").textContent);
    const hdr = await p.evaluate(() => document.querySelector("header").offsetHeight);
    const mb = await p.evaluate(() => [document.getElementById("btnMode").textContent, [...document.querySelectorAll("#welcome [data-wmode]")].map(b => b.textContent)]);
    check(t === TITLE[l] && mb[0] === MODES[l][1] && mb[1].join("|") === MODES[l].join("|") && hdr < 70, `${l}: title, « ${MODES[l][0]} / ${MODES[l][1]} » (Mode simple preselected: the header offers « ${MODES[l][1]} »), header on one line at 1440 px (${hdr}px)`);
    await p.context().close();
    p = await open({ lang: l, vp: { width: 390, height: 844 } });
    const sc = await p.evaluate(() => { const b = document.querySelector("#welcome .wbox"); return { page: document.documentElement.scrollWidth, win: document.getElementById("welcome").scrollWidth, box: b.scrollWidth - b.clientWidth, w: innerWidth }; });
    check(sc.page <= sc.w && sc.win <= sc.w && sc.box <= 0, `${l}: no horizontal scroll at 390 px (${JSON.stringify(sc)})`);
    await p.context().close();
  }
  p = await open({ lang: "fr" }); await p.evaluate(() => setLang("de")); check(await p.evaluate(() => document.getElementById("wcTitle").textContent) === TITLE.de, "language changed while open: the window follows"); await p.context().close();
  for (const [w, h, tag] of [[1440, 900, "desktop"], [390, 844, "mobile"]]) for (const scheme of ["light", "dark"]) for (const l of ["fr", "en"]) {
    p = await open({ lang: l, vp: { width: w, height: h }, scheme }); await p.evaluate(() => document.fonts.ready);
    await p.screenshot({ path: path.join(SHOTS, `welcome-${tag}-${scheme}-${l}.png`) });
    if (tag === "mobile") { await p.evaluate(() => { const w = document.getElementById("welcome"); w.scrollTop = w.scrollHeight; }); await p.waitForTimeout(100); await p.screenshot({ path: path.join(SHOTS, `welcome-${tag}-${scheme}-${l}-end.png`) }); }   /* the window scrolls on a phone: its end too */
    await p.context().close();
  }
  check(fs.readdirSync(SHOTS).filter(f => /^welcome-.*\.png$/.test(f)).length === 12, "12 screenshots (desktop 1440×900 and 390×844 — top and end —, light and dark, fr and en) in " + SHOTS);
  check(errors.length === 0, "no page errors " + errors.join(" | "));
  await browser.close(); server.close();
  console.log(ok ? "ALL OK" : "SOME CHECKS FAILED"); process.exit(ok ? 0 : 1);
})().catch(e => { console.error(e); process.exit(1); });
