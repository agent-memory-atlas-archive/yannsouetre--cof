#!/usr/bin/env node
/* COF 1.2.3 player — r32 small corrections (the owner's hand test of r30 / r31). Playwright, Chromium, no network.
 *
 *   node tests/player/r32_test.js [repo-root] [work-dir]
 *
 *   Y2  the landing's drag highlight (« drag ») goes with a drop that loads nothing and with a drag that ends.
 */
"use strict";
const fs = require("fs"), path = require("path"), http = require("http"), os = require("os");
const { spawnSync } = require("child_process");
const { chromium } = require("playwright");

const ROOT = path.resolve(process.argv[2] || path.join(__dirname, "..", ".."));
const OWN_WORK = !process.argv[3];
const WORK = path.resolve(process.argv[3] || fs.mkdtempSync(path.join(os.tmpdir(), "cof-player-r32-")));
fs.mkdirSync(WORK, { recursive: true });
process.on("exit", () => { if (OWN_WORK && !process.env.KEEP) try { fs.rmSync(WORK, { recursive: true, force: true }); } catch (e) { } });
let good = true; const check = (c, m) => { console.log((c ? "ok   " : "FAIL ") + m); good = good && !!c; };
const py = (args, cwd) => spawnSync("python3", args, { cwd: cwd || path.join(ROOT, "cli"), encoding: "utf-8" });

const TYPES = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".svg": "image/svg+xml", ".cof": "application/vnd.cof.character+zip", ".png": "image/png", ".webp": "image/webp" };
const server = http.createServer((q, r) => {
  let p = path.join(ROOT, decodeURIComponent(q.url.split("?")[0]));
  if (!p.startsWith(ROOT)) { r.writeHead(403); r.end(); return; }
  if (fs.existsSync(p) && fs.statSync(p).isDirectory()) p = path.join(p, "index.html");
  fs.readFile(p, (e, d) => { if (e) { r.writeHead(404); r.end(); return; } r.writeHead(200, { "content-type": TYPES[path.extname(p)] || "application/octet-stream" }); r.end(d); });
});

(async () => {
  await new Promise(res => server.listen(0, res));
  const URL_ = `http://localhost:${server.address().port}/player/`;
  const browser = await chromium.launch();
  const errors = [];
  const newPage = async (lang) => {
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 860 }, locale: "fr-FR" });
    await ctx.addInitScript(l => { try { sessionStorage.setItem("cof-player-demo", "1"); if (l) localStorage.setItem("cof-lang", l); } catch (e) { } }, lang || "fr");
    const page = await ctx.newPage(); page.dialogs = [];
    page.on("pageerror", e => errors.push(e.message));
    page.on("dialog", d => { page.dialogs.push(d.message()); d.dismiss().catch(() => { }); });
    page.on("request", r => { if (!/^(http:\/\/localhost:|blob:|data:)/.test(r.url())) errors.push("request outside the page: " + r.url()); });
    await page.goto(URL_); await page.waitForTimeout(300); page.ctx = ctx;
    return page;
  };

  /* ---------- Y2: the landing's highlight ---------- */
  { const page = await newPage();
    const probe = how => page.evaluate(how => { const dt = new DataTransfer(); const ev = (t, el) => el.dispatchEvent(new DragEvent(t, { bubbles: true, cancelable: true, dataTransfer: dt, clientX: 300, clientY: 300 }));
      ev("dragenter", document.body); ev("dragover", document.body); const had = document.querySelector("#land").classList.contains("drag");
      if (how === "drop") ev("drop", document.body); else ev("dragend", document.body);
      return { had, left: document.querySelector("#land").classList.contains("drag") }; }, how);
    let r = await probe("drop"); check(r.had && !r.left, "Y2 player: a drop that loads nothing removes the landing's highlight " + JSON.stringify(r));
    r = await probe("dragend"); check(r.had && !r.left, "Y2 player: a drag that ends removes the landing's highlight " + JSON.stringify(r));
    await page.close(); await page.ctx.close(); }

  check(!errors.length, "no page error" + (errors.length ? ": " + errors.slice(0, 3).join(" | ") : ""));
  await browser.close(); server.close();
  console.log(good ? "ALL OK" : "SOME CHECKS FAILED"); process.exit(good ? 0 : 1);
})().catch(e => { console.log("FAIL " + (e.stack || e)); process.exit(1); });
