#!/usr/bin/env node
/* Builder — review of 13 November 2026, end to end across tools (ED-01…ED-16): the builder side of the findings.
   Usage: node tests/builder/e2e_review_test.js [repo-root] [work-dir]. Exit code 1 on any failure. Needs python with
   cof-cli importable from cli/ (it packs copies of example 10, never the example itself). */
const fs = require("fs"), path = require("path"), http = require("http"), { spawnSync } = require("child_process");
const { chromium } = require("playwright");
const ROOT = path.resolve(process.argv[2] || path.join(__dirname, "..", ".."));
const WORK = path.resolve(process.argv[3] || fs.mkdtempSync(path.join(require("os").tmpdir(), "cof-e2e-")));
const OWN_WORK = !process.argv[3];   // made here: removed when the run ends (it can weigh hundreds of MB); a folder given by the caller is kept
process.on("exit", () => { if (OWN_WORK) try { fs.rmSync(WORK, { recursive: true, force: true }); } catch (e) { } });
fs.mkdirSync(WORK, { recursive: true });
let ok = true;
const check = (cond, msg) => { console.log((cond ? "ok   " : "FAIL ") + msg); ok = ok && !!cond; };
const py = (args, cwd) => spawnSync(process.env.PYTHON || "python3", args, { encoding: "utf8", cwd: cwd || path.join(ROOT, "cli"), maxBuffer: 1 << 26 });
const CLARA = path.join(ROOT, "spec", "examples", "10-clara-mercier");
const rj = p => JSON.parse(fs.readFileSync(p, "utf8")), wj = (p, o) => fs.writeFileSync(p, JSON.stringify(o, null, 1));
/* a copy of example 10, edited by `fn(dir, manifest)`, packed into WORK/<name>.cof */
function fixture(name, fn) {
  const d = path.join(WORK, name); fs.rmSync(d, { recursive: true, force: true }); fs.cpSync(CLARA, d, { recursive: true });
  const m = rj(path.join(d, "manifest.json")); fn && fn(d, m); wj(path.join(d, "manifest.json"), m);
  const out = path.join(WORK, name + ".cof"); const r = py(["-m", "cof_cli.cli", "pack", d, "-o", out]); if (r.status !== 0) throw new Error(r.stdout + r.stderr);
  fs.rmSync(d, { recursive: true, force: true }); return out;
}
const zipJson = (file, member) => JSON.parse(py(["-c", "import sys,zipfile;sys.stdout.write(zipfile.ZipFile(sys.argv[1]).read(sys.argv[2]).decode('utf-8'))", file, member]).stdout);
const zipNames = file => JSON.parse(py(["-c", "import sys,json,zipfile;print(json.dumps(zipfile.ZipFile(sys.argv[1]).namelist()))", file]).stdout);
const mime = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".json": "application/json", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png", ".webp": "image/webp" };
const server = http.createServer((q, s) => { let f = path.join(ROOT, decodeURIComponent(q.url.split("?")[0])); if (!f.startsWith(ROOT)) { s.writeHead(403); return s.end(); } try { if (fs.statSync(f).isDirectory()) f = path.join(f, "index.html"); s.writeHead(200, { "content-type": mime[path.extname(f)] || "application/octet-stream" }); s.end(fs.readFileSync(f)); } catch (e) { s.writeHead(404); s.end(); } });
let browser, BASE;
async function newPage(lang) {
  const page = await browser.newPage({ viewport: { width: 1400, height: 900 } });
  page.errors = []; page.on("pageerror", e => page.errors.push(e.message)); page.on("dialog", d => d.accept().catch(() => {}));
  await page.addInitScript(l => { try { if (!sessionStorage.getItem("seeded")) { sessionStorage.setItem("seeded", "1"); localStorage.clear(); localStorage.setItem("cof-lang", l); localStorage.setItem("cof-mode", "advanced"); } } catch (e) {}
    window.__dl = []; const oc = URL.createObjectURL.bind(URL); URL.createObjectURL = b => { window.__dl.push(b); return oc(b); }; HTMLAnchorElement.prototype.click = function () {}; }, lang || "en");
  await page.goto(`${BASE}/builder/?nowelcome`); await page.waitForTimeout(600);
  return page;
}
async function openCof(page, file) {
  await page.setInputFiles("#fileOpen", file); await page.waitForFunction(() => S.loadedManifest, null, { timeout: 60000 }); await page.waitForTimeout(1200);
  for (let k = 0; k < 5 && await page.$("#dlg.on"); k++) { const bs = await page.$$("#dlg.on .dbtns button"); await bs[0].click(); await page.waitForTimeout(200); }
}
/* build with the purge `purge` (none / allaud / norisk / both); returns {file, confirm} */
async function build(page, out, purge) {
  await page.evaluate(() => { window.__dl.length = 0; go("build"); }); await page.waitForTimeout(200);
  if (purge) await page.selectOption("#b_purge", purge);
  await page.click("#btnBuild"); await page.waitForSelector("#dlg.on .dbtns .primary", { timeout: 10000 });
  const confirm = await page.textContent("#dlg.on"); await page.click("#dlg.on .dbtns .primary");
  await page.waitForFunction(() => window.__dl.some(b => b.type === "application/vnd.cof.character+zip"), null, { timeout: 90000 });
  const b64 = await page.evaluate(async () => { const b = window.__dl.filter(x => x.type === "application/vnd.cof.character+zip").pop(); const u = new Uint8Array(await b.arrayBuffer()); let s = ""; for (let i = 0; i < u.length; i += 32768) s += String.fromCharCode.apply(null, u.subarray(i, i + 32768)); return btoa(s); });
  fs.writeFileSync(out, Buffer.from(b64, "base64")); return { file: out, confirm };
}
const validate = file => py(["-m", "cof_cli.cli", "validate", file]);

