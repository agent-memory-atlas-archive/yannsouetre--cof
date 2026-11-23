#!/usr/bin/env node
/* COF player — lot 1 of 1.2.4 (owner's decisions of 21 November 2026). Playwright, Chromium, the offline Demo provider; no network.
 *
 *   node tests/player/lot1_test.js [repo-root] [work-dir]
 *
 *   E29  « Integrate as a memory »: one conversation = one memory by default — the proposed memories are unticked optional
 *        extras (revisions keep their default, unticked); confirming untouched writes exactly one conversation memory; a ticked
 *        proposal is still written; no counter on the button.
 *   E33  the right column folded by default on a computer (a visitor's choice remembered), really folded (a labelled handle with
 *        the counts, no strip), independent of the mode; memory pictures still follow the mode; phone unchanged.
 *   E32  one « Illustrate » button, under the input, with a picture icon; « Illustrate again »; the reason when off, in words.
 *   E34  an icon before the word on each main button (the builder's style), accessible names kept; no bad wrap at 1400 / 1024 / 390.
 *   E25  « 🏠 Home » empties the page; asks first when a conversation neither exported nor integrated would be lost.
 *   P7   the setup box no longer covers « Example: Clara Mercier » at a first visit; the Demo stays one click away.
 *   P22  {{user}} in a greeting: a capital only at the start of a sentence.
 *   E30  the notes: no frame in the input bar; each said once, small, at the start of the conversation (rule messages included,
 *        shown without any action), and again behind a mark next to the character's name.
 * The example file is read from viewer/samples (never written); saved files go to the work dir.
 */
"use strict";
const fs = require("fs"), path = require("path"), http = require("http"), os = require("os");
const { spawnSync } = require("child_process");
const { chromium } = require("playwright");
const assert = require("assert");

const ROOT = path.resolve(process.argv[2] || path.join(__dirname, "..", ".."));
const OWN_WORK = !process.argv[3];
const WORK = path.resolve(process.argv[3] || fs.mkdtempSync(path.join(os.tmpdir(), "cof-player-lot1-")));
fs.mkdirSync(WORK, { recursive: true });
process.on("exit", () => { if (OWN_WORK && !process.env.KEEP) try { fs.rmSync(WORK, { recursive: true, force: true }); } catch (e) { } });
let n = 0; const ok = (msg) => { n++; console.log("ok  ", msg); };
const CLARA = path.join(ROOT, "viewer", "samples", "clara-mercier.cof");

const TYPES = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".svg": "image/svg+xml", ".cof": "application/vnd.cof.character+zip", ".png": "image/png", ".webp": "image/webp" };
const server = http.createServer((q, r) => {
  let p = path.join(ROOT, decodeURIComponent(q.url.split("?")[0]));
  if (!p.startsWith(ROOT)) { r.writeHead(403); r.end(); return; }
  if (fs.existsSync(p) && fs.statSync(p).isDirectory()) p = path.join(p, "index.html");
  fs.readFile(p, (e, d) => { if (e) { r.writeHead(404); r.end(); return; } r.writeHead(200, { "content-type": TYPES[path.extname(p)] || "application/octet-stream" }); r.end(d); });
});

// the memory variants a saved file adds to the original: [kind, origin, nature] per new variant
const NEWMEM = `
import json, sys, zipfile
a, b = zipfile.ZipFile(sys.argv[1]), zipfile.ZipFile(sys.argv[2])
m0, m = json.loads(a.read("manifest.json")), json.loads(b.read("manifest.json"))
v0, v = m0["elements"]["memories"]["variants"], m["elements"]["memories"]["variants"]
out = []
for k, x in v.items():
    if k in v0: continue
    node = json.loads(b.read(x["memory"])) if x.get("memory") else {}
    out.append({"id": k, "kind": x.get("kind"), "transcript": any(str(l.get("to", "")).startswith("transcripts/") or l.get("type") == "transcript" for l in node.get("links", [])) or bool(node.get("transcript")), "tags": node.get("tags", [])})
print(json.dumps(sorted(out, key=lambda o: o["id"])))
`;
const newMems = (file) => { const r = spawnSync("python3", ["-c", NEWMEM, CLARA, file], { encoding: "utf-8" }); assert.strictEqual(r.status, 0, r.stderr); return JSON.parse(r.stdout); };

