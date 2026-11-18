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

  /* ---------- T1, T3: the player's wordings, six languages ---------- */
  { const ZIP = `
import json, os, sys, zipfile
src, dst, code = sys.argv[1], sys.argv[2], sys.argv[3]
m = json.load(open(os.path.join(src, "manifest.json"), encoding="utf-8"))
exec(code)
with zipfile.ZipFile(dst, "w") as z:
    z.writestr(zipfile.ZipInfo("mimetype"), "application/vnd.cof.character+zip", compress_type=zipfile.ZIP_STORED)
    for d, _, fs in sorted(os.walk(src)):
        for f in sorted(fs):
            rel = os.path.relpath(os.path.join(d, f), src).replace(os.sep, "/")
            if rel == "mimetype": continue
            if rel == "manifest.json": z.writestr(rel, json.dumps(m, ensure_ascii=False, indent=2), compress_type=zipfile.ZIP_DEFLATED)
            else: z.write(os.path.join(d, f), rel, compress_type=zipfile.ZIP_DEFLATED)
`;
    const FX = (name, out, code) => { const f = path.join(WORK, out + ".cof"); const r = py(["-c", ZIP, path.join(ROOT, "tests", "fixtures", "hardrules", name), f, code || ""], WORK); if (r.status !== 0) throw new Error(r.stdout + r.stderr); return f; };
    const F07 = FX("f07-fictional-string-false-with-consent", "t1-f07");
    const F07N = FX("f07-fictional-string-false-with-consent", "t1-f07-null", `m["identities"]["id1"]["fictional"] = None`);
    const GHOST = FX("f07-fictional-string-false-with-consent", "t1-ghost", `m["presets"]["default"]["identity"] = "ghost"; m.pop("default_identity", None)`);
    const F01B = FX("f01b-control-original-false", "t3-f01b");
    const F01 = FX("f01-franchise-original-true", "t3-f01");
    for (const lang of ["fr", "en", "de", "es", "ja", "zh"]) {
      const page = await newPage(lang); await page.goto(URL_ + "?lang=" + lang); await page.waitForTimeout(300);
      const gate = async f => { await page.evaluate(() => { window.__player.P.cof = null; }); await page.setInputFiles("#fileOpen", f); await page.waitForFunction(() => window.__player.P.cof && window.__player.P.gate, null, { timeout: 30000 }); await page.waitForTimeout(200);
        return page.evaluate(() => ({ block: window.__player.P.gate.block || "", I: window.__player.I18N[LANG] || {}, name: (Object.values(window.__player.P.cof.manifest.identities || {})[0] || {}).name || window.__player.P.cof.manifest.name })); };
      let g = await gate(F07);
      const want1 = (g.I.realFictionUnreadable || "@").split("{name}").join(g.name);
      const en1 = await page.evaluate(() => window.__player.I18N.en.realFictionUnreadable);
      check(!!g.I.realFictionUnreadable && g.block === want1 && (lang === "en" || g.I.realFictionUnreadable !== en1), `T1 ${lang}: \`"fictional": "false"\` → its own sentence « ${g.block} » (not « introuvable »)`);
      g = await gate(F07N); check(g.block === want1, `T1 ${lang}: \`"fictional": null\` → the same sentence`);
      g = await gate(GHOST); check(g.block === g.I.realUnresolved, `T1 ${lang}: an identity the file does not hold keeps « ${g.I.realUnresolved.slice(0, 50)}… »`);
      g = await gate(F01B); check(!!g.I.licensedNoWork && !/[(（]\?[)）]/.test(g.block) && g.block === g.I.licensedNoWork.split("{name}").join(g.name).split("{perm}").join("onlyAuthor"), `T3 ${lang}: no work named → no « (?) »: « ${g.block} »`);
      g = await gate(F01); check(/Zorbland Chronicles/.test(g.block), `T3 ${lang}: a named work is still named: « ${g.block.slice(0, 90)}… »`);
      await page.close(); await page.ctx.close();
    } }

  /* ---------- PZ: a member that lies about its size (declared 10 bytes, 5 000 inside) — refused with the builder's words ---------- */
  { const MK = `
import os, struct, sys, zipfile
src, dst, lie = sys.argv[1], sys.argv[2], sys.argv[3] == "1"
with zipfile.ZipFile(dst, "w") as z:
    z.writestr(zipfile.ZipInfo("mimetype"), "application/vnd.cof.character+zip", compress_type=zipfile.ZIP_STORED)
    for d, _, fs in sorted(os.walk(src)):
        for f in sorted(fs):
            rel = os.path.relpath(os.path.join(d, f), src).replace(os.sep, "/")
            if rel != "mimetype": z.write(os.path.join(d, f), rel, compress_type=zipfile.ZIP_DEFLATED)
    z.writestr("elements/memories/x1/lie.bin", b"A" * 5000, compress_type=zipfile.ZIP_DEFLATED)
if lie:
    b = bytearray(open(dst, "rb").read()); name = b"elements/memories/x1/lie.bin"
    i = b.rfind(b"PK\x01\x02", 0, b.rfind(name)); struct.pack_into("<I", b, i + 24, 10); lho = struct.unpack_from("<I", b, i + 42)[0]; struct.pack_into("<I", b, lho + 22, 10)
    open(dst, "wb").write(bytes(b))
`;
    const mk = (out, lie) => { const f = path.join(WORK, out); const r = py(["-c", MK, path.join(ROOT, "spec", "examples", "01-clara-text-only"), f, lie ? "1" : "0"], WORK); if (r.status !== 0) throw new Error(r.stdout + r.stderr); return f; };
    const LIE = mk("pz-lie.cof", true), OKF = mk("pz-ok.cof", false);
    for (const lang of ["fr", "en"]) {
      const page = await newPage(lang); await page.goto(URL_ + "?lang=" + lang); await page.waitForTimeout(300);
      const d0 = page.dialogs.length; await page.setInputFiles("#fileOpen", LIE); await page.waitForTimeout(1500);
      const said = page.dialogs.slice(d0).join(" | ") + " " + (await page.evaluate(() => (document.querySelector("#refusal") || {}).textContent || ""));
      const want = lang === "fr" ? "trop gros ou trop compressé : elements/memories/x1/lie.bin" : await page.evaluate(() => window.__player.I18N.en.tooBig + " : elements/memories/x1/lie.bin");
      check(said.includes(want) && await page.evaluate(() => !window.__player.P.cof), `PZ ${lang}: the lying member refused at open — « ${said.trim().slice(0, 140)} »`);
      await page.setInputFiles("#fileOpen", OKF); await page.waitForFunction(() => window.__player.P.cof, null, { timeout: 30000 }).catch(() => { });
      check(await page.evaluate(() => !!window.__player.P.cof), `PZ ${lang}: the same file with honest sizes opens`);
      await page.close(); await page.ctx.close();
    } }

  check(!errors.length, "no page error" + (errors.length ? ": " + errors.slice(0, 3).join(" | ") : ""));
  await browser.close(); server.close();
  console.log(good ? "ALL OK" : "SOME CHECKS FAILED"); process.exit(good ? 0 : 1);
})().catch(e => { console.log("FAIL " + (e.stack || e)); process.exit(1); });
