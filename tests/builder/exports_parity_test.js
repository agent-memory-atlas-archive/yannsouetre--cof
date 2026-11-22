#!/usr/bin/env node
/* Builder — « carte PNG » and « SOUL.md + IDENTITY.md » write what cof-cli writes (owner's reviewer, 13 Nov., B3).
   On example 10 (Clara) and on a copy whose default preset applies a card personality with a personal, a secret and a dangerous psyche
   node: the builder's downloads, with the confirmation's boxes left as they are (the defaults) and all ticked, are compared with
   `cof export --format png` (the card read back from the PNG) and `cof export --format soul` with the same --keep-* flags; the
   confirmation says the psyche is added (« Qui elle est ») and lists the personal / dangerous / secret nodes as boxes.
   Usage: node tests/builder/exports_parity_test.js [repo-root] [work-dir]. Exit code 1 on any failure. */
const fs = require("fs"), path = require("path"), http = require("http"), os = require("os"), { spawnSync } = require("child_process");
const { chromium } = require("playwright");
const ROOT = path.resolve(process.argv[2] || path.join(__dirname, "..", ".."));
const OWN_WORK = !process.argv[3];
const WORK = path.resolve(process.argv[3] || fs.mkdtempSync(path.join(os.tmpdir(), "cof-exports-parity-")));
fs.mkdirSync(WORK, { recursive: true });
let ok = true;
const check = (cond, msg) => { console.log((cond ? "ok   " : "FAIL ") + msg); ok = ok && !!cond; };
const py = (args, cwd) => spawnSync(process.env.PYTHON || "python3", args, { encoding: "utf8", cwd: cwd || path.join(ROOT, "cli") });
function folder(name, edit) {
  const d = path.join(WORK, name); fs.rmSync(d, { recursive: true, force: true });
  fs.cpSync(path.join(ROOT, "spec", "examples", "10-clara-mercier"), d, { recursive: true });
  if (edit) edit(d);
  const out = path.join(WORK, name + ".cof"); const r = py(["-m", "cof_cli.cli", "pack", d, "-o", out, "--force"]); if (r.status !== 0) throw new Error(r.stdout + r.stderr);
  return { dir: d, cof: out };
}
const CLARA = folder("clara");
const CARD = folder("clara-card", d => {
  const mp = path.join(d, "manifest.json"), m = JSON.parse(fs.readFileSync(mp, "utf8"));
  const cardPreset = Object.keys(m.presets).find(p => { const v = (m.presets[p].slots || {}).personality || []; return v.some(x => m.elements.personality.variants[x] && m.elements.personality.variants[x].card); });
  const cardVid = m.elements.personality.variants[Object.keys(m.elements.personality.variants).find(x => m.elements.personality.variants[x].card)] ? Object.keys(m.elements.personality.variants).find(x => m.elements.personality.variants[x].card) : null;
  m.presets.default.slots.personality = [cardVid];
  const V = m.presets.default.slots.psyche || [];
  const set = (vid, f) => { const p = path.join(d, m.elements.psyche.variants[vid].node); const n = JSON.parse(fs.readFileSync(p, "utf8")); Object.assign(n, f); fs.writeFileSync(p, JSON.stringify(n, null, 2)); };
  set(V[1], { visibility: "personal" }); set(V[2], { disclosure: "secret" }); set(V[3], { risk: "dangerous" });
  fs.writeFileSync(mp, JSON.stringify(m, null, 2)); void cardPreset;
});
const mime = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".json": "application/json", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png", ".webp": "image/webp" };
const server = http.createServer((q, s) => { let f = path.join(ROOT, decodeURIComponent(q.url.split("?")[0])); if (!f.startsWith(ROOT)) { s.writeHead(403); return s.end(); } try { if (fs.statSync(f).isDirectory()) f = path.join(f, "index.html"); s.writeHead(200, { "content-type": mime[path.extname(f)] || "application/octet-stream" }); s.end(fs.readFileSync(f)); } catch (e) { s.writeHead(404); s.end(); } });
const cliCard = (dir, flags) => { const out = path.join(WORK, "cli.png"); const r = py(["-m", "cof_cli.cli", "export", dir, "--format", "png", "-o", out, ...flags]); if (r.status !== 0) throw new Error(r.stdout + r.stderr);
  const j = py(["-c", "import json,sys;from cof_cli.convert import read_card_from_png;print(json.dumps(read_card_from_png(open(sys.argv[1],'rb').read()),ensure_ascii=False))", out]); fs.rmSync(out, { force: true }); return JSON.parse(j.stdout); };
const cliSoul = (dir, flags) => { const out = path.join(WORK, "cli-soul"); fs.rmSync(out, { recursive: true, force: true }); const r = py(["-m", "cof_cli.cli", "export", dir, "--format", "soul", "-o", out, ...flags]); if (r.status !== 0) throw new Error(r.stdout + r.stderr);
  const o = { soul: fs.readFileSync(path.join(out, "SOUL.md"), "utf8"), identity: fs.readFileSync(path.join(out, "IDENTITY.md"), "utf8") }; fs.rmSync(out, { recursive: true, force: true }); return o; };