(async () => {
  await new Promise(res => server.listen(0, res));
  const URL_ = `http://localhost:${server.address().port}/player/`;
  const browser = await chromium.launch();
  const errors = [];
  const newPage = async (o) => {
    o = o || {};
    const ctx = await browser.newContext({ viewport: o.vp || { width: 1400, height: 900 }, locale: o.locale || "en-US", acceptDownloads: true });
    await ctx.route(/^https?:\/\/(?!localhost)/, rt => rt.abort());
    await ctx.addInitScript(([l, demo]) => { try { if (demo) sessionStorage.setItem("cof-player-demo", "1"); if (l) localStorage.setItem("cof-lang", l); } catch (e) { } }, [o.lang || "en", o.demo !== false]);
    const page = await ctx.newPage(); page.dialogs = [];
    page.on("pageerror", e => errors.push(e.message));
    page.on("dialog", d => { page.dialogs.push(d.message()); d.dismiss().catch(() => { }); });
    await page.goto(o.url || URL_); await page.waitForTimeout(300); page.ctx = ctx; return page;
  };
  const open = async (page, file) => { await page.setInputFiles("#fileOpen", file || CLARA); await page.waitForFunction(() => window.__player.P.cof && !window.__player.P.busy, null, { timeout: 60000 }); await page.waitForTimeout(150); };
  const say = async (page, text) => {
    const before = await page.$$eval(".m.cl:not(.typing)", x => x.length);
    await page.fill("#inp", text); await page.click("#btnSend");
    await page.waitForFunction(b => document.querySelectorAll(".m.cl:not(.typing)").length > b && !window.__player.P.busy, before, { timeout: 30000 });
  };
  // the Demo's proposals made deterministic: two memories (one ordinary, one sensitive) and one revision of a revisable node
  const stubProposals = (page) => page.evaluate(() => { COFAI.mock.respond = o => {
    if (!/propose what THIS character lived/.test(o.system || "")) return null;
    const rev = (o.system.match(/REVISABLE: ([a-z0-9.-]+)/) || [])[1];
    return { memories: [{ gist: "Someone asked me about my varnish recipes, and I told them.", label: "Varnish recipes", when: "2026-11-21", salience: 60 },
      { gist: "They told me about their health worries.", label: "Health", when: "2026-11-21", sensitive: true }],
      revisions: rev ? [{ of: rev, gist: "I trust people a little more.", strength_delta: 5, reason: "kind talk" }] : [] }; }; });
  const openLived = async (page) => { await page.click("#btnLived"); await page.waitForSelector("#livedList .mem", { timeout: 20000 }); await page.waitForFunction(() => !window.__player.P.livedBusy); };
  const download = async (page, name) => {
    const [d] = await Promise.all([page.waitForEvent("download"), page.click("#btnDownload")]);
    const f = path.join(WORK, name); await d.saveAs(f);
    await page.waitForFunction(() => /Saved|Enregistr/.test(document.querySelector("#livedDone").textContent), null, { timeout: 20000 });
    return f;
  };

  // ==== E29: « Integrate as a memory » — one conversation = one memory, by default ==========================================
  {
    const page = await newPage(); await open(page); await stubProposals(page);
    assert.strictEqual(await page.$$eval("#livedCnt, #btnLived .cnt", x => x.length), 0, "no counter on the button");
    await say(page, "Hello Clara, how do you make your varnish?"); await say(page, "And do you still keep your notebook?");
    assert.ok(!/\d/.test(await page.textContent("#btnLived")), "the button carries no number: " + await page.textContent("#btnLived"));
    ok("E29: « Integrate as a memory » carries no counter (it read as a number of memories)");
    await openLived(page);
    const st = await page.evaluate(() => ({ a: document.querySelector("#intAOn").checked, b: document.querySelector("#intBOn").checked, sub: document.querySelector("[data-t=livedSub]").textContent,
      mems: [...document.querySelectorAll("#livedList .mem:not(.rev)")].map(e => ({ on: e.querySelector("input").checked, sens: e.classList.contains("sens") })),
      revs: [...document.querySelectorAll("#livedList .mem.rev")].map(e => e.querySelector("input").checked), btn: document.querySelector("#btnDownload").textContent }));
    assert.ok(st.a && st.b, "part A ticked, part B open: " + JSON.stringify(st));
    assert.ok(st.mems.length === 2 && st.mems.every(x => !x.on), "every proposed memory unticked by default: " + JSON.stringify(st.mems));
    assert.ok(st.revs.length === 1 && st.revs.every(x => !x), "the proposed revision keeps its default (unticked): " + JSON.stringify(st.revs));
    assert.ok(/kept as one memory/.test(st.sub) && /optional extras/.test(st.sub), st.sub);
    assert.strictEqual(st.btn, "Confirm and download the .cof (1)", "the confirm button's count is exact: one conversation memory");
    ok("E29: the window's defaults — the conversation as one memory ticked, the proposals unticked (revision too, as before), the explanation says so, the confirm count is 1");
    const f1 = await download(page, "e29-untouched.cof");
    const m1 = newMems(f1), moments1 = m1.filter(x => x.kind === "moment");
    assert.ok(moments1.length === 1 && m1.filter(x => x.kind !== "moment" && x.kind !== "period").length === 0 && m1.filter(x => x.kind === "period").length <= 1, "exactly one conversation memory, no extra lived memory: " + JSON.stringify(m1));
    ok("E29: confirmed without touching anything — exactly one new memory (the conversation, " + moments1[0].id + "), no extra lived memory");
    await page.click("#dlgLived .x");
    // ticking a proposal still writes it
    await say(page, "Thank you for the recipe.");
    await openLived(page);
    await page.check("#livedList .mem:not(.rev):not(.sens) input[type=checkbox]");
    assert.strictEqual(await page.textContent("#btnDownload"), "Confirm and download the .cof (2)");
    const f2 = await download(page, "e29-ticked.cof");
    const m2 = newMems(f2).filter(x => x.kind === "moment");
    assert.strictEqual(m2.length, 2, "the conversation memory (updated, not doubled) and the ticked proposal: " + JSON.stringify(m2));
    ok("E29: a proposal ticked by the user is still written (2 new memories against the original: the conversation, updated, and the ticked one)");
    await page.ctx.close();
  }

  // ==== E33: the right column folded by default, really folded, independent of the mode =====================================
  {
    const page = await newPage(); await open(page);
    const st = () => page.evaluate(() => { const vis = el => !!el && getComputedStyle(el).display !== "none" && el.getClientRects().length > 0;
      return { folded: document.querySelector("#main").classList.contains("folded"), side: vis(document.querySelector("#side")), handle: vis(document.querySelector("#sideHandle")),
        hname: document.querySelector("#handleName").textContent, hcnt: document.querySelector("#handleCnt").hidden ? "" : document.querySelector("#handleCnt").textContent,
        aria: document.querySelector("#sideHandle").getAttribute("aria-label"), exp: document.querySelector("#sideHandle").getAttribute("aria-expanded"),
        mode: window.__player.currentMode(), mm: window.__player.P.ps.memMedia, imm: document.body.classList.contains("immersive"),
        hw: document.querySelector("#sideHandle").getBoundingClientRect().width }; });
    let s = await st();
    assert.ok(s.folded && !s.side && s.handle && s.hname === "What she has in mind" && s.exp === "false" && s.hw < 60, "a new visitor on a computer: folded, only the handle: " + JSON.stringify(s));
    assert.ok(s.mode === "transparent" && s.mm === "shown", JSON.stringify(s));
    ok("E33: a new visitor on a computer — the panel folded, no strip left: only a handle on the edge (" + Math.round(s.hw) + " px wide) named « What she has in mind »");
    await say(page, "Tell me about your studio and your notebook.");
    s = await st();
    const want = await page.evaluate(() => { const sel = window.__player.P.lastSel, P = window.__player.P; const sec = x => ((x.category === "memories" ? P.cof.memories : P.cof.psyche)[x.id] || {}).disclosure === "secret";
      const sh = sel.selected.filter(x => !sec(x)); return `${sh.filter(x => x.category === "psyche").length} + ${sh.filter(x => x.category === "memories").length}`; });
    assert.ok(s.hcnt === want && /^\d+ \+ \d+$/.test(s.hcnt) && /psyche node/.test(s.aria) && /memor/.test(s.aria), JSON.stringify(s) + " want " + want);
    ok(`E33: after a turn the handle shows the counts of what was picked (« ${s.hcnt} »: psyche nodes + memories), said in full to a screen reader (« ${s.aria} »)`);
    await page.click("#sideHandle"); s = await st();
    assert.ok(!s.folded && s.side && !s.handle && s.mode === "transparent", "one click reopens: " + JSON.stringify(s));
    assert.strictEqual(await page.evaluate(() => document.activeElement && document.activeElement.id), "btnFold", "the focus goes to « Fold »");
    await page.click("#btnFold"); s = await st();
    assert.ok(s.folded && s.handle && !s.side && s.mode === "transparent", "« Fold » folds, the mode untouched: " + JSON.stringify(s));
    assert.strictEqual(await page.evaluate(() => document.activeElement && document.activeElement.id), "sideHandle");
    ok("E33: the handle opens the panel, « Fold » closes it (the focus follows); the mode stays Transparent");
    // the mode no longer changes the fold; the memory pictures still follow the mode
    await page.click("#btnSettings"); await page.selectOption("#setMode", "immersive"); await page.click("#dlgSettings [data-close].btn"); s = await st();
    assert.ok(s.folded && s.handle && s.mode === "immersive" && s.mm === "off" && s.imm, "Immersive (Demo reads no images: pictures off): " + JSON.stringify(s));
    await page.click("#sideHandle"); s = await st();
    assert.ok(!s.folded && s.mode === "immersive" && s.imm, "open panel, still Immersive: " + JSON.stringify(s));
    await page.click("#modeSeg [data-mode=transparent]"); s = await st();
    assert.ok(!s.folded && s.mode === "transparent" && s.mm === "shown" && !s.imm, "Transparent from the choice under the input (E35), the panel stays open: " + JSON.stringify(s));
    ok("E33: the mode no longer folds or unfolds the panel, and the fold no longer changes the mode; the memory pictures follow the mode (Transparent: shown; Immersive: inner, off with the Demo)");
    // the visitor's choice survives a reload, both ways
    await page.reload(); await page.waitForTimeout(300); await open(page); s = await st();
    assert.ok(!s.folded && s.side, "opened by the visitor: open after a reload " + JSON.stringify(s));
    await page.click("#btnFold"); await page.reload(); await page.waitForTimeout(300); await open(page); s = await st();
    assert.ok(s.folded && s.handle, "folded by the visitor: folded after a reload " + JSON.stringify(s));
    ok("E33: the visitor's own choice (open or folded) survives a reload");
    await page.ctx.close();
    // the 1.2.3 key `fold: false` (written at every opening, not a choice) does not keep a returning visitor open
    const p2 = await newPage(); await p2.evaluate(() => localStorage.setItem("cof-player-settings", JSON.stringify({ mode: "transparent", fold: false, memMedia: "shown" }))); await p2.reload(); await p2.waitForTimeout(300); await open(p2);
    assert.ok(await p2.evaluate(() => document.querySelector("#main").classList.contains("folded")), "a 1.2.3 visitor: folded by default too");
    await p2.ctx.close();
    // the handle is there in every mode, on a phone too (folded at first, as before)
    const ph = await newPage({ vp: { width: 390, height: 844 } }); await open(ph); await say(ph, "Hello.");
    let q = await ph.evaluate(() => ({ folded: document.querySelector("#main").classList.contains("folded"), handle: getComputedStyle(document.querySelector("#sideHandle")).display !== "none", w: document.documentElement.scrollWidth <= innerWidth }));
    assert.ok(q.folded && q.handle && q.w, JSON.stringify(q));
    await ph.click("#sideHandle"); assert.ok(await ph.isVisible("#panel")); await ph.click("#btnFold"); assert.ok(await ph.isVisible("#sideHandle"));
    await ph.ctx.close();
    ok("E33: on a 1.2.3 visitor's browser the panel is folded too; on a phone the panel is folded at first and the handle (a bar under the conversation) opens it, no horizontal scroll");
  }

  // ==== E32: a single « Illustrate » button, under the input, with a picture icon ===========================================
  {
    const page = await newPage(); await open(page); await say(page, "Show me your studio.");
    await page.click("#sideHandle");
    let r = await page.evaluate(() => ({ card: document.querySelectorAll("#btnIllu2, #illuWrap .illu, #panel .illu").length, n: [...document.querySelectorAll("button")].filter(b => /Illustrate/.test(b.textContent)).length,
      icon: ((document.querySelector("#btnIllustrate [aria-hidden=true] use") || { getAttribute: () => "" }).getAttribute("href")), under: !!document.querySelector("#inputBar .acts #btnIllustrate"), lbl: document.querySelector("#illuLbl").textContent, dis: document.querySelector("#btnIllustrate").disabled }));
    assert.ok(r.card === 0 && r.n === 1 && r.icon === "#ico-illustrate" && r.under && r.lbl === "Illustrate" && !r.dis, JSON.stringify(r));
    const name = await page.evaluate(() => { const b = document.querySelector("#btnIllustrate"); return [...b.childNodes].filter(x => !(x.nodeType === 1 && x.getAttribute("aria-hidden") === "true")).map(x => x.textContent).join("").trim(); });
    assert.strictEqual(name, "Illustrate", "accessible name without the icon");
    ok("E32: one « Illustrate » button only, under the input, with a picture icon (the coloured landscape, hidden from screen readers); the panel has no illustration card any more");
    const n0 = await page.$$eval(".m.img", x => x.length);
    await page.click("#btnIllustrate"); await page.waitForFunction(k => document.querySelectorAll(".m.img").length > k && !window.__player.P.busy, n0, { timeout: 30000 });
    assert.strictEqual(await page.textContent("#illuLbl"), "Illustrate again");
    await say(page, "And the window?"); assert.strictEqual(await page.textContent("#illuLbl"), "Illustrate", "a new reply brings the plain label back");
    ok("E32: after a scene was illustrated the button says « Illustrate again »; a new reply brings « Illustrate » back");
    await page.ctx.close();
    // disabled: the reason is told in words under the buttons, readable on a phone
    const ph = await newPage({ vp: { width: 390, height: 844 } }); await open(ph);
    await ph.selectOption("#selPreset", "en-12"); await ph.waitForTimeout(400);
    r = await ph.evaluate(() => { const e = document.querySelector("#illuOff"), b = e.getBoundingClientRect(); return { dis: document.querySelector("#btnIllustrate").disabled, txt: e.textContent, shown: !e.hidden && b.width > 0 && b.right <= innerWidth + 1 }; });
    assert.ok(r.dis && /minor/.test(r.txt) && r.shown, JSON.stringify(r));
    ok(`E32: off for a minor preset, the reason is a visible line under the buttons on a phone (« ${r.txt} »), not a tooltip alone`);
    await ph.ctx.close();
  }

  // ==== E34: icons on the player's buttons (icon + word, accessible names kept), the bars at 1400, 1024 and 390 px ==========
  {
    /* lot 1 (owner's review of 22 Nov.): the buttons under the input, Send and Fold carry drawn icons (a symbol of the page's sprite —
       tests/player/icons_test.js checks the drawings); the header keeps its emoji (owner, 22 Nov. 16:44: « put them back ») */
    const BTN = { btnOpen: ["📂", "Open a .cof"], btnSettings: ["⚙", "Settings"], btnLived: ["🕰️", "Integrate as a memory"], btnIllustrate: ["#ico-illustrate", "Illustrate"], btnExport: ["#ico-export", "Export the conversation"],
      btnResume: ["#ico-resume", "Resume a conversation"], btnRestart: ["#ico-restart", "Start over"], btnSend: ["", "Send"], btnFold: ["#ico-fold", "Fold"] };
    for (const [w, h] of [[1400, 900], [1024, 768], [390, 844]]) {
      const page = await newPage({ vp: { width: w, height: h } }); await open(page); await say(page, "Hello Clara.");
      await page.click("#sideHandle");
      const got = await page.evaluate(ids => Object.fromEntries(ids.map(id => { const b = document.getElementById(id), ic = b.querySelector(".ic[aria-hidden=true]"), lb = b.querySelector(".lbl");
        return [id, [ic && ic.querySelector("use") ? ic.querySelector("use").getAttribute("href") : ic ? ic.textContent : "", lb ? lb.textContent : ""]]; })), Object.keys(BTN));
      assert.deepStrictEqual(got, BTN, `${w}px: icon + word on each button`);
      for (const [id, [, word]] of Object.entries(BTN)) {
        if (id === "btnFold" && w <= 900) continue;   // the phone's open panel: below the conversation
        assert.strictEqual(await page.getByRole("button", { name: word, exact: true }).count(), 1, `${w}px: the accessible name « ${word} » (icon not read)`);
      }
      const lay = await page.evaluate(() => { const row = el => { const ks = [...el.children].filter(c => c.getClientRects().length && getComputedStyle(c).position !== "absolute" && c.id !== "modeSeg" && !c.classList.contains("modewrap"));   /* owner 23 Nov. (P1): the choice and its « ? » in one wrapper */   /* E35 (lot 1): the mode choice may take its own line where the row is short */ const cy = ks.map(k => { const r = k.getBoundingClientRect(); return (r.top + r.bottom) / 2; }).sort((a, b) => a - b); return cy.length ? 1 + cy.filter((y, i) => i && y - cy[i - 1] > 12).length : 0; };   // rows by vertical centre
        const tools = document.querySelector(".tools"), acts = document.querySelector(".acts");
        return { tools: row(tools), acts: row(acts), toolsOver: tools.scrollWidth > tools.clientWidth + 1, page: document.documentElement.scrollWidth <= innerWidth,
          lblShown: getComputedStyle(document.querySelector("#btnExport .lbl")).position !== "absolute" }; });
      assert.ok(lay.tools === 1 && lay.acts === 1 && !lay.toolsOver && lay.page, `${w}px: the header buttons and the buttons under the input each on one line, nothing pushed out of sight: ` + JSON.stringify(lay));
      assert.strictEqual(lay.lblShown, w > 600, `${w}px: words shown on a computer, icons only on a phone`);
      if (w === 390) await page.screenshot({ path: path.join(WORK, "e34-390.png") });
      await page.ctx.close();
    }
    ok("E34: each main button has its icon before the word (📂 Open a .cof, ⚙ Settings, 🕰️ Integrate as a memory, 🖼 Illustrate, 📤 Export, 📥 Resume, 🔄 Start over, ➤ Send, ⇥ Fold), accessible names unchanged; one line each at 1400 and 1024 px; at 390 px icons only, the word still the accessible name");
  }

  // ==== E25: « 🏠 Home » empties the page; asks first when a conversation neither exported nor integrated would be lost ======
  {
    const page = await newPage();
    assert.ok(await page.$eval("#btnHome", b => b.hidden), "no « Home » on the empty page");
    await open(page);
    const hb = await page.evaluate(() => { const b = document.querySelector("#btnHome"); return { shown: !b.hidden, ic: b.querySelector(".ic").textContent, lbl: b.querySelector(".lbl").textContent, first: b === document.querySelector(".tools").firstElementChild }; });
    assert.deepStrictEqual(hb, { shown: true, ic: "🏠", lbl: "Home", first: true });
    const empty = () => page.evaluate(() => ({ cof: !!window.__player.P.cof, land: !!document.querySelector("#land"), name: document.querySelector("#charName").textContent, home: document.querySelector("#btnHome").hidden,
      input: document.querySelector("#inputBar").hidden, handle: document.querySelector("#sideHandle").hidden, title: document.title, sess: Object.keys(sessionStorage).filter(k => k.startsWith("cof-player:")).length,
      confirm: document.querySelector("#dlgConfirm").classList.contains("on") }));
    // nothing said yet: no question
    await page.click("#btnHome"); await page.waitForTimeout(200);
    assert.deepStrictEqual(await empty(), { cof: false, land: true, name: "COF Player", home: true, input: true, handle: true, title: "COF Player", sess: 0, confirm: false });
    ok("E25: « 🏠 Home » (first in the header, once a file is open) empties the page — character and conversation gone, the initial empty page back; nothing said yet: no question");
    // a conversation neither exported nor integrated: asked first, with the two choices
    await open(page); await say(page, "Hello Clara, a question about varnish.");
    await page.click("#btnHome"); await page.waitForSelector("#dlgConfirm.on");
    const dlg = await page.evaluate(() => ({ text: document.querySelector("#cfText").textContent, yes: document.querySelector("#cfYes").textContent, no: document.querySelector("#cfNo").textContent }));
    assert.deepStrictEqual(dlg, { text: "This conversation has been neither exported nor integrated as a memory: going home erases it from this tab, with the character.", yes: "Erase and go home", no: "Cancel" });
    await page.click("#cfNo"); await page.waitForTimeout(150);
    assert.ok(await page.evaluate(() => !!window.__player.P.cof && window.__player.P.msgs.some(x => x.role === "user")), "Cancel: the conversation stays");
    await page.click("#btnHome"); await page.waitForSelector("#dlgConfirm.on"); await page.click("#cfYes"); await page.waitForTimeout(200);
    { const e = await empty(); assert.ok(!e.cof && e.land && e.sess === 0, JSON.stringify(e)); }
    await open(page);
    assert.ok(await page.evaluate(() => !window.__player.P.msgs.some(x => x.role === "user") && !document.querySelector("#msgs").textContent.includes("varnish")), "reopening the file does not bring the erased conversation back");
    ok("E25: a conversation neither exported nor integrated — « Home » asks first (« Erase and go home » / « Cancel »); Cancel keeps it; confirmed, it is gone (the session copy too)");
    // exported, or integrated: no question
    await say(page, "Tell me about your notebook.");
    await page.click("#btnExport"); await Promise.all([page.waitForEvent("download"), page.click("#btnExpMd")]); await page.waitForTimeout(150);
    await page.click("#btnHome"); await page.waitForTimeout(200);
    { const e = await empty(); assert.ok(!e.cof && !e.confirm, "exported: no question " + JSON.stringify(e)); }
    await open(page); await stubProposals(page); await say(page, "And your studio?");
    await openLived(page); await download(page, "e25-integrated.cof"); await page.click("#dlgLived .x");
    await page.click("#btnHome"); await page.waitForTimeout(200);
    { const e = await empty(); assert.ok(!e.cof && !e.confirm, "integrated: no question " + JSON.stringify(e)); }
    await page.ctx.close();
    ok("E25: a conversation exported, or integrated as a memory, goes home without a question");
    const fr = await newPage({ lang: "fr" }); await open(fr); await say(fr, "Bonjour Clara.");
    await fr.click("#btnHome"); await fr.waitForSelector("#dlgConfirm.on");
    const f = await fr.evaluate(() => [document.querySelector("#btnHome .lbl").textContent, document.querySelector("#cfText").textContent, document.querySelector("#cfYes").textContent]);
    assert.deepStrictEqual(f, ["Accueil", "Cette conversation n'a été ni exportée ni intégrée en souvenir : revenir à l'accueil l'efface de cet onglet, avec le personnage.", "Effacer et revenir à l'accueil"]);
    const six = await fr.evaluate(() => ["en", "fr", "de", "es", "zh", "ja"].map(l => [I18N[l].home, I18N[l].cfHome, I18N[l].cfHomeYes, I18N[l].homeTip].every(x => typeof x === "string" && x.length)));
    assert.ok(six.every(Boolean), JSON.stringify(six));
    assert.deepStrictEqual(await fr.evaluate(() => ["en", "fr", "de", "es", "zh", "ja"].map(l => I18N[l].home)), ["Home", "Accueil", "Start", "Inicio", "首页", "ホーム"], "the builder's word for « Accueil » in each language");
    await fr.ctx.close();
    ok("E25: in French « 🏠 Accueil », « Effacer et revenir à l'accueil »; the four strings in the six languages, the builder's word for Home in each");
  }

  // ==== P7: at a first visit the box « To talk, you need a model » no longer covers « Example: Clara Mercier » ===============
  {
    const page = await newPage({ demo: false });
    const r = await page.evaluate(() => { const b = document.querySelector("#landExample"), q = b.getBoundingClientRect(); const hit = document.elementFromPoint(q.left + q.width / 2, q.top + q.height / 2);
      return { setup: document.querySelector("#dlgSetup").classList.contains("on"), anyDlg: !!document.querySelector(".dlg.on"), hit: hit === b || b.contains(hit) }; });
    assert.deepStrictEqual(r, { setup: false, anyDlg: false, hit: true }, "first visit: no box over the empty page, the example button can be clicked");
    await page.click("#landExample");
    await page.waitForSelector("#dlgSetup.on", { timeout: 30000 });
    assert.ok(await page.evaluate(() => !!window.__player.P.cof && /Clara/.test(document.querySelector("#charName").textContent)), "the example opened");
    assert.ok(await page.isVisible("#btnSuDemo"), "the demonstration offered in the box");
    await page.click("#btnSuDemo");
    assert.ok(!(await page.isVisible("#dlgSetup")) && await page.$eval("#modelState", b => b.classList.contains("demo")) && await page.isEnabled("#inp"), "one click: the Demo, ready to talk");
    await page.ctx.close();
    ok("P7: at a first visit nothing covers « Example: Clara Mercier »; the box « To talk, you need a model » comes when a character is opened, its « Try the demonstration » one click away");
  }

  // ==== P22: {{user}} in a greeting — a capital only at the start of a sentence ===============================================
  {
    const page = await newPage(); await open(page);
    const cases = { fr: [["En voyant entrer {{user}}, elle sourit.", "En voyant entrer vous, elle sourit."], ["{{user}} voilà enfin !", "Vous voilà enfin !"], ["Bonjour. {{user}} ici ?", "Bonjour. Vous ici ?"], ["« {{user}} ici ? »", "« Vous ici ? »"], ["*Elle lève les yeux.*\n*{{user}} entrez.*", "*Elle lève les yeux.*\n*Vous entrez.*"]],
      en: [["When {{user}} walk in, she smiles.", "When you walk in, she smiles."], ["{{user}} are late!", "You are late!"], ["Hello! {{USER}} again?", "Hello! You again?"]],
      es: [["Hola, {{user}}. ¿Otra vez?", "Hola, tú. ¿Otra vez?"], ["{{user}} llegas tarde.", "Tú llegas tarde."]],
      de: [["Wenn {{user}} hereinkommen, lächelt sie.", "Wenn Sie hereinkommen, lächelt sie."], ["{{user}} sind spät dran.", "Sie sind spät dran."]],
      zh: [["看到{{user}}进来，她笑了。", "看到你进来，她笑了。"]], ja: [["{{user}}が入ってくると、彼女は笑った。", "あなたが入ってくると、彼女は笑った。"]] };
    const got = await page.evaluate(cs => { const keep = LANG, out = {}; for (const [l, list] of Object.entries(cs)) { LANG = l; out[l] = list.map(([a]) => window.__player.userIn(a)); } LANG = keep; return out; }, cases);
    for (const [l, list] of Object.entries(cases)) assert.deepStrictEqual(got[l], list.map(x => x[1]), l);
    // through the greeting itself (the preset's prompt), in French
    const g = await page.evaluate(() => { const keep = LANG; LANG = "fr"; const P = window.__player.P, pr = P.cof.manifest.presets[P.pid]; const prev = pr.prompts; pr.prompts = Object.assign({}, prev, { greeting: { en: "When {{user}} walk in, {{char}} puts down her pencil." } });   /* item 8: an English greeting under a French interface takes the English word */
      const r = window.__player.greetingOf(P.pid); pr.prompts = prev; LANG = keep; return r; });
    assert.strictEqual(g, "When you walk in, Clara Mercier puts down her pencil.");
    // usability pass of lot 1 (item 8): the word is the CONVERSATION's language, whatever the interface (« Vous, is it? » was wrong)
    const W = { en: "You", fr: "Vous", de: "Sie", es: "Tú", zh: "你", ja: "あなた" };
    const conv = await page.evaluate(() => { const keep = LANG, out = {}; for (const ui of ["en", "fr", "de", "es", "zh", "ja"]) { LANG = ui; out[ui] = {}; for (const cl of ["en", "fr", "de", "es", "zh", "ja", "en-GB", "it"]) out[ui][cl] = [window.__player.userIn("{{user}}, is it?", cl), window.__player.userIn("Hello, {{user}}.", cl)]; } LANG = keep; return out; });
    for (const ui of Object.keys(conv)) for (const cl of ["en", "fr", "de", "es", "zh", "ja"]) { const w = W[cl], low = cl === "de" ? w : w.charAt(0).toLocaleLowerCase(cl) + w.slice(1); assert.deepStrictEqual(conv[ui][cl], [w + ", is it?", "Hello, " + low + "."], ui + " / " + cl); }
    for (const ui of Object.keys(conv)) { assert.deepStrictEqual(conv[ui]["en-GB"], ["You, is it?", "Hello, you."], ui + " / en-GB"); const w = W[ui], low = ui === "de" ? w : w.charAt(0).toLocaleLowerCase(ui) + w.slice(1); assert.deepStrictEqual(conv[ui].it, [w + ", is it?", "Hello, " + low + "."], ui + " / it (no player language: the interface's word, as before)"); }
    const g2 = await page.evaluate(() => { const keep = LANG; LANG = "fr"; const P = window.__player.P, m = P.cof.manifest, pr = m.presets[P.pid]; const prev = pr.prompts; const pv = Object.values((m.elements.personality || {}).variants || {}); const lv = pv.map(v => v.language);
      pv.forEach(v => { v.language = "en"; }); pr.prompts = Object.assign({}, prev, { greeting: { en: "{{user}}, is it? {{char}} looks up." } }); const r = window.__player.greetingOf(P.pid); pr.prompts = prev; pv.forEach((v, i) => { v.language = lv[i]; }); LANG = keep; return { r, n: pv.length }; });
    assert.ok(g2.n > 0 && g2.r === "You, is it? Clara Mercier looks up.", JSON.stringify(g2));
    await page.ctx.close();
    ok("item 8: the default word for the user follows the conversation's language (« You, is it? » in an English greeting under a French interface; six languages × six; a language the player lacks keeps the interface's word)");
    ok("P22: {{user}} gets a capital only at the start of a sentence (« En voyant entrer vous, … », « Vous voilà… », after « . », an opening quote or an asterisk); English and Spanish alike; German keeps the polite « Sie »; Chinese and Japanese unchanged");
  }

  // ==== E30: the notes — no frame in the input bar; said once at the start of the conversation; again behind a mark ========
  {
    const MK = `
import json, sys, zipfile
src, dst, code = sys.argv[1], sys.argv[2], sys.argv[3]
a = zipfile.ZipFile(src); m = json.loads(a.read("manifest.json"))
exec(code)
with zipfile.ZipFile(dst, "w") as b:
    for i in a.infolist():
        b.writestr(i, json.dumps(m, ensure_ascii=False, indent=2) if i.filename == "manifest.json" else a.read(i.filename))
`;
    const derive = (name, code) => { const out = path.join(WORK, name + ".cof"); const r = spawnSync("python3", ["-c", MK, CLARA, out, code], { encoding: "utf-8" }); assert.strictEqual(r.status, 0, r.stderr); return out; };
    const owner = `o = m["presets"][m["default_preset"]].get("identity") or m.get("default_identity") or list(m["identities"])[0]\n`;
    const PUB = derive("e30-public", owner + `m["fictional"] = False; m["identities"][o]["fictional"] = False; m["identities"][o]["consent"] = None; m["public_figure"] = True; m["identities"][o]["public_figure"] = True\n`);
    const NOAGE = derive("e30-unknown-age", `for v in m["elements"]["appearance"]["variants"].values(): v.pop("age", None)
for p in m["presets"].values(): p.pop("age_override", None)
for cat in ("memories", "psyche"):
    for v in m["elements"][cat]["variants"].values(): v.pop("age", None)
`);
    const atStart = (page) => page.evaluate(() => { const box = document.querySelector("#msgs"), c = document.querySelector("#convNotes"); if (!c) return null;
      const r = c.getBoundingClientRect(), b = box.getBoundingClientRect();
      return { first: box.firstElementChild === c, lines: [...c.querySelectorAll(".nl")].map(e => ({ text: e.textContent.trim(), rule: e.hasAttribute("data-rule"), pub: e.hasAttribute("data-public") })),
        inView: r.top >= b.top - 1 && r.top < Math.min(b.bottom, innerHeight), frame: document.querySelectorAll("#inputBar .notice, #inputBar #notices").length,
        mark: !document.querySelector("#noteMark").hidden, popHidden: document.querySelector("#notesPop").hidden, fontPx: parseFloat(getComputedStyle(c.querySelector(".nl")).fontSize) }; });
    // information (the example): one small line, no frame, the mark opens it again
    const page = await newPage(); await open(page);
    let s = await atStart(page);
    assert.ok(s && s.first && s.inView && s.frame === 0 && s.mark && s.popHidden && s.fontPx <= 13 && s.lines.length === 1 && /reserves the embodiment/.test(s.lines[0].text) && !s.lines[0].rule, JSON.stringify(s));
    await say(page, "Hello Clara."); await say(page, "Tell me more.");
    assert.strictEqual(await page.$$eval("#msgs .nl", x => x.length), 1, "said once, not repeated with each reply");
    await page.click("#noteMark"); assert.ok(await page.isVisible("#notesPop") && /reserves the embodiment/.test(await page.textContent("#notesPop")));
    await page.keyboard.press("Escape"); assert.ok(!(await page.isVisible("#notesPop")));
    await page.click("#noteMark"); await page.click("#msgs", { position: { x: 5, y: 5 } }); assert.ok(!(await page.isVisible("#notesPop")), "a click elsewhere closes it");
    ok("E30: no frame in the input bar; the example's note is one small line at the start of the conversation, said once; the mark next to the name opens it again (Escape or a click elsewhere closes)");
    // each rule message is displayed at conversation start, without any action
    await page.selectOption("#selPreset", "en-12"); await page.waitForTimeout(400);
    s = await atStart(page);
    assert.ok(s && s.first && s.inView && s.lines.some(l => l.rule && /minor in this preset/.test(l.text)), "minor preset: " + JSON.stringify(s));
    await page.ctx.close();
    const p2 = await newPage(); await open(p2, NOAGE); s = await atStart(p2);
    assert.ok(s && s.first && s.inView && s.lines.some(l => l.rule && /No age in the file: this preset is treated as a minor/.test(l.text)), "unknown age: " + JSON.stringify(s));
    await p2.ctx.close();
    const p3 = await newPage(); await p3.setInputFiles("#fileOpen", PUB); await p3.waitForSelector("#dlgConfirm.on", { timeout: 30000 });
    assert.ok(/real public person/.test(await p3.textContent("#cfText")), "the confirmation before talking to a real public person stays");
    await p3.click("#cfYes"); await p3.waitForFunction(() => window.__player.P.cof && !window.__player.P.busy); await p3.waitForTimeout(200);
    s = await atStart(p3);
    assert.ok(s && s.first && s.inView && s.lines.some(l => l.rule && l.pub && /real public person/.test(l.text)) && s.frame === 0, "real public person: " + JSON.stringify(s));
    await p3.ctx.close();
    ok("E30: each rule message — minor preset, unknown-age preset, real public person (after its confirmation, unchanged) — is displayed at the start of the conversation without any action, marked ⚠");
  }

  assert.deepStrictEqual(errors, [], "page errors: " + errors.join("\n"));
  ok("no page error");
  await browser.close(); server.close();
  console.log(`\n${n} checks passed`);
})().catch(e => { console.error(e); process.exit(1); });
