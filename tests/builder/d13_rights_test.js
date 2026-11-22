#!/usr/bin/env node
/* Decision 13 = B (owner, 22 Nov. 2026; hard rule 2, rights of licensed characters): a character whose card says « original » AND names a
   work is written « not original » — never blocked (« COF is permissive, but it warns »).
   1. What is written: example 01 (one character) with « original » + « Star Trek » → the built manifest says original: false and keeps the
      work; the form is unchanged (the box still « original », the work still there); reopening the built file shows it as licensed.
   2. Checks: the `ip-conflict` line is « major » (never an error), names the character, covers every character (a NON-default character
      of example 11 in the same situation is caught); a plainly licensed or plainly original character has no such line.
   3. The window before writing (« Construire le .cof ? » and the other writes that carry the mark): a rights paragraph, apart from the
      « reduced or removed » list — (a) the contradiction (the Checks' sentence), (b) a licensed character with an original one (the owner's
      sentence of 22 Nov., 16:44, with the Identity step's label and its « supprimer » button); absent when every character is plainly licensed or all are original; several
      licensed characters are all named. Cancelling writes nothing.
   4. English: the three strings in English (en is checked; the five dictionaries are checked by i18n_test.js).
   Usage: node tests/builder/d13_rights_test.js [repo-root] [work-dir]. Exit code 1 on any failure. */
const fs = require("fs"), path = require("path"), http = require("http"), { spawnSync } = require("child_process");
const { chromium } = require("playwright");
const ROOT = path.resolve(process.argv[2] || path.join(__dirname, "..", ".."));
const WORK = path.resolve(process.argv[3] || fs.mkdtempSync(path.join(require("os").tmpdir(), "cof-d13-")));
const OWN_WORK = !process.argv[3];
process.on("exit", () => { if (OWN_WORK) try { fs.rmSync(WORK, { recursive: true, force: true }); } catch (e) { } });
fs.mkdirSync(WORK, { recursive: true });
let ok = true;
const check = (cond, msg) => { console.log((cond ? "ok   " : "FAIL ") + msg); ok = ok && !!cond; };
const py = (args, cwd) => spawnSync(process.env.PYTHON || "python3", args, { encoding: "utf8", cwd });
const CLI = path.join(ROOT, "cli");
function pack(ex, out, patch) {
  const src = path.join(WORK, "src-" + path.basename(out, ".cof"));
  fs.rmSync(src, { recursive: true, force: true });
  fs.cpSync(path.join(ROOT, "spec", "examples", ex), src, { recursive: true });   /* cof pack rewrites the manifest: never the repo's copy */
  if (patch) { const mf = path.join(src, "manifest.json"); const m = JSON.parse(fs.readFileSync(mf, "utf8")); patch(m); fs.writeFileSync(mf, JSON.stringify(m, null, 2) + "\n"); }
  const r = py(["-m", "cof_cli.cli", "pack", src, "-o", out], CLI);
  if (r.status !== 0) throw new Error("pack failed: " + r.stdout + r.stderr);
}
const readMan = file => { const r = py(["-c", "import json,sys,zipfile;print(json.dumps(json.loads(zipfile.ZipFile(sys.argv[1]).read('manifest.json'))))", file]); if (r.status !== 0) throw new Error(r.stderr); return JSON.parse(r.stdout); };
const mime = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".json": "application/json", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png", ".webp": "image/webp" };
const server = http.createServer((q, s) => { let f = path.join(ROOT, decodeURIComponent(q.url.split("?")[0])); if (!f.startsWith(ROOT)) { s.writeHead(403); return s.end(); } try { if (fs.statSync(f).isDirectory()) f = path.join(f, "index.html"); } catch (e) {} fs.readFile(f, (e, d) => { if (e) { s.writeHead(404); return s.end(); } s.writeHead(200, { "content-type": mime[path.extname(f)] || "application/octet-stream" }); s.end(d); }); });

/* the owner's sentences (22 Nov., 16:44): the same in the Checks and in the window; the names and the work typed by the user are wrapped in
   first-strong isolates (U+2068 … U+2069, M3 of the review of lot 1) */