/* ED-02 fixture: an explicit lived memory with no media (the player's), adult default preset, sexual usage allowed */
function explicitText(d, m) {
  m.elements.memories.variants.ev99 = { kind: "moment", label: "intimate night", memory: "elements/memories/ev99/memory.json", nudity: true, age: { value: 29, unit: "years" } };
  m.presets.default.slots.memories.push("ev99"); m.presets.default.permissions_override = Object.assign(m.presets.default.permissions_override || {}, { allowSexualUsage: true }); m.tags.content = ["nudity", "sexual"];
  fs.mkdirSync(path.join(d, "elements/memories/ev99"), { recursive: true });
  wj(path.join(d, "elements/memories/ev99/memory.json"), { gist: { en: "An intimate night." }, explicit: "intimate", when: { age: { value: 29, unit: "years" } }, who: [{ identity: "self", shown: true }], origin: "lived", visibility: "canon", disclosure: "open" });
}

(async () => {
  await new Promise(r => server.listen(0, r)); BASE = `http://localhost:${server.address().port}`; browser = await chromium.launch();

  // ---- ED-02 / ED-13: « all audiences » removes an explicit memory without media whole, says so, and clears the rights and tags
  {
    const input = fixture("ed02", explicitText);
    const page = await newPage("en"); await openCof(page, input);
    const { file, confirm } = await build(page, path.join(WORK, "ed02-out.cof"), "allaud");
    check(/1 explicit memory\(ies\) without media removed whole/.test(confirm) && /allowSexualUsage becomes “no”/.test(confirm), "ED-02: the confirmation says exactly what the purge removes");
    const m = zipJson(file, "manifest.json");
    check(!m.elements.memories.variants.ev99 && !m.presets.default.slots.memories.includes("ev99") && !zipNames(file).some(n => n.startsWith("elements/memories/ev99/")), "ED-02: the explicit memory without media left whole");
    check(m.presets.default.permissions_override.allowSexualUsage === false && !m.tags.content.some(c => c === "nudity" || c === "sexual"), "ED-13: allowSexualUsage false, nudity and sexual dropped (= cof extract --all-audiences)");
    check(/^OK/m.test(validate(file).stdout), "ED-02: the purged build validates");
    check(page.errors.length === 0, "ED-02: no page error " + page.errors.join(" | "));
    await page.close();
  }

  // ---- ED-03: the Checks warn, like cof validate, when nudity / sexual content is declared and every preset is a minor
  {
    const input = fixture("ed03", (d, m) => { m.tags.content = ["sexual"]; for (const p of Object.values(m.presets)) p.age_override = { value: 12, unit: "years" }; });
    const v = validate(input).stdout;
    check(/every preset is a minor/.test(v), "ED-03: cof validate warns");
    const page = await newPage("en"); await openCof(page, input);
    const msgs = await page.evaluate(() => runChecks().map(i => i.sev + " " + i.msg));
    check(msgs.some(x => /^major The declared content says sexual, but every preset is a minor \(ages 12\)/.test(x)), "ED-03: the builder's Checks give the same warning");
    await page.close();
  }

  // ---- ED-05: the player writes the same COF.md as the builder for the same manifest (1.2, psyche section, 1.2 footer)
  {
    const m = rj(path.join(CLARA, "manifest.json"));
    const b = await newPage("en"), pl = await browser.newPage();
    await pl.goto(`${BASE}/player/`); await pl.waitForTimeout(500);
    const fromB = await b.evaluate(mm => selfDescription(mm), m), fromP = await pl.evaluate(mm => selfDescription(mm), m);
    check(fromB === fromP && /\*\*Psyche\*\*/.test(fromP) && /for COF 1\.2;/.test(fromP), "ED-05: player COF.md === builder COF.md (psyche section, COF 1.2 footer)");
    const m11 = JSON.parse(JSON.stringify(m)); m11.cof = "1.1"; delete m11.elements.psyche;
    check(await b.evaluate(mm => selfDescription(mm), m11) === await pl.evaluate(mm => selfDescription(mm), m11), "ED-05: the same for a 1.1 file without psyche");
    await b.close(); await pl.close();
  }

  // ---- ED-12: the Checks line on personal memories and nodes follows the « drop personal » box
  {
    const input = fixture("ed12", d => { for (const [cat, vid, f] of [["memories", "ev1", "memory.json"], ["psyche", "val3", "psyche-node.json"]]) { const p = path.join(d, "elements", cat, vid, f); const n = rj(p); n.visibility = "personal"; wj(p, n); } });
    const page = await newPage("en"); await openCof(page, input);
    const msgs = async () => page.evaluate(() => runChecks().map(i => i.msg).join("\n"));
    const m1 = await msgs();
    check(await page.evaluate(() => !document.querySelector("#b_mem_droppers").checked) && /personal memory\(ies\) \(a user's data\): included in the build/.test(m1) && /personal node \(a user's data\): included in the build/.test(m1), "ED-12: box unticked (the file holds personal data) → the Checks say they are included");
    await page.evaluate(() => { const c = document.querySelector("#b_mem_droppers"); c.click(); });
    const m2 = await msgs();
    check(/dropped at build/i.test(m2) && !/included in the build/.test(m2), "ED-12: box ticked → the Checks say they are dropped");
    await page.close();
  }

  // ---- ED-14: the builder's .charx import takes the rendered psyche out of the personality, like cof import, and says where it is
  {
    const src = fixture("ed14");
    const cx = path.join(WORK, "ed14.charx"); const r = py(["-m", "cof_cli.cli", "export", "--format", "charx", src, "-o", cx]);
    const x = JSON.parse(py(["-c", "import sys,zipfile;sys.stdout.write(zipfile.ZipFile(sys.argv[1]).read('x_cof.json').decode())", cx]).stdout);
    const page = await newPage("en"); await page.evaluate(() => welcomeOpen()); await page.setInputFiles("#welcome [data-wcardfile]", cx); await page.waitForTimeout(2500);
    const st = await page.evaluate(() => ({ dlg: document.querySelector("#dlg.on")?.innerText || "", cards: Object.values(S.elements.personality?.variants || {}).map(v => JSON.stringify(v._raw || v.card || v)).join(" ") }));
    const first = String(x.psyche_text || "").split("\n").find(l => l.trim().length > 30) || "@@none@@";
    check(r.status === 0 && x.psyche_text && !st.cards.includes(first.trim().slice(0, 40)), "ED-14: the rendered « Who she is » text is not kept in the card's personality");
    check(/does not rebuild psyche nodes from a \.charx/.test(st.dlg), "ED-14: the import says where the psyche still is (the original .cof, or cof import)");
    check(page.errors.length === 0, "ED-14: no page error " + page.errors.join(" | "));
    await page.close();
  }

  // ---- ED-15: the player shows a kit portrait, marked as a stand-in, for a character without a picture (not for a minor)
  {
    const textOnly = (name, age) => { const src = path.join(WORK, name); fs.rmSync(src, { recursive: true, force: true }); fs.cpSync(path.join(ROOT, "spec", "examples", "01-clara-text-only"), src, { recursive: true });
      const mp = path.join(src, "manifest.json"), m = rj(mp); m.presets.default.age_override.value = age; wj(mp, m);
      const out = path.join(WORK, name + ".cof"); const r = py(["-m", "cof_cli.cli", "pack", src, "-o", out]); if (r.status !== 0) throw new Error(r.stdout + r.stderr); fs.rmSync(src, { recursive: true, force: true }); return out; };
    const adult = textOnly("ed15", 34), minor = textOnly("ed15-minor", 12);
    for (const [lang, file, want] of [["fr", adult, "image d'attente"], ["en", adult, "stand-in image"], ["ja", adult, "仮の画像"], ["en", minor, null]]) {
      const pl = await browser.newPage(); pl.errors = []; pl.on("pageerror", e => pl.errors.push(e.message));
      await pl.addInitScript(l => { try { localStorage.setItem("cof-lang", l); } catch (e) {} }, lang);
      await pl.goto(`${BASE}/player/`); await pl.waitForTimeout(400);
      await pl.setInputFiles("#fileOpen", file); await pl.waitForFunction(() => window.__player && window.__player.P.cof, null, { timeout: 60000 }); await pl.waitForTimeout(600);
      const st = await pl.evaluate(() => ({ kit: document.querySelector("#portrait").classList.contains("kit"), img: !!document.querySelector("#portrait img"), tag: document.querySelector("#portraitTag").hidden ? "" : document.querySelector("#portraitTag").textContent }));
      if (want) check(st.kit && st.img && st.tag === want, `ED-15: player (${lang}) — no picture: a kit portrait marked « ${st.tag} »`);
      else check(!st.kit && !st.img && !st.tag, "ED-15: player — a minor preset gets no kit portrait (the kit's figures are adults)");
      check(pl.errors.length === 0, "ED-15: no page error " + pl.errors.join(" | "));
      await pl.close();
    }
  }

  // ---- ED-16: the « Who she is » scaffolding in Japanese, the builder's copy = psyche.py (cof psyche text)
  {
    const input = fixture("ed16", (d, m) => { for (const v of Object.values(m.elements.personality.variants)) v.language = "ja"; });
    const r = py(["-m", "cof_cli.cli", "psyche", "text", input, "--preset", "default"]);
    const page = await newPage("ja"); await openCof(page, input);
    const got = await page.evaluate(() => psypSoul("default", false, false)[0]);
    check(r.status === 0 && /^## 彼女という人/.test(r.stdout) && !/Rendered from/.test(r.stdout), "ED-16: cof psyche text writes the Japanese scaffolding");
    check(got.trim() === r.stdout.trim(), "ED-16: the builder renders the same Japanese text as psyche.py");
    await page.close();
  }

  await browser.close(); server.close(); console.log(ok ? "ALL OK" : "SOME CHECKS FAILED"); process.exit(ok ? 0 : 1);
})().catch(e => { console.error(e); process.exit(1); });