(async () => {
  await new Promise(r => server.listen(0, r)); const browser = await chromium.launch();
  const errors = [];
  const page = await browser.newPage({ viewport: { width: 1400, height: 900 }, locale: "fr-FR" });   // the builder in French (J14: it follows the browser)
  page.on("pageerror", e => errors.push(e.message)); page.on("dialog", d => d.accept().catch(() => {}));
  await page.addInitScript(() => { window.__dl = []; const oc = URL.createObjectURL.bind(URL); URL.createObjectURL = b => { window.__dl.push(b); return oc(b); }; HTMLAnchorElement.prototype.click = function () {}; });
  await page.goto(`http://localhost:${server.address().port}/builder/?nowelcome`); await page.waitForTimeout(700);
  const openCof = async file => { await page.evaluate(() => { S.loadedManifest = null; }); await page.setInputFiles("#fileOpen", file); await page.waitForFunction(() => S.loadedManifest, null, { timeout: 60000 }); await page.waitForTimeout(1200); };
  const exportVia = async (btn, tickAll) => {
    await page.evaluate(() => { window.__dl.length = 0; go("build"); });
    await page.evaluate(b => document.querySelector(b).click(), btn);
    await page.waitForSelector("#dlg.on .dbtns .primary", { timeout: 30000 });
    const plan = await page.evaluate(() => ({ text: document.querySelector("#dlg.on .dbody").innerText, tech: (() => { const d = document.querySelector("#dlg.on [data-wtech]"); return d && !d.open && d.querySelector("summary").textContent === "Détails techniques" ? d.textContent : ""; })(), items: [...document.querySelectorAll("#dlg.on [data-wkeep]")].map(c => [c.dataset.wkeep, c.checked, c.disabled]) }));
    if (tickAll) await page.evaluate(() => document.querySelectorAll("#dlg.on [data-wkeep]").forEach(c => { if (!c.disabled && !c.checked && c.dataset.wkeep !== "intimate") c.click(); }));
    await page.click("#dlg.on .dbtns .primary");
    await page.waitForFunction(() => window.__dl.length > 0, null, { timeout: 60000 }); await page.waitForTimeout(400);
    const blobs = await page.evaluate(async () => Promise.all(window.__dl.map(async b => { const u = new Uint8Array(await b.arrayBuffer()); let s = ""; for (let i = 0; i < u.length; i += 32768) s += String.fromCharCode.apply(null, u.subarray(i, i + 32768)); return { type: b.type, b64: btoa(s) }; })));
    return { plan, blobs: blobs.map(x => ({ type: x.type, buf: Buffer.from(x.b64, "base64") })) };
  };
  const builderCard = buf => { const f = path.join(WORK, "b.png"); fs.writeFileSync(f, buf); const j = py(["-c", "import json,sys;from cof_cli.convert import read_card_from_png;print(json.dumps(read_card_from_png(open(sys.argv[1],'rb').read()),ensure_ascii=False))", f]); fs.rmSync(f, { force: true }); return JSON.parse(j.stdout); };
  for (const [name, F] of [["example 10", CLARA], ["card preset with personal / secret / dangerous nodes", CARD]]) {
    await openCof(F.cof);
    for (const all of [false, true]) {
      const flags = all ? ["--keep-personal", "--keep-dangerous", "--keep-secrets"] : [];
      let r = await exportVia("#btnExportPng", all);
      const png = r.blobs.find(b => b.buf[0] === 0x89);
      const bc = builderCard(png.buf), cc = cliCard(F.dir, flags);
      for (const c of [bc, cc]) if (c && c.data) { delete c.data.creation_date; delete c.data.modification_date; }
      const same = JSON.stringify(bc) === JSON.stringify(cc);
      if (!same) { const keys = [...new Set([...Object.keys(bc.data || {}), ...Object.keys(cc.data || {})])].filter(k => JSON.stringify((bc.data || {})[k]) !== JSON.stringify((cc.data || {})[k])); console.log("   differing keys:", keys.join(", "), keys.slice(0, 2).map(k => "\n   B " + JSON.stringify((bc.data || {})[k]).slice(0, 300) + "\n   C " + JSON.stringify((cc.data || {})[k]).slice(0, 300)).join("")); }
      check(same, `${name}${all ? " (all kept)" : ""}: the builder's PNG card = cof export --format png ${flags.join(" ")}`);
      if (!all) check(/Qui elle est/.test(r.plan.text) && !/cof export|--keep-/.test(r.plan.text) && /cof export --format png/.test(r.plan.tech), `${name}: the PNG confirmation says the psyche is added; the command is named only in the folded « Détails techniques » line (${r.plan.tech.slice(0, 80)})`);
      if (name !== "example 10" && !all) check(["personal", "dangerous", "secret"].every(k => r.plan.items.some(([id, c, d]) => id === k && !c && !d)), `${name}: personal, dangerous and secret nodes are boxes, unticked ` + JSON.stringify(r.plan.items));
      r = await exportVia("#btnExportSoul", all);
      const txt = r.blobs.map(b => b.buf.toString("utf8")); const cs = cliSoul(F.dir, flags);
      check(txt[0] === cs.soul, `${name}${all ? " (all kept)" : ""}: SOUL.md = cof export --format soul ${flags.join(" ")}`);
      check(txt[1] === cs.identity, `${name}${all ? " (all kept)" : ""}: IDENTITY.md = cof export --format soul`);
      if (txt[0] !== cs.soul) { const a = txt[0].split("\n"), b = cs.soul.split("\n"); const i = a.findIndex((x, k) => x !== b[k]); console.log("   first diff line", i, "\n   B", JSON.stringify(a[i]), "\n   C", JSON.stringify(b[i])); }
      if (txt[1] !== cs.identity) console.log("   B", JSON.stringify(txt[1]), "\n   C", JSON.stringify(cs.identity));
    }
  }
  check(errors.length === 0, "no page errors " + errors.join(" | "));
  await browser.close(); server.close();
  if (OWN_WORK) fs.rmSync(WORK, { recursive: true, force: true });
  console.log(ok ? "ALL OK" : "SOME CHECKS FAILED"); process.exit(ok ? 0 : 1);
})().catch(e => { console.error(e); process.exit(1); });