const iso = x => "\u2068" + x + "\u2069";
const CHECK_FR = n => `« ${iso(n)} » est déclaré original, mais une œuvre est indiquée (« ${iso("Star Trek")} ») : le fichier sera donc déclaré « non original ». Pour le garder original, retirez l'œuvre dans Identité.`;
const ONE_FR = CHECK_FR("Clara");
const B_FR = (n1, n2) => `« ${iso(n1)} » est déclaré original, mais « ${iso(n2)} » est déclaré personnage d'une franchise / sous droits tiers. Le fichier sera donc déclaré « non original ». Pour le garder original, retirez « ${iso(n2)} » (bouton « supprimer » de sa fiche, étape 1 · Personnage(s)).`;

(async () => {
  const one = path.join(WORK, "one.cof"), duo = path.join(WORK, "duo.cof");
  pack("01-clara-text-only", one); pack("11-duo-clara-martien", duo);
  await new Promise(r => server.listen(0, r)); const URL0 = `http://localhost:${server.address().port}/builder/?nowelcome`;
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 1400, height: 900 }, acceptDownloads: true, locale: "fr-FR" });
  await ctx.route(/^https?:\/\/(?!localhost)/, rt => rt.abort());
  const page = await ctx.newPage(); const errors = [];
  page.on("pageerror", e => errors.push(e.message)); page.on("dialog", d => d.accept().catch(() => {}));
  await page.addInitScript(() => { window.__dl = []; const oc = URL.createObjectURL.bind(URL); URL.createObjectURL = b => { window.__dl.push(b); return oc(b); }; HTMLAnchorElement.prototype.click = function () {}; });
  await page.goto(URL0); await page.waitForTimeout(800);
  await page.evaluate(() => { if (typeof welcomeClose === "function") try { welcomeClose(true); } catch (e) {} if (MODE !== "advanced") setMode("advanced"); });
  const open = async file => { await page.evaluate(() => { window.__prev = S.loadedManifest; }); await page.setInputFiles("#fileOpen", file); await page.waitForFunction(() => S.loadedManifest !== window.__prev && !document.getElementById("busy").classList.contains("on"), null, { timeout: 120000 }); await page.waitForTimeout(400); };
  const build = async out => { await page.evaluate(() => { window.__dl.length = 0; go("build"); }); await page.click("#btnBuild"); await page.waitForSelector("#dlg.on .dbtns .primary", { timeout: 10000 }); await page.click("#dlg.on .dbtns .primary"); await page.waitForFunction(() => window.__dl.some(b => b.type === "application/vnd.cof.character+zip"), null, { timeout: 90000 }); const b64 = await page.evaluate(async () => { const b = window.__dl.filter(x => x.type === "application/vnd.cof.character+zip").pop(); const u = new Uint8Array(await b.arrayBuffer()); let s = ""; for (let i = 0; i < u.length; i += 32768) s += String.fromCharCode.apply(null, u.subarray(i, i + 32768)); return btoa(s); }); fs.writeFileSync(out, Buffer.from(b64, "base64")); return readMan(out); };
  const conflict = () => page.evaluate(() => runChecks().filter(i => i.code === "ip-conflict").map(i => i.sev + "|" + i.msg));
  /* the window of a write, read then cancelled: its rights paragraphs, and whether they sit outside the « reduced or removed » list */
  const dlg = (kind, only) => page.evaluate(async ({ kind, only }) => { S._planOnly = only ? new Set(only) : null; const pr = confirmWrite(kind); let r = null;
    for (let i = 0; i < 200 && !r; i++) { await new Promise(z => setTimeout(z, 50)); const d = document.querySelector("#dlg.on"); if (d) { r = { h: d.querySelector("h3").textContent, rights: [...d.querySelectorAll("[data-wrights]")].map(x => x.textContent), inList: [...d.querySelectorAll(".bsum li")].some(li => /est déclaré original|^Fusion :/.test(li.textContent)), body: d.querySelector(".dbody").textContent }; const c = d.querySelector('.dbtns button[data-v="false"]'); if (c) c.click(); } }
    const res = await pr; S._planOnly = null; return Object.assign(r || {}, { res }); }, { kind, only });

  /* ---------- 1 + 2 + 3a: one character, « original » + a work ---------- */
  await open(one);
  await page.evaluate(() => { const I = S.identities[S.defaultIdentity]; I.name = "Clara"; I.ip = "original"; I.franchise = "Star Trek"; });
  let L = await conflict();
  check(L.length === 1 && L[0] === "major|" + CHECK_FR("Clara"), "Checks: one « major » line naming the character " + JSON.stringify(L));
  check(!(await page.evaluate(() => runChecks().some(i => i.sev === "error"))), "Checks: no error (never blocking)");
  let w = await dlg("cof");
  check(w.h === "Construire le .cof ?" && w.rights.length === 1 && w.rights[0] === ONE_FR && !w.inList && w.res === null, "window (a), one character: the rights paragraph (the Checks' sentence), apart from the list; cancelled " + JSON.stringify(w.rights));
  for (const k of ["player", "png", "soul"]) { w = await dlg(k); check(w.rights.length === 1 && w.rights[0] === ONE_FR, `window « ${w.h} »: the same rights paragraph (the write carries the mark)`); }
  /* cancelling the real button writes nothing */
  await page.evaluate(() => { window.__dl.length = 0; go("build"); }); await page.click("#btnBuild"); await page.waitForSelector("#dlg.on .dbtns .primary", { timeout: 10000 });
  check(await page.evaluate(() => !!document.querySelector("#dlg.on [data-wrights]")), "« Construire » click: the window shows the rights paragraph");
  await page.click('#dlg.on .dbtns button[data-v="false"]'); await page.waitForTimeout(800);
  check(await page.evaluate(() => !window.__dl.some(b => b.type === "application/vnd.cof.character+zip")), "Annuler: nothing written");
  const m1 = await build(path.join(WORK, "one-out.cof"));
  check(m1.tags.ip.original === false && m1.tags.ip.franchise === "Star Trek", "build: original: false, the work kept " + JSON.stringify(m1.tags.ip));
  const form = await page.evaluate(() => { go("identity"); const I = S.identities[S.defaultIdentity]; const sel = document.querySelector('[data-i="ip"]'); return { ip: I.ip, fr: I.franchise, sel: sel && sel.value }; });
  check(form.ip === "original" && form.fr === "Star Trek" && form.sel === "original", "the form unchanged after the build " + JSON.stringify(form));
  await open(path.join(WORK, "one-out.cof"));
  const re = await page.evaluate(() => { const I = S.identities[S.defaultIdentity]; return { ip: I.ip, fr: I.franchise }; });
  check(re.ip !== "original" && re.fr === "Star Trek", "reopened: shown as licensed " + JSON.stringify(re));
  check((await conflict()).length === 0, "reopened: no contradiction left");
  w = await dlg("cof"); check(w.rights.length === 0, "window: a plainly licensed character alone — no rights paragraph (no surprise)");
  /* all original: nothing */
  await page.evaluate(() => { const I = S.identities[S.defaultIdentity]; I.ip = "original"; I.franchise = ""; });
  w = await dlg("cof"); check(w.rights.length === 0 && (await conflict()).length === 0, "all original: no line, no paragraph");
  const m0 = await build(path.join(WORK, "one-orig.cof")); check(m0.tags.ip.original === true, "all original: written original");

  /* ---------- 2 + 3a/b: two characters (example 11) ---------- */
  await open(duo);
  const ids = await page.evaluate(() => Object.keys(S.identities));
  const nondef = await page.evaluate(() => Object.keys(S.identities).find(k => k !== S.defaultIdentity));
  await page.evaluate(k => { const I = S.identities[k]; I.ip = "original"; I.franchise = "Star Trek"; }, nondef);
  const nm = await page.evaluate(k => S.identities[k].name, nondef);
  L = await conflict();
  check(L.length === 1 && L[0] === "major|" + CHECK_FR(nm), "Checks: a NON-default character in the same situation is caught, named " + JSON.stringify(L));
  w = await dlg("cof");
  check(w.rights.length === 1 && w.rights[0] === CHECK_FR(nm) && !w.inList, "window (a), two characters: the contradiction's sentence for that character " + JSON.stringify(w.rights));
  w = await dlg("part", [ids.find(k => k !== nondef)]); check(w.rights.length === 0, "an exported part without that character: no rights paragraph");
  w = await dlg("part", [nondef]); check(w.rights.length === 1 && w.rights[0] === CHECK_FR(nm), "an exported part of that character alone: the same sentence");
  const m2 = await build(path.join(WORK, "duo-out.cof"));
  check(m2.tags.ip.original === false && /Star Trek/.test(m2.tags.ip.franchise || ""), "two characters: the file written « not original », the work kept " + JSON.stringify(m2.tags.ip));
  /* (b): a plainly licensed character with an original one */
  await page.evaluate(k => { const I = S.identities[k]; I.ip = "franchise"; I.franchise = "Zorbland Chronicles"; }, nondef);
  check((await conflict()).length === 0, "(b): no contradiction line (the card is plainly licensed)");
  w = await dlg("cof"); const dn0 = await page.evaluate(() => S.identities[S.defaultIdentity].name);
  check(w.rights.length === 1 && w.rights[0] === B_FR(dn0, nm) && !w.body.includes("Fusion : la mention"), "window (b): the owner's sentence, the Identity step's label, the « supprimer » button (and not the merge line twice) " + JSON.stringify(w.rights));
  check(await page.evaluate(() => { go("identity"); return [...document.querySelectorAll('[data-i="ip"] option')].some(o => o.textContent === "personnage d'une franchise / sous droits tiers") && !!document.querySelector("[data-idel]") && document.querySelector("[data-idel]").textContent === "supprimer" && document.querySelector('#nav [data-step="identity"]').firstChild.textContent.trim() === "1 · Personnage(s)"; }), "the words named exist in the form: the choice's label, the « supprimer » button, the step « 1 · Personnage(s) »");
  /* several licensed: all named; both plainly licensed: nothing */
  await page.evaluate(() => { const I = S.identities[S.defaultIdentity]; I.ip = "original"; I.franchise = "Star Trek"; });
  w = await dlg("cof"); const dn = await page.evaluate(() => S.identities[S.defaultIdentity].name);
  check(w.rights.length === 2 && w.rights[0] === CHECK_FR(dn) && w.rights.some(x => x.includes(`« ${iso(nm)} »`) && x.includes("personnage d'une franchise")), "several licensed characters: one sentence each, all named " + JSON.stringify(w.rights));
  check((await conflict()).length === 1, "and the default character's contradiction is in the Checks");
  await page.evaluate(() => { const I = S.identities[S.defaultIdentity]; I.ip = "franchise"; });
  w = await dlg("cof"); check(!w.rights.some(x => /est déclaré original/.test(x)) && w.rights.every(x => /^Fusion : la mention de licence/.test(x)), "every character plainly licensed: no rights line (no surprise; two different works keep the r33 merge lines, in the same paragraph) " + JSON.stringify(w.rights));
  await page.evaluate(k => { S.identities[k].franchise = "Star Trek"; }, nondef);
  w = await dlg("cof"); check(w.rights.length === 0, "every character plainly licensed, the same work: nothing at all");

  /* ---------- 4: English ---------- */
  await page.evaluate(k => { setLang("en"); const I = S.identities[S.defaultIdentity]; I.ip = "original"; I.franchise = ""; const J = S.identities[k]; J.ip = "original"; J.franchise = "Star Trek"; }, nondef);
  L = await conflict();
  const EN = `“${iso(nm)}” is declared original, but a work is given (“${iso("Star Trek")}”): the file will therefore be declared “not original”. To keep it original, remove the work in Identity.`;
  check(L[0] === "major|" + EN, "en: the Checks line " + JSON.stringify(L));
  w = await dlg("cof"); check(w.rights[0] === EN, "en: the window's line, the same sentence " + JSON.stringify(w.rights));
  await page.evaluate(k => { const J = S.identities[k]; J.ip = "franchise"; }, nondef); w = await dlg("cof"); const dn1 = await page.evaluate(() => S.identities[S.defaultIdentity].name);
  check(w.rights[0] === `“${iso(dn1)}” is declared original, but “${iso(nm)}” is declared a character from a franchise / third-party rights. The file will therefore be declared “not original”. To keep it original, remove “${iso(nm)}” (the “delete” button of its card, step 1 · Character(s)).`, "en: the (b) sentence " + JSON.stringify(w.rights));
  await page.evaluate(() => setLang("fr"));

  check(errors.length === 0, "no page error " + errors.slice(0, 3).join(" | "));
  await browser.close(); server.close(); console.log(ok ? "ALL OK" : "SOME CHECKS FAILED"); process.exit(ok ? 0 : 1);
})().catch(e => { console.log("FAIL " + (e.stack || e)); process.exit(1); });
