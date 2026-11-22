#!/usr/bin/env node
/* lot 14, H1 (owner's file roboplouf.cof, 17 Nov.): what is removed is really removed, and no archive member is written twice.
   Guided mode: a recording added, « retirer », the same file added again (twice) → one voice sample, one member; an image added,
   « retirer », another one added → the removed image's bytes are nowhere in the archive; a memory's image removed while editing
   it, and a whole memory with its image removed → their bytes are nowhere either. Advanced mode: the same sample, clip and video
   file added twice to one variant → distinct paths and ids, two members each. A forced bad state (two assets, one path; an asset
   nothing refers to) → the build still gives a valid archive: the entries of one path merged, every other asset kept. Every built file is validated with this CLI and the released 1.2.2 CLI.
   Usage: node tests/builder/removal_test.js [repo-root]. Exit code 1 on any failure. */
const fs = require("fs"), path = require("path"), http = require("http"), os = require("os"), crypto = require("crypto");
const { spawnSync } = require("child_process");
const { chromium } = require("playwright");
const ROOT = path.resolve(process.argv[2] || path.join(__dirname, "..", ".."));
const WORK = fs.mkdtempSync(path.join(os.tmpdir(), "cof-removal-"));
process.on("exit", () => { try { fs.rmSync(WORK, { recursive: true, force: true }); } catch (e) { } });
const REL_CLI = process.env.COF_REL_CLI || path.join(ROOT, "..", "cof-psyche", "cli");
/* lot 15: the released CLI is imported from its folder (cwd) — `-I` used to skip that folder and run the editable install (1.2.0); its version is checked once */
if (fs.existsSync(path.join(REL_CLI, "cof_cli"))) { const vv = spawnSync(process.env.PYTHON || "python3", ["-m", "cof_cli.cli", "--version"], { encoding: "utf8", cwd: REL_CLI }); if (!/^cof-cli 1\.2\.2\b/.test((vv.stdout || "").trim())) { console.log("FAIL the released CLI in " + REL_CLI + " is not 1.2.2: " + (vv.stdout + vv.stderr).trim()); process.exit(1); } else console.log("ok   the released CLI is " + vv.stdout.trim()); }
let ok = true;
const check = (c, m) => { console.log((c ? "ok   " : "FAIL ") + m); ok = ok && !!c; };
const py = (a, cwd) => spawnSync(process.env.PYTHON || "python3", a, { encoding: "utf8", cwd: cwd || path.join(ROOT, "cli") });
const EX = path.join(ROOT, "spec", "examples");
const IMG_GONE = path.join(EX, "03-clara-photos", "elements", "appearance", "b1", "body.back.jpg");
const IMG_KEPT = path.join(EX, "03-clara-photos", "elements", "appearance", "b1", "body.front.jpg");
const IMG_MEM1 = path.join(EX, "03-clara-photos", "elements", "appearance", "b1", "body.left.jpg");
const IMG_MEM2 = path.join(EX, "03-clara-photos", "elements", "appearance", "f1", "head.right.closeup.jpg");
const MP3 = path.join(EX, "10-clara-mercier", "elements", "voice", "v1", "samples", "clara-mercier.mp3");
const BVH = path.join(EX, "10-clara-mercier", "elements", "motion", "m1", "clips", "walk-feminine.bvh");
const mime = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".json": "application/json", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png", ".webp": "image/webp", ".jpg": "image/jpeg", ".mp3": "audio/mpeg" };
const server = http.createServer((q, s) => { let f = path.join(ROOT, decodeURIComponent(q.url.split("?")[0].split("#")[0])); if (!f.startsWith(ROOT)) { s.writeHead(403); return s.end(); } try { if (fs.statSync(f).isDirectory()) f = path.join(f, "index.html"); const b = fs.readFileSync(f); s.writeHead(200, { "content-type": mime[path.extname(f)] || "application/octet-stream" }); s.end(b); } catch (e) { s.writeHead(404); s.end(); } });
/* the archive's members, read from the zip's central directory (duplicates included: a reader that dedupes would hide the bug) */
function members(file) { const b = fs.readFileSync(file); let e = b.length - 22; while (e > 0 && b.readUInt32LE(e) !== 0x06054b50) e--; const n = b.readUInt16LE(e + 10); let o = b.readUInt32LE(e + 16); const out = [];
  for (let i = 0; i < n; i++) { const nl = b.readUInt16LE(o + 28), xl = b.readUInt16LE(o + 30), cl = b.readUInt16LE(o + 32); out.push(b.slice(o + 46, o + 46 + nl).toString("utf8")); o += 46 + nl + xl + cl; } return out; }
const sha = buf => crypto.createHash("sha256").update(buf).digest("hex");
const COF_OK = p => /^(?!\/)(?!.*\.\.)[A-Za-z0-9._\/-]+$/.test(p);   /* the CLI's SAFE_PATH (M6) */
/* the text of one member, or "" (D8) */
function zread(file, name) { const r = py(["-c", "import zipfile,sys\nz=zipfile.ZipFile(sys.argv[1])\ntry: sys.stdout.write(z.read(sys.argv[2]).decode('utf-8'))\nexcept KeyError: pass", file, name]); return r.stdout; }
function validate(file, tag) { let v = py(["-m", "cof_cli.cli", "validate", file]); const er = r => (r.stdout + r.stderr).split("\n").filter(l => /ERROR|Traceback|Error:/.test(l)).join(" | ").slice(0, 400);
  check(v.status === 0, tag + ": valid with this CLI " + (v.status ? er(v) : ""));
  if (fs.existsSync(path.join(REL_CLI, "cof_cli"))) { v = py(["-m", "cof_cli.cli", "validate", file], REL_CLI); check(v.status === 0, tag + ": valid with the released 1.2.2 CLI " + (v.status ? er(v) : "")); } }
function unpackAll(file) { const d = path.join(WORK, "unz-" + path.basename(file)); fs.rmSync(d, { recursive: true, force: true }); py(["-m", "cof_cli.cli", "unpack", file, "-o", d]);
  const hashes = new Set(); const walk = p => { for (const n of fs.readdirSync(p)) { const f = path.join(p, n); if (fs.statSync(f).isDirectory()) walk(f); else hashes.add(sha(fs.readFileSync(f))); } }; walk(d);
  return { d, m: JSON.parse(fs.readFileSync(path.join(d, "manifest.json"), "utf8")), hashes }; }

(async () => {
  await new Promise(r => server.listen(0, r)); const BASE = `http://localhost:${server.address().port}`;
  const browser = await chromium.launch(); const errors = [];
  const open = async q => { const ctx = await browser.newContext({ viewport: { width: 1440, height: 1000 } }); await ctx.route(/^https?:\/\/(?!localhost)/, rt => rt.abort());
    await ctx.addInitScript(() => { try { if (!sessionStorage.getItem("seeded")) { sessionStorage.setItem("seeded", "1"); localStorage.clear(); localStorage.setItem("cof-lang", "fr"); } } catch (e) { } window.__dl = []; const oc = URL.createObjectURL.bind(URL); URL.createObjectURL = b => { window.__dl.push(b); return oc(b); }; HTMLAnchorElement.prototype.click = function () { }; });
    const p = await ctx.newPage(); p.on("pageerror", e => errors.push(e.message)); p.on("dialog", d => d.accept().catch(() => { })); await p.goto(BASE + "/builder/" + (q || "")); await p.waitForTimeout(300); p.ctx = ctx; return p; };
  const W = p => p.waitForTimeout(120);
  const ans = async (p, id, v) => { await p.fill("#gq_" + id, v); await p.click("#welcome [data-gok]"); await W(p); };
  const pick = async (p, v) => { await p.click(`#welcome .gcur [data-gch="${v}"]`); await W(p); };
  const skip = async p => { await p.click("#welcome .gcur [data-gskip]"); await W(p); };
  const next = async p => { await p.click("#welcome [data-gnext]"); await W(p); };
  const getCof = async (p, out) => { await p.waitForFunction(() => window.__dl.some(b => b.type === "application/vnd.cof.character+zip"), null, { timeout: 60000 });
    const b64 = await p.evaluate(async () => { const b = window.__dl.filter(x => x.type === "application/vnd.cof.character+zip").pop(); const u = new Uint8Array(await b.arrayBuffer()); let s = ""; for (let i = 0; i < u.length; i += 32768) s += String.fromCharCode.apply(null, u.subarray(i, i + 32768)); return btoa(s); });
    fs.writeFileSync(out, Buffer.from(b64, "base64")); };
  const dropOn = (p, sel, file, name, type) => p.evaluate(([sel, b, name, type]) => { const z = document.querySelector(sel); const s = atob(b); const u = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) u[i] = s.charCodeAt(i); const dt = new DataTransfer(); dt.items.add(new File([u], name, { type })); z.dispatchEvent(new DragEvent("drop", { dataTransfer: dt, bubbles: true, cancelable: true })); }, [sel, file ? fs.readFileSync(file).toString("base64") : Buffer.from("not audio").toString("base64"), name, type]);
  const keepImages = p => p.evaluate(() => { $("#b_maxside").value = "0"; $("#b_imgfmt").value = "keep"; });   /* images written as loaded, so their bytes can be looked for */

  /* ---------- 1. guided mode ---------- */
  const p = await open("?guide"); await keepImages(p);
  await p.fill("#gq_name", "Roboplouf"); await p.press("#gq_name", "Enter"); await W(p); await pick(p, "human"); await p.click("#welcome .gcur [data-gok]"); await W(p);   /* lot 1 of 1.2.3.1: shape, then the age card */ await pick(p, "fiction"); await next(p);
  await ans(p, "desc", "Un petit robot qui fait des bulles."); await skip(p); await skip(p); await next(p);
  /* Apparence: an image added, « retirer », another added */
  await p.setInputFiles("#welcome [data-gimgfile]", IMG_GONE); await p.waitForTimeout(700);
  const gone0 = await p.evaluate(() => S.assets.filter(a => a.role === "view").map(a => a.path));
  await p.click("#welcome [data-gimgdel]"); await W(p);
  const st1 = await p.evaluate(p0 => ({ assets: S.assets.filter(a => a.role === "view").length, file: p0.some(x => S.files.has(x)) }), gone0);
  check(gone0.length === 1 && st1.assets === 0 && !st1.file, "guided Apparence « retirer »: the image's asset and file are gone (" + gone0.join() + ")");
  /* H4 (lot 14): the image goes in through the drop zone (same handler as the file field) */
  { const z = await p.evaluate(() => { const d = document.querySelector("#welcome .gcur [data-gdrop]"); return d ? [d.textContent.trim(), d.getAttribute("tabindex"), d.getAttribute("role"), d.classList.contains("drop")] : null; });
    check(z && z[0] === "⬇ Déposez un fichier ici, ou cliquez pour choisir" && z[1] === "0" && z[2] === "button" && z[3], "H4: Apparence — a drop zone « Déposez un fichier ici, ou cliquez pour choisir », the simple mode's look (.drop), keyboard reachable " + JSON.stringify(z));
    /* F3 (lot 15, changed on purpose): Playwright's « filechooser » event was missing in 10–40 % of the tries on r24 and r25 alike, while the
       page's keydown handler and input.click() ran every time (hand test E, g2diag.js): the check asserts what the page does — Enter on the
       focused zone calls click() on its file input — not the harness's chooser event */
    await p.focus("#welcome .gcur [data-gdrop]");
    await p.evaluate(() => { const z = document.querySelector("#welcome .gcur [data-gdrop]"), i = z.nextElementSibling; window.__h4 = { clicks: 0, focused: document.activeElement === z }; i.click = () => { window.__h4.clicks++; }; });
    await p.keyboard.press("Enter"); await p.waitForTimeout(100);
    const h4 = await p.evaluate(() => window.__h4);
    check(h4.focused && h4.clicks === 1, "H4: Enter on the focused drop zone calls click() on its file input (the chooser) " + JSON.stringify(h4)); }
  await dropOn(p, "#welcome .gcur [data-gdrop]", IMG_KEPT, "body.front.jpg", "image/jpeg"); await p.waitForTimeout(700);
  check(await p.evaluate(() => S.assets.filter(a => a.role === "view").length) === 1, "H4: an image dropped on the zone is added");
  await p.click("#welcome .gcur [data-gok]").catch(() => { }); await W(p); await next(p);
  /* Voix: a recording, « retirer », the same file again, twice (the owner's steps) */
  /* H5 (lot 14): the three answers of « Sa voix : … » the same width and height (1440, 1024; stacked on a phone) */
  for (const w of [1440, 1024, 390]) { await p.setViewportSize({ width: w, height: 1000 }); await W(p);
    const R = await p.evaluate(() => [...document.querySelectorAll("#welcome .gcur [data-gch]")].map(b => { const r = b.getBoundingClientRect(); return [Math.round(r.width), Math.round(r.height), Math.round(r.top)]; }));
    const same = R.length === 3 && R.every(x => Math.abs(x[0] - R[0][0]) <= 1 && Math.abs(x[1] - R[0][1]) <= 1); const stacked = R.length === 3 && R[1][2] > R[0][2];
    check(same && (w === 390 ? stacked : !stacked), `H5: at ${w} px the three answers are ${R.map(x => x[0] + "×" + x[1]).join(", ")}${w === 390 ? " (stacked)" : ""}`); }
  await p.setViewportSize({ width: 1440, height: 1000 });
  await pick(p, "rec");
  await dropOn(p, "#welcome .gcur [data-gdrop]", null, "notes.txt", "text/plain"); await W(p);
  check(/Ce fichier n'est pas un enregistrement audio\./.test(await p.evaluate(() => document.querySelector("#welcome .gmain").innerText)) && await p.evaluate(() => !S.assets.some(a => a.role === "voice-sample")), "H4: Voix — a text file dropped on the zone is refused with today's sentence");
  for (let i = 0; i < 3; i++) { await p.setInputFiles("#welcome [data-gaudfile]", MP3); await p.waitForTimeout(900); if (i < 2) { await p.click("#welcome [data-gauddel]"); await W(p); } }
  const vs = await p.evaluate(() => ({ assets: S.assets.filter(a => a.role === "voice-sample").map(a => a.path), files: [...S.files.keys()].filter(k => /samples\//.test(k)) }));
  check(vs.assets.length === 1 && vs.files.length === 1, "guided Voix: added, « retirer », added again twice → one voice-sample asset, one file " + JSON.stringify(vs));
  /* H2 (lot 14): one recording in the guided mode — the file field gone, the name, the player and « retirer » kept, the hint */
  { const h = await p.evaluate(() => ({ field: !!document.querySelector("#welcome [data-gaudfile]"), rows: document.querySelectorAll("#welcome [data-gaudrow]").length, player: !!document.querySelector("#welcome [data-gaudrow] audio"), del: !!document.querySelector("#welcome [data-gauddel]"), hint: (document.querySelector("#welcome [data-gaudone]") || {}).textContent || "" }));
    check(!h.field && h.rows === 1 && h.player && h.del && h.hint === "Pour en charger un autre, retirez d'abord celui-ci.", "H2: a recording there → no file field; its name, player and « retirer »; « " + h.hint + " »"); }
  await p.click("#welcome .gcur [data-gok]").catch(() => { }); await W(p);
  while (await p.$("#welcome .gcur [data-gskip]")) await skip(p);
  await next(p);
  /* Souvenirs: a memory with an image, then its image removed while editing it; a second memory with an image, deleted */
  const addMem = async (title, img) => { await p.click("#welcome [data-gloopadd]"); await W(p); await pick(p, "moment"); await ans(p, "mtitle", title); await skip(p); await ans(p, "mwhat", "Il se passe quelque chose."); await skip(p);
    if (await p.$("#gq_mperiod")) { await p.click("#welcome .gcur [data-gok]"); await W(p); }
    await p.setInputFiles("#welcome [data-gmmfile]", img); await W(p); await p.click("#welcome .gcur [data-gok]"); await W(p); await p.click("#welcome [data-gsave]"); await W(p); };
  await addMem("La première bulle", IMG_MEM1); await addMem("La flaque", IMG_MEM2);
  const mm = await p.evaluate(() => Object.fromEntries(Object.entries(S.memories).map(([k, m]) => [m.label, { k, media: (m.media || []).map(a => a.path) }])));
  check(mm["La première bulle"].media.length === 1 && mm["La flaque"].media.length === 1, "guided Souvenirs: two memories, each with its image " + JSON.stringify(mm));
  await p.click(`#welcome [data-gloopedit="${mm["La première bulle"].k}"]`); await W(p);
  await p.click('#welcome [data-gedit="mmedia"]'); await W(p); await p.click("#welcome .gmm [data-gmmdel]"); await W(p); await p.click("#welcome .gcur [data-gok]"); await W(p); await p.click("#welcome [data-gsave]"); await W(p);
  await p.click(`#welcome [data-gloopdel="${mm["La flaque"].k}"]`); await W(p);
  const mm2 = await p.evaluate(m0 => ({ n: Object.keys(S.memories).length, media: (S.memories[m0["La première bulle"].k]?.media || []).length, files: [m0["La première bulle"].media[0], m0["La flaque"].media[0]].map(x => S.memFiles.has(x)) }), mm);
  check(mm2.n === 1 && mm2.media === 0 && mm2.files.join() === "false,false", "guided Souvenirs: the image removed from a memory and a deleted memory leave no file behind " + JSON.stringify(mm2));
  await p.evaluate(() => { G.sec = GSECTIONS.length - 1; G.reached.add(G.sec); gRender(); });
  if (await p.$('#welcome [data-gwantexp="no"]')) { await p.click('#welcome [data-gwantexp="no"]'); await W(p); }
  await p.click("#welcome [data-gbuild]"); await p.waitForTimeout(400);
  for (let i = 0; i < 80; i++) { if (await p.evaluate(() => window.__dl.some(b => b.type === "application/vnd.cof.character+zip"))) break; const b = await p.$("#dlg.on .dbtns .primary"); if (b) await b.click().catch(() => { }); await p.waitForTimeout(250); }
  const g1 = path.join(WORK, "roboplouf.cof"); await getCof(p, g1);
  { const mem = members(g1); const dup = mem.filter((x, i) => mem.indexOf(x) !== i); check(!dup.length, "guided build: no member written twice (" + mem.length + " members) " + dup.join());
    validate(g1, "guided build");
    const { m, hashes } = unpackAll(g1); const smp = (m.assets || []).filter(a => a.role === "voice-sample");
    check(smp.length === 1 && new Set((m.assets || []).map(a => a.path)).size === (m.assets || []).length, "guided build: one voice-sample asset, no two assets with one path");
    check(hashes.has(sha(fs.readFileSync(IMG_KEPT))) && !hashes.has(sha(fs.readFileSync(IMG_GONE))), "guided build: the kept image is in the archive, the removed image's bytes are nowhere");
    check(!hashes.has(sha(fs.readFileSync(IMG_MEM1))) && !hashes.has(sha(fs.readFileSync(IMG_MEM2))), "guided build: the memory images removed (from a memory, with a deleted memory) are nowhere in the archive"); }
  await p.ctx.close();

  /* ---------- 2. advanced mode: the same file twice in one variant ---------- */
  const q = await open("?nowelcome"); await keepImages(q);
  const b64 = f => fs.readFileSync(f).toString("base64");
  const r = await q.evaluate(async ([mp3, bvh]) => { const fileOf = (b, name, type) => { const s = atob(b); const u = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) u[i] = s.charCodeAt(i); return new File([u], name, { type }); };
    S.identities[S.defaultIdentity].name = "Doublons"; setMode("advanced");
    const vv = addVariant("voice", { kind: "samples", samples: [] }); await onFiles("voice", vv, variants("voice")[vv], "sample", [fileOf(mp3, "voix.mp3", "audio/mpeg"), fileOf(mp3, "voix.mp3", "audio/mpeg")]);
    const mc = addVariant("motion", { kind: "clips", clips: [] }); await onFiles("motion", mc, variants("motion")[mc], "clip", [fileOf(bvh, "walk.bvh", ""), fileOf(bvh, "walk.bvh", "")]);
    const mv = addVariant("motion", { kind: "video", videos: [] }); const vid = new Uint8Array(3000); vid.set([0, 0, 0, 24, 102, 116, 121, 112, 105, 115, 111, 109], 0); await onFiles("motion", mv, variants("motion")[mv], "video", [new File([vid], "rue.mp4", { type: "video/mp4" }), new File([vid], "rue.mp4", { type: "video/mp4" })]);
    const pick = (cat, vid, k) => (variants(cat)[vid][k] || []).map(id => { const a = S.assets.find(x => x.id === id) || {}; return [a.id, a.path]; });
    return { s: pick("voice", vv, "samples"), c: pick("motion", mc, "clips"), v: pick("motion", mv, "videos") }; }, [b64(MP3), b64(BVH)]);
  for (const [k, lab] of [["s", "sample"], ["c", "clip"], ["v", "video"]]) { const L = r[k]; check(L.length === 2 && L[0][0] !== L[1][0] && L[0][1] !== L[1][1] && /\.2\.[a-z0-9]+$/.test(L[1][1]), `advanced: the same ${lab} file twice in one variant → two ids, two paths (${L.map(x => x[1]).join(", ")})`); }
  await q.evaluate(() => go("build")); await q.click("#btnBuild"); await q.waitForTimeout(400);
  for (let i = 0; i < 40; i++) { if (await q.evaluate(() => window.__dl.some(b => b.type === "application/vnd.cof.character+zip"))) break; const b = await q.$("#dlg.on .dbtns .primary"); if (b) await b.click().catch(() => { }); await q.waitForTimeout(250); }
  const a1 = path.join(WORK, "doublons.cof"); await getCof(q, a1);
  { const mem = members(a1); const dup = mem.filter((x, i) => mem.indexOf(x) !== i); const want = [...r.s, ...r.c, ...r.v].map(x => x[1]);
    check(!dup.length && want.every(x => mem.includes(x)), "advanced build: the six files are six members, none twice"); validate(a1, "advanced build"); }
  /* ---------- 3. a forced bad state: two assets with one path, one of them referenced by nothing ---------- */
  await q.evaluate(() => { const v = Object.values(variants("voice"))[0]; const a = S.assets.find(x => x.id === v.samples[0]); S.assets.push({ ...a, id: a.id + "-ghost" }); S.assets.push({ ...a, id: a.id + "-ghost2", path: "elements/voice/zz/ghost.mp3" }); S.files.set("elements/voice/zz/ghost.mp3", S.files.get(a.path)); window.__dl = []; });
  await q.click("#btnBuild"); await q.waitForTimeout(400);
  for (let i = 0; i < 40; i++) { if (await q.evaluate(() => window.__dl.some(b => b.type === "application/vnd.cof.character+zip"))) break; const b = await q.$("#dlg.on .dbtns .primary"); if (b) await b.click().catch(() => { }); await q.waitForTimeout(250); }
  const a2 = path.join(WORK, "force.cof"); await getCof(q, a2);
  { const mem = members(a2); const dup = mem.filter((x, i) => mem.indexOf(x) !== i); const { m } = unpackAll(a2);
    const gh = (m.assets || []).filter(a => /-ghost2?$/.test(a.id)); const paths = (m.assets || []).map(a => a.path);
    check(!dup.length && gh.length === 1 && /-ghost2$/.test(gh[0].id) && new Set(paths).size === paths.length && gh.every(a => mem.includes(a.path)), "forced bad state (two assets with one path, an unreferenced asset): no member twice, the two entries of one path merged into one (lot 15 C1), the unreferenced asset kept (" + gh.map(a => a.id + " " + a.path).join(", ") + ")");   /* the build never drops an asset on a guess; entries sharing a path are one member by definition */
    validate(a2, "forced bad state"); }
  await q.ctx.close();
  /* ---------- 4. addendum (owner, 22:20): every remove control of the advanced and simple modes — removed bytes, asset and duplicate members ---------- */
  { const src = path.join(WORK, "src10"); fs.cpSync(path.join(EX, "10-clara-mercier"), src, { recursive: true }); const clara = path.join(WORK, "clara.cof"); const pk = py(["-m", "cof_cli.cli", "pack", src, "-o", clara]); if (pk.status) throw new Error(pk.stdout + pk.stderr);
    const c = await open("?nowelcome"); await keepImages(c); await c.evaluate(() => { $("#b_imgloaded").disabled = false; $("#b_imgloaded").value = "keep"; });
    await c.setInputFiles("#fileOpen", clara); await c.waitForFunction(() => S.loadedManifest, null, { timeout: 60000 }); await c.waitForTimeout(800);
    const confirm = async () => { const b = await c.waitForSelector("#dlg.on .dbtns .primary", { timeout: 5000 }).catch(() => null); if (b) { await b.click(); await W(c); } };
    /* the targets: assets whose bytes are unique in the file */
    const T = await c.evaluate(async () => { const h = async b => { const d = await crypto.subtle.digest("SHA-256", await b.arrayBuffer()); return [...new Uint8Array(d)].map(x => x.toString(16).padStart(2, "0")).join(""); };
      const shaOf = {}; for (const a of S.assets) if (S.files.has(a.path)) shaOf[a.id] = await h(S.files.get(a.path)); const count = {}; for (const v of Object.values(shaOf)) count[v] = (count[v] || 0) + 1; const uniq = id => shaOf[id] && count[shaOf[id]] === 1;
      const inV = (cat, k) => { for (const [vid, v] of Object.entries(variants(cat))) for (const id of v[k] || []) if (uniq(id)) return { cat, vid, id, sha: shaOf[id] }; return null; };
      const img = inV("appearance", "images"), smp = inV("voice", "samples"), clip = inV("motion", "clips"), file = inV("files", "files");
      const vimg = (() => { for (const [vid, v] of Object.entries(variants("posture"))) if ((v.images || []).length && (v.images || []).every(uniq)) return { cat: "posture", vid, ids: v.images, shas: v.images.map(id => shaOf[id]) }; return null; })();
      const msha = {}; for (const [k, m] of Object.entries(S.memories)) for (const x of m.media || []) if (S.memFiles.has(x.path)) msha[x.path] = await h(S.memFiles.get(x.path));
      const all = Object.values(shaOf).concat(Object.values(msha)); const once = x => all.filter(y => y === x).length === 1; const usedBy = pth => Object.values(S.memories).filter(o => (o.media || []).some(x => x.path === pth)).length + Object.values(S.psyche || {}).filter(o => (o.media || []).some(x => x.path === pth)).length;
      const mem = Object.entries(S.memories).filter(([, m]) => (m.media || []).length >= 1 && !m.media_from && m.media.every(x => msha[x.path] && once(msha[x.path]) && usedBy(x.path) === 1)).map(([k, m]) => ({ k, media: m.media.map(x => x.path) }));   /* media that are this memory's only, bytes unique */
      return { img, smp, clip, file, vimg, mem, msha }; });
    check(T.img && T.smp && T.clip && T.file && T.vimg && T.mem.length >= 2, "audit: targets found in the Clara file (image, voice sample, clip, skill file, a posture variant, two memories with media)");
    /* added for the controls Clara has no example of: a video, a 3D model, weights, an engine's files, a second character with an image */
    const extra = await c.evaluate(async () => { const rnd = n => { const u = new Uint8Array(n); crypto.getRandomValues(u); return u; }; const h = async b => { const d = await crypto.subtle.digest("SHA-256", await b.arrayBuffer()); return [...new Uint8Array(d)].map(x => x.toString(16).padStart(2, "0")).join(""); };
      const mv = addVariant("motion", { kind: "video", videos: [] }); const vb = rnd(3000); vb.set([0, 0, 0, 24, 102, 116, 121, 112, 105, 115, 111, 109], 0); await onFiles("motion", mv, variants("motion")[mv], "video", [new File([vb], "rue.mp4", { type: "video/mp4" })]); const vid = variants("motion")[mv].videos[0];
      const m3 = addVariant("volume3d", { kind: "avatar" }); const v3 = variants("volume3d")[m3]; const gb = rnd(2000); gb.set([0x67, 0x6c, 0x54, 0x46, 2, 0, 0, 0], 0); const p3 = "elements/volume3d/" + m3 + "/avatar.glb"; S.files.set(p3, new Blob([gb])); v3.path = p3; v3._assetId = "a-3d-" + m3; S.assets.push({ id: v3._assetId, path: p3, role: "avatar", mediaType: "model/gltf-binary", bytes: gb.length, sha256: "", license: "CC-BY-4.0" });
      const wv = addVariant("identity_weights", { kind: "lora", base_model: "sdxl" }); const wb = rnd(4000); const vw = variants("identity_weights")[wv]; vw.weights_path = "elements/identity_weights/" + wv + "/weights.safetensors"; S.files.set(vw.weights_path, new Blob([wb])); vw.weights_bytes = wb.length;
      return { vid, vsha: await h(new Blob([vb])), m3, a3: v3._assetId, sha3: await h(new Blob([gb])), wv, wsha: await h(new Blob([wb])) }; });
    /* 1. an image of a variant (the variant's own « retirer ») */
    await c.evaluate(t => gotoVariant(t.cat, t.vid), T.img); await c.waitForTimeout(300); await c.click(`#elPanel [data-aid="${T.img.id}"] [data-rm]`); await confirm();
    /* 2. a voice sample */
    await c.evaluate(t => gotoVariant(t.cat, t.vid), T.smp); await c.waitForTimeout(300); await c.click(`#elPanel [data-sid="${T.smp.id}"] [data-rm]`); await confirm();
    /* 3-7. the file tables' « retirer » (clip, video, skill file, 3D model, weights): removeFile, the code the table's control calls */
    for (const k of ["asset:" + T.clip.id, "asset:" + extra.vid, "asset:" + T.file.id, "asset:" + extra.a3, "weights:" + extra.wv]) await c.evaluate(k => removeFile(k), k);
    /* 8. a whole variant (posture, with its images) */
    await c.evaluate(t => { setMode("advanced"); window.__dvf = deleteVariantFlow(t.cat, t.vid).then(r => { window.__dvfDone = r; }); return true; }, T.vimg);
    for (let i = 0; i < 20 && !(await c.evaluate(() => window.__dvfDone !== undefined)); i++) { const b = await c.$("#dlg.on .dbtns .primary"); if (b) await b.click().catch(() => { }); await c.waitForTimeout(200); }
    /* 9. a memory's media (the memory step's « retirer ») and 10. a whole memory: the step's own code */
    const m1 = T.mem[0], m2 = T.mem[1];
    await c.evaluate(([k, pth]) => { const m = S.memories[k]; const a = m.media.find(x => x.path === pth); m.media = m.media.filter(x => x !== a); if (memFileFree(a.path)) S.memFiles.delete(a.path); }, [m1.k, m1.media[0]]);
    await c.evaluate(k => memPurge(k), m2.k);
    /* 11. a preset (its variants stay: nothing to remove) and 12. a second character with its own image, deleted */
    const ch = await c.evaluate(async b => { const s = atob(b); const u = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) u[i] = s.charCodeAt(i); const before = new Set(Object.keys(S.identities)); newIdentity(); const iid = Object.keys(S.identities).find(k => !before.has(k)); S.identities[iid].name = "Seconde"; S.curId = iid;
      const av = addVariant("appearance", { kind: "face", identity: iid, images: [] }); await onFiles("appearance", av, variants("appearance")[av], "image", [new File([u], "seconde.jpg", { type: "image/jpeg" })]); return { iid, av, img: variants("appearance")[av].images[0] }; }, fs.readFileSync(IMG_MEM2).toString("base64"));
    await c.evaluate(() => { renderIdentities(); go("identity"); }); await c.waitForTimeout(300);
    const idel = await c.$(`#identityList [data-iid="${ch.iid}"] [data-idel]`) || (await c.$$("#identityList [data-idel]")).pop();
    await c.evaluate(iid => { const cl = o => JSON.parse(JSON.stringify(o)); const m0 = Object.values(S.memories).find(m => m.kind === "moment"); const p0 = Object.values(S.psyche)[0];
      for (const k of ["zzm1", "zzm2"]) { S.memories[k] = Object.assign(cl(m0), { identity: iid, media: [] }); delete S.memories[k].node.links; } S.psyche.zzp1 = Object.assign(cl(p0), { identity: iid }); delete S.psyche.zzp1.node.links; }, ch.iid);
    if (idel) { await idel.click(); const dt = await c.waitForSelector("#dlg.on .dbody", { timeout: 5000 }).then(e => e.textContent()).catch(() => "");
      check(/et ses 2 souvenirs, 1 nœud de psyché\./.test(dt), "H18: the confirmation says the character leaves with « … et ses 2 souvenirs, 1 nœud de psyché » (" + dt.replace(/\s+/g, " ").slice(0, 200) + ")"); await confirm(); }
    check(await c.evaluate(() => !S.memories.zzm1 && !S.memories.zzm2 && !S.psyche.zzp1), "H18: its memories and psyche node are gone");
    /* lot 14b B5: the singular — « et son souvenir » */
    { const t3 = await c.evaluate(() => { const before = new Set(Object.keys(S.identities)); newIdentity(); const iid = Object.keys(S.identities).find(k => !before.has(k)); S.identities[iid].name = "Tierce"; const m0 = Object.values(S.memories).find(m => m.kind === "moment"); S.memories.zzm3 = Object.assign(JSON.parse(JSON.stringify(m0)), { identity: iid, media: [] }); delete S.memories.zzm3.node.links; renderIdentities(); go("identity"); return iid; });
      await c.waitForTimeout(200); const del = await c.$(`#identityList [data-iid="${t3}"] [data-idel]`) || (await c.$$("#identityList [data-idel]")).pop(); await del.click();
      const dt = await c.waitForSelector("#dlg.on .dbody", { timeout: 5000 }).then(e => e.textContent()).catch(() => "");
      check(/ et son souvenir\./.test(dt) && !/ses 1 souvenir/.test(dt), "B5: one memory → « … et son souvenir. » (" + dt.replace(/\s+/g, " ").slice(60, 160) + ")"); await confirm(); }
    const gone = await c.evaluate(([T, e, ch]) => ({ img: !S.assets.some(a => a.id === T.img.id), smp: !S.assets.some(a => a.id === T.smp.id), files: [T.img, T.smp, T.clip, T.file].every(t => !S.assets.some(a => a.id === t.id)), video: !S.assets.some(a => a.id === e.vid), model: !S.assets.some(a => a.id === e.a3), weights: !variants("identity_weights")[e.wv]?.weights_path, vimg: !variants("posture")[T.vimg.vid] && T.vimg.ids.every(id => !S.assets.some(a => a.id === id)), char: !S.identities[ch.iid] && !S.assets.some(a => a.id === ch.img) }), [T, extra, ch]);
    check(Object.values(gone).every(Boolean), "audit: every control removed its asset from the builder " + JSON.stringify(gone));
    const errs = await c.evaluate(e => { for (const [cat, vid] of [["volume3d", e.m3], ["identity_weights", e.wv]]) purgeVariant(cat, vid); for (const [cat, e] of Object.entries(S.elements)) for (const [vid, v] of Object.entries(e.variants || {})) if (needsFile(cat, v) && !hasFile(cat, v)) purgeVariant(cat, vid); return runChecks().filter(i => i.sev === "error").map(i => i.msg); }, extra);   /* a variant left without its file is a check error the user resolves by deleting it: done here the same way */
    check(!errs.length, "audit: no structural error left after the removals " + errs.join(" | "));
    await c.evaluate(() => { go("build"); window.__dl = []; }); await c.click("#btnBuild"); await c.waitForTimeout(400);
    for (let i = 0; i < 60; i++) { if (await c.evaluate(() => window.__dl.some(b => b.type === "application/vnd.cof.character+zip"))) break; const b = await c.$("#dlg.on .dbtns .primary"); if (b) await b.click().catch(() => { }); await c.waitForTimeout(250); }
    const out = path.join(WORK, "audit.cof"); await getCof(c, out);
    const mem = members(out); const dup = mem.filter((x, i) => mem.indexOf(x) !== i); const { m, hashes } = unpackAll(out); const ids = new Set((m.assets || []).map(a => a.id));
    check(!dup.length, "audit build: no member written twice (" + mem.length + " members)");
    const rows = [["image of a variant", T.img.sha, T.img.id], ["voice sample", T.smp.sha, T.smp.id], ["clip", T.clip.sha, T.clip.id], ["video", extra.vsha, extra.vid], ["skill file", T.file.sha, T.file.id], ["3D model", extra.sha3, extra.a3], ["weights", extra.wsha, ""], ...T.vimg.ids.map((id, i) => ["variant (posture) image", T.vimg.shas[i], id]), ["memory media", T.msha[m1.media[0]], ""], ...m2.media.map(pth => ["deleted memory's media", T.msha[pth], ""])];
    for (const [lab, sh, id] of rows) check(sh && !hashes.has(sh) && (!id || !ids.has(id)), `audit build: ${lab} — bytes nowhere in the archive, no asset left`);
    check(!ids.has(ch.img) && !hashes.has(sha(fs.readFileSync(IMG_MEM2))), "audit build: the deleted character's image — bytes nowhere, no asset left");
    validate(out, "audit build");
    await c.ctx.close(); }
  /* ---------- 5. simple mode: each photo, the voice, the card ---------- */
  { const e = await open("?simple"); await keepImages(e);
    await e.setInputFiles("#e_file", IMG_GONE); await e.waitForTimeout(900);   /* the simple mode takes one photo: the second one comes after the removal */ await e.setInputFiles("#e_file", MP3); await e.waitForTimeout(900);
    for (let i = 0; i < 6 && await e.$("#dlg.on .dbtns .primary"); i++) { await e.click("#dlg.on .dbtns .primary"); await W(e); }
    const before = await e.evaluate(() => ({ imgs: S.assets.filter(a => /^image\//.test(a.mediaType || "")).map(a => a.id + "|" + (a._name || "")), smp: S.assets.filter(a => a.role === "voice-sample").map(a => a.id), card: Object.entries(variants("personality")).filter(([, v]) => v.kind === "card").map(([k]) => k) }));
    const goneImg = before.imgs.find(x => /back/.test(x)); check(!!goneImg && before.smp.length === 1, "simple: a photo and a voice loaded " + JSON.stringify(before));
    for (const k of ["asset:" + goneImg.split("|")[0], "asset:" + before.smp[0]]) { await e.evaluate(k => document.querySelector(`#e_files [data-frm="${k}"]`).click(), k); const b = await e.waitForSelector("#dlg.on .dbtns .primary", { timeout: 5000 }).catch(() => null); if (b) { await b.click(); await W(e); } }
    await e.setInputFiles("#e_file", IMG_KEPT); await e.waitForTimeout(900); for (let i = 0; i < 4 && await e.$("#dlg.on .dbtns .primary"); i++) { await e.click("#dlg.on .dbtns .primary"); await W(e); }
    const after = await e.evaluate(() => ({ imgs: S.assets.filter(a => /^image\//.test(a.mediaType || "") && !/head\.front\.png$/.test(a.path)).length, smp: S.assets.filter(a => a.role === "voice-sample").length, card: Object.values(variants("personality")).filter(v => v.kind === "card").length }));
    check(after.imgs === 1 && after.smp === 0, "simple: « retirer » on the photo and on the voice removes each (another photo loaded after) " + JSON.stringify(after));
    const md = await e.evaluate(() => { S.identities[S.defaultIdentity].name = "Simple"; window.__dl = []; return MODE; }); check(md === "easy", "simple: still the simple mode after the removals (" + md + ")");
    await e.fill("#e_age", "30").catch(() => { }); await e.dispatchEvent("#e_age", "input").catch(() => { }); await e.dispatchEvent("#e_age", "change").catch(() => { });   /* a photo needs an age to build in the simple mode */
    await e.evaluate(() => { if (MODE === "easy") $("#e_build").click(); else { go("build"); $("#btnBuild").click(); } }); await e.waitForTimeout(400);
    for (let i = 0; i < 60; i++) { if (await e.evaluate(() => window.__dl.some(b => b.type === "application/vnd.cof.character+zip"))) break; const b = await e.$("#dlg.on .dbtns .primary"); if (b) await b.click().catch(() => { }); await e.waitForTimeout(250); }
    const out = path.join(WORK, "simple.cof"); await getCof(e, out); const mem = members(out); const { hashes } = unpackAll(out);
    const ap = mem.filter(x => /^elements\/(appearance|voice)\//.test(x));
    check(!mem.filter((x, i) => mem.indexOf(x) !== i).length && !hashes.has(sha(fs.readFileSync(IMG_GONE))) && !hashes.has(sha(fs.readFileSync(MP3))) && ap.length === 1 && /body\.front/.test(ap[0]), "simple build: the removed photo and voice nowhere in the archive (bytes, members), only the photo loaded after (" + ap.join() + "; the simple build re-encodes it), no member twice");
    validate(out, "simple build"); await e.ctx.close();
    /* the card, in its own simple session (the card's picture takes the simple mode's one photo) */
    const k = await open("?simple"); await k.setInputFiles("#e_file", path.join(ROOT, "tests", "fixtures", "platform-import", "caitools-card.png")); await k.waitForTimeout(900); for (let i = 0; i < 4 && await k.$("#dlg.on .dbtns .primary"); i++) { await k.click("#dlg.on .dbtns .primary"); await W(k); }
    const cv = await k.evaluate(() => Object.entries(variants("personality")).filter(([, v]) => v.kind === "card").map(([x]) => x)); check(cv.length === 1 && await k.evaluate(() => MODE) === "easy", "simple: a card loaded");
    await k.evaluate(x => document.querySelector(`#e_files [data-frm="perso:${x}"]`).click(), cv[0]); { const b = await k.waitForSelector("#dlg.on .dbtns .primary", { timeout: 5000 }).catch(() => null); if (b) { await b.click(); await W(k); } }
    check(await k.evaluate(() => !Object.values(variants("personality")).some(v => v.kind === "card")), "simple: « retirer » on the card removes it"); await k.ctx.close(); }

  /* ---------- 6. lot 14 H12: « Lancer les contrôles » shows that it ran ---------- */
  { const k = await open("?nowelcome"); await k.evaluate(() => { setMode("advanced"); go("checks"); }); await k.waitForTimeout(300);
    await k.click("#btnRunChecks"); const busy = await k.evaluate(() => [document.getElementById("btnRunChecks").disabled, document.getElementById("chkRunStatus").textContent]); await k.waitForTimeout(500);
    const s1 = await k.textContent("#chkRunStatus");
    await k.evaluate(() => { S.identities[S.defaultIdentity].name = "Quelqu'un"; }); await k.click("#btnRunChecks"); await k.waitForTimeout(500); const s2 = await k.textContent("#chkRunStatus");
    const s2b = await k.textContent("#chkRunStatus"); await k.evaluate(() => { S.identities[S.defaultIdentity].name = ""; go("identity"); go("checks"); }); await k.waitForTimeout(200); const cleared = await k.textContent("#chkRunStatus");
    await k.click("#btnRunChecks"); await k.waitForTimeout(500); const s3 = await k.textContent("#chkRunStatus");
    check(s2b !== "" && cleared === "", "lot 15 C2: the panel refreshed on its own (back to step 7) clears the button's line (« " + s2b + " » → « " + cleared + " »)");
    const RE = /^Contrôles relancés à \d\d:\d\d:\d\d : (Aucune erreur : le fichier peut être construit\.|\d+ points? à corriger avant de construire\.)( \d+ points? à relire\.)?$/;
    check(busy[0] && busy[1] === "Contrôles en cours…" && RE.test(s1) && RE.test(s3) && /à corriger/.test(s3) && await k.evaluate(() => document.getElementById("chkRunStatus").getAttribute("role")) === "status", "H12 / C2: a short busy state, then the result itself — « " + s1 + " »; after the name was emptied « " + s3 + " » (role=status)");
    /* H13: « Texte structuré » — every multi-line box as tall as « Buts », « Valeurs » one line */
    for (const w of [1440, 1024]) { await k.setViewportSize({ width: w, height: 900 }); await k.evaluate(() => { const vid = addVariant("personality", { kind: "card", card: {} }); gotoVariant("personality", vid); }); await k.waitForTimeout(300);
      const H = await k.evaluate(() => { const v = document.querySelector("#elPanel .variant:last-of-type") || document; return { ta: [...document.querySelectorAll("#elPanel textarea[data-card]")].map(x => Math.round(x.getBoundingClientRect().height)), goals: Math.round(document.querySelector('#elPanel textarea[data-card="goals"]').getBoundingClientRect().height), values: document.querySelector('#elPanel [data-card="values"]').tagName }; });
      check(H.ta.length >= 10 && H.ta.every(x => x === H.goals) && H.values === "INPUT", `H13 at ${w} px: the ${H.ta.length} multi-line boxes all ${H.goals} px, as « Buts »; « Valeurs » one line`); }
    await k.ctx.close(); }
  /* ---------- 7. lot 14b B1: an 80-character name — creation screen (demo, in one go), guided, simple → valid with the released CLI ---------- */
  { const NAME = "Aurélienne-Marguerite de la Tour-d'Auvergne-Lauragais Castelnau-Montmorency-Roch"; check([...NAME].length === 80, "B1: the name is 80 characters");
    const buildOut = async (q, file) => { await q.evaluate(() => { window.__dl = []; if (MODE === "easy") $("#e_build").click(); else { go("build"); $("#btnBuild").click(); } }); await q.waitForTimeout(400);
      for (let i = 0; i < 60; i++) { if (await q.evaluate(() => window.__dl.some(b => b.type === "application/vnd.cof.character+zip"))) break; const b = await q.$("#dlg.on .dbtns .primary"); if (b) await b.click().catch(() => { }); await q.waitForTimeout(250); }
      await getCof(q, file); };
    const labels = file => { const { m } = unpackAll(file); const L = []; for (const e of Object.values(m.elements || {})) for (const v of Object.values(e.variants || {})) if (v.label) L.push(v.label); for (const pp of Object.values(m.presets || {})) if (pp.label) L.push(pp.label); return { L, name: m.name, max: Math.max(...L.map(x => [...x].length)) }; };
    /* creation screen, demo provider, in one go */
    let q = await open("?nowelcome"); await q.evaluate(() => { COFAI.settings.save(Object.assign(COFAI.settings.load(), { provider: "mock" })); welcomeOpen(0); welcomeGo("create"); }); await q.click("#welcome [data-whow=source]"); await q.click("#welcome [data-wstart]"); await q.waitForTimeout(200);
    await q.fill("#aDesc", "Un chevalier qui chante."); await q.fill("#welcome [data-aname]", NAME); await q.click("#welcome [data-ach=audience][data-v=adult]"); await q.click("#welcome [data-astart]");
    await q.waitForSelector("#welcome [data-afinish]:not([disabled])", { timeout: 60000 }); await q.click("#welcome [data-afinish]"); await q.waitForTimeout(500); if (await q.$("#dlg.on")) { await q.click("#dlg.on .dbtns button:not(.primary)").catch(() => { }); await W(q); }
    let out = path.join(WORK, "long-creation.cof"); await buildOut(q, out); let lb = labels(out);
    check(lb.name === NAME && lb.max <= 120 && lb.L.some(x => /…/.test(x)), "B1 creation screen: the name kept whole, every label ≤ 120 characters (longest " + lb.max + "; e.g. « " + (lb.L.find(x => /…/.test(x)) || "") + " »)"); validate(out, "B1 creation screen"); await q.ctx.close();
    /* guided */
    q = await open("?guide"); await q.fill("#gq_name", NAME); await q.press("#gq_name", "Enter"); await W(q); await pick(q, "human"); await q.click("#welcome .gcur [data-gok]"); await W(q); await pick(q, "fiction"); await next(q);
    await q.evaluate(() => { G.sec = GSECTIONS.length - 1; G.reached.add(G.sec); gRender(); }); if (await q.$('#welcome [data-gwantexp="no"]')) { await q.click('#welcome [data-gwantexp="no"]'); await W(q); }
    await q.click("#welcome [data-gbuild]"); await q.waitForTimeout(400); for (let i = 0; i < 60; i++) { if (await q.evaluate(() => window.__dl.some(b => b.type === "application/vnd.cof.character+zip"))) break; const b = await q.$("#dlg.on .dbtns .primary"); if (b) await b.click().catch(() => { }); await q.waitForTimeout(250); }
    out = path.join(WORK, "long-guided.cof"); await getCof(q, out); lb = labels(out); check(lb.name === NAME && lb.max <= 120, "B1 guided: the name kept whole, labels ≤ 120 (" + lb.max + ")"); validate(out, "B1 guided"); await q.ctx.close();
    /* simple */
    q = await open("?simple"); await q.fill("#e_name", NAME); await q.dispatchEvent("#e_name", "input"); out = path.join(WORK, "long-simple.cof"); await buildOut(q, out); lb = labels(out);
    check(lb.name === NAME && lb.max <= 120, "B1 simple: the name kept whole, labels ≤ 120 (" + lb.max + ")"); validate(out, "B1 simple"); await q.ctx.close(); }
  /* ---------- 8. lot 14b B6: a file with a member written twice — the builder and the explorer warn at open (they do not refuse) ---------- */
  { const src = path.join(WORK, "src01"); fs.cpSync(path.join(EX, "01-clara-text-only"), src, { recursive: true }); const ok1 = path.join(WORK, "tiny.cof"); let r = py(["-m", "cof_cli.cli", "pack", src, "-o", ok1]); if (r.status) throw new Error(r.stdout + r.stderr);
    const dupf = path.join(WORK, "dup.cof");
    r = spawnSync(process.env.PYTHON || "python3", ["-c", "import zipfile,sys,warnings;warnings.simplefilter('ignore');a=zipfile.ZipFile(sys.argv[1]);b=zipfile.ZipFile(sys.argv[2],'w');names=a.namelist();x=[n for n in names if n.endswith('.json') and n!='manifest.json'][0]\nfor n in names: b.writestr(a.getinfo(n),a.read(n))\nb.writestr(x,a.read(x));b.writestr(x,a.read(x));b.close();print(x)", ok1, dupf], { encoding: "utf8" });
    const member = r.stdout.trim(); check(r.status === 0 && !!member && members(dupf).filter(x => x === member).length === 3, "B6: a tiny test file whose member « " + member + " » is written three times");
    const b = await open("?nowelcome"); const dl = []; b.on("dialog", d => dl.push(d.message()));
    await b.setInputFiles("#fileOpen", dupf); await b.waitForFunction(() => S.loadedManifest, null, { timeout: 30000 }); await b.waitForTimeout(600);
    const want = "Ce fichier n'est pas conforme : le membre « " + member + " » y figure 3 fois. Seule la dernière copie est lue. Reconstruisez-le pour le réparer.";
    for (let i = 0; i < 30 && !dl.length; i++) await b.waitForTimeout(200);
    check(dl.includes(want), "B6 builder: opened (not refused), with « " + want + " » " + JSON.stringify(dl).slice(0, 200));
    const ck = await b.evaluate(w => runChecks().filter(i => i.msg === w).map(i => i.sev), want); check(ck.join() === "minor", "B6 builder: the same line under « À relire » at step 7 (" + ck.join() + ")");
    await b.evaluate(() => { go("build"); window.__dl = []; $("#btnBuild").click(); }); for (let i = 0; i < 40; i++) { if (await b.evaluate(() => window.__dl.some(x => x.type === "application/vnd.cof.character+zip"))) break; const x = await b.$("#dlg.on .dbtns .primary"); if (x) await x.click().catch(() => { }); await b.waitForTimeout(250); }
    const fixed = path.join(WORK, "dup-rebuilt.cof"); await getCof(b, fixed); const mm = members(fixed);
    check(mm.filter(x => x === member).length === 1 && await b.evaluate(w => !runChecks().some(i => i.msg === w), want), "B6 builder: rebuilt → the member once, the line gone"); validate(fixed, "B6 rebuilt"); await b.ctx.close();
    const v = await open(""); const vl = []; v.on("dialog", d => vl.push(d.message())); await v.goto(v.url().replace(/builder\/.*$/, "viewer/index.html")); await v.waitForTimeout(500);
    await v.evaluate(() => { try { localStorage.setItem("cof-viewer-lang", "fr"); } catch (e) { } });
    await v.setInputFiles("#file", dupf); await v.waitForTimeout(1500);
    const ve = "le membre « " + member + " » y figure 3 fois. Seule la dernière copie est lue. Ouvrez-le dans le builder et reconstruisez-le pour le réparer.";
    check(vl.some(x => x.includes(ve) || x.includes("“" + member + "” appears 3 times")) && await v.evaluate(() => !document.getElementById("app").hidden), "B6 explorer: opened, with the warning (" + (vl[0] || "").slice(0, 160) + ")"); await v.ctx.close(); }

  /* ---------- 9. lot 14b B8: the declared minor follows the same list as `cof validate` ---------- */
  { const cast = fs.readFileSync(path.join(ROOT, "cli", "cof_cli", "cast.py"), "utf8"), val = fs.readFileSync(path.join(ROOT, "cli", "cof_cli", "validate.py"), "utf8"), psy = fs.readFileSync(path.join(ROOT, "cli", "cof_cli", "psyche.py"), "utf8");
    const tup = (src, re) => { const m = src.match(re); return m ? [...m[1].matchAll(/"([^"]+)"/g)].map(x => x[1]) : null; };
    const cli = { id: tup(cast, /for k in \(([^)]*"given_name"[^)]*)\)/), ps: tup(cast, /for k in \(([^)]*"archetype"[^)]*)\)/), presetIO: /identity_override/.test(cast) && /"prompts"/.test(cast),
      mem: /\.get\("memories"\):\s*\n\s*used\.append\("elements\.memories"\)/.test(val), lang: /\.get\("language"\) for i in/.test(val), media: /role"\) == "memory-media"/.test(val) && /as_remembered/.test(val),
      psyCat: /used12 = \["elements\.psyche"\]/.test(val), axes: [...val.matchAll(/\("(memories|psyche)", "(memory|node)", \(([^)]*)\)\)/g)].map(m => m[1] + ":" + [...m[3].matchAll(/"([^"]+)"/g)].map(x => x[1]).join(",")),
      tags: (psy.match(/RISK_TAGS\s*=\s*\{([^}]*)\}/) || [, ""])[1].match(/"psyche-[a-z]+"/g)?.map(x => x.replace(/"/g, "")) || [] };
    const q = await open("?nowelcome"); const B = await q.evaluate(() => JSON.parse(JSON.stringify(COF_ADDITIONS)));
    const same = (a, b) => JSON.stringify([...(a || [])].sort()) === JSON.stringify([...(b || [])].sort());
    check(same(cli.id, B["1.1"].identity) && same(cli.ps, B["1.1"].psycheFile) && cli.presetIO && same(B["1.1"].preset, ["identity_override", "prompts"]) && cli.mem && B["1.1"].category.includes("memories") && cli.lang && B["1.1"].identityTruthy.includes("language") && cli.media && B["1.1"].assetRole.includes("memory-media") && B["1.1"].assetKey.includes("as_remembered")
      && cli.psyCat && B["1.2"].category.includes("psyche") && same(cli.tags, B["1.2"].contentTags) && cli.axes.join("|") === "memories:what|psyche:who,where,what" && same(B["1.2"].memoryNode, ["what"]) && same(B["1.2"].psycheNode, ["who", "where", "what"]),
      "B8 parity: the builder's table of 1.1 / 1.2 additions is the CLI's list " + JSON.stringify(cli));
    const buildWith = async (tag, setup) => { const k = await open("?nowelcome"); await k.evaluate(setup); await k.evaluate(() => { setMode("advanced"); go("build"); window.__dl = []; $("#btnBuild").click(); }); await k.waitForTimeout(300);
      for (let i = 0; i < 40; i++) { if (await k.evaluate(() => window.__dl.some(x => x.type === "application/vnd.cof.character+zip"))) break; const x = await k.$("#dlg.on .dbtns .primary"); if (x) await x.click().catch(() => { }); await k.waitForTimeout(250); }
      const out = path.join(WORK, "cof-" + tag + ".cof"); await getCof(k, out); await k.ctx.close(); const { m } = unpackAll(out); return { out, cof: m.cof }; };
    for (const [tag, want, setup] of [["plain", "1.0", () => { S.identities[S.defaultIdentity].name = "Simple"; }],
      ["given", "1.1", () => { const I = S.identities[S.defaultIdentity]; I.given_name = "Adv"; I.name = "Adv"; }],
      ["family", "1.1", () => { const I = S.identities[S.defaultIdentity]; I.family_name = "Roy"; I.name = "Roy"; }],
      ["nicknames", "1.1", () => { const I = S.identities[S.defaultIdentity]; I.name = "Lou"; I.nickname = "Loulou; La Lou"; }]]) {
      const r = await buildWith(tag, setup); check(r.cof === want, `B8: ${tag} → cof "${r.cof}" (expected "${want}")`); validate(r.out, "B8 " + tag); }
    await q.ctx.close(); }

  /* ---------- 10. lot 15 C1: the owner's shape — N assets sharing one path, the member N times, one sample entry in profile.json ---------- */
  { const k = await open("?nowelcome"); await k.evaluate(async b => { const s0 = atob(b); const u = new Uint8Array(s0.length); for (let i = 0; i < s0.length; i++) u[i] = s0.charCodeAt(i); S.identities[S.defaultIdentity].name = "Roboplouf"; setMode("advanced");
      const vv = addVariant("voice", { kind: "samples", samples: [] }); await onFiles("voice", vv, variants("voice")[vv], "sample", [new File([u], "roboplouf.mp3", { type: "audio/mpeg" })]); }, fs.readFileSync(MP3).toString("base64"));
    await k.evaluate(() => { go("build"); window.__dl = []; $("#btnBuild").click(); }); for (let i = 0; i < 40; i++) { if (await k.evaluate(() => window.__dl.some(x => x.type === "application/vnd.cof.character+zip"))) break; const x = await k.$("#dlg.on .dbtns .primary"); if (x) await x.click().catch(() => { }); await k.waitForTimeout(250); }
    const base = path.join(WORK, "robo-base.cof"); await getCof(k, base); await k.ctx.close();
    const bad = path.join(WORK, "robo-bad.cof");
    let r = spawnSync(process.env.PYTHON || "python3", ["-c", `
import zipfile,json,sys,warnings
warnings.simplefilter("ignore")
a=zipfile.ZipFile(sys.argv[1]);m=json.loads(a.read("manifest.json"))
s=[x for x in m["assets"] if x.get("role")=="voice-sample"][0]
extra=[dict(s,id=s["id"]+"-x1"),dict(s,id=s["id"]+"-x2")]
i=m["assets"].index(s);m["assets"][i:i]=extra
b=zipfile.ZipFile(sys.argv[2],"w")
for n in a.namelist():
    d=json.dumps(m,indent=2).encode() if n=="manifest.json" else a.read(n)
    b.writestr(a.getinfo(n),d)
    if n==s["path"]:
        b.writestr(a.getinfo(n),d);b.writestr(a.getinfo(n),d)
b.close();print(s["id"]+" "+s["path"])`, base, bad], { encoding: "utf8" });
    const [sid, spath] = r.stdout.trim().split(" "); const pm = JSON.parse(spawnSync(process.env.PYTHON || "python3", ["-c", "import zipfile,json,sys;z=zipfile.ZipFile(sys.argv[1]);m=json.loads(z.read('manifest.json'));v=m['elements']['voice']['variants'];k=list(v)[0];print(json.dumps({'n':sum(1 for x in m['assets'] if x.get('path')==sys.argv[2]),'prof':json.loads(z.read(v[k]['profile']))['samples'][0] if v[k].get('profile') else None}))", bad, spath], { encoding: "utf8" }).stdout);
    check(r.status === 0 && members(bad).filter(x => x === spath).length === 3 && pm.n === 3 && (pm.prof && (pm.prof.id === sid || pm.prof === sid)), "C1: the owner's shape built by the test — 3 assets with one path, the member 3 times, profile.json's sample cites " + sid + " " + JSON.stringify(pm));
    let rel = py(["-m", "cof_cli.cli", "validate", bad], REL_CLI); check(rel.status !== 0, "C1: the released CLI refuses it (as for the owner's file)");
    const b = await open("?nowelcome"); const dl = []; b.on("dialog", d => dl.push(d.message())); await b.setInputFiles("#fileOpen", bad); await b.waitForFunction(() => S.loadedManifest, null, { timeout: 30000 }); for (let i = 0; i < 30 && !dl.length; i++) await b.waitForTimeout(200);
    const st = await b.evaluate(() => ({ n: S.assets.filter(a => a.role === "voice-sample").length, ids: S.assets.filter(a => a.role === "voice-sample").map(a => a.id), merged: S._mergedAssets }));
    check(dl.some(x => /y figure 3 fois/.test(x)) && st.n === 1 && st.ids[0] === sid, "C1: opened with the warning; the three assets merged into the one the voice cites (" + sid + ") " + JSON.stringify(st.merged));
    await b.evaluate(() => { go("build"); window.__dl = []; $("#btnBuild").click(); }); for (let i = 0; i < 40; i++) { if (await b.evaluate(() => window.__dl.some(x => x.type === "application/vnd.cof.character+zip"))) break; const x = await b.$("#dlg.on .dbtns .primary"); if (x) await x.click().catch(() => { }); await b.waitForTimeout(250); }
    const fixed = path.join(WORK, "robo-fixed.cof"); await getCof(b, fixed); await b.ctx.close();
    const mm = members(fixed); const { m } = unpackAll(fixed); const va = (m.assets || []).filter(a => a.role === "voice-sample");
    check(mm.filter(x => /\.mp3$/.test(x)).length === 1 && va.length === 1 && va[0].id === sid && va[0].path === spath, "C1: rebuilt → one member, one asset (" + va.map(a => a.id + " " + a.path).join() + ")"); validate(fixed, "C1 rebuilt");
    const c = await open("?nowelcome"); const dl2 = []; c.on("dialog", d => dl2.push(d.message())); await c.setInputFiles("#fileOpen", fixed); await c.waitForFunction(() => S.loadedManifest, null, { timeout: 30000 }); await c.waitForTimeout(1500);
    check(!dl2.some(x => /n'est pas conforme/.test(x)) && await c.evaluate(() => !runChecks().some(i => /n'est pas conforme/.test(i.msg))), "C1: reopened → no warning"); await c.ctx.close(); }

  { /* D8 (lot 15): members the manifest cites but the archive lacks — said under « À relire », never an empty card written in place of a missing one */
    // the example is copied into the work folder first: « cof pack » rewrites the folder's manifest (completeness), never the repository's
    const pk = (ex, name) => { const d = path.join(WORK, name + "-src"); fs.rmSync(d, { recursive: true, force: true }); fs.cpSync(path.join(EX, ex), d, { recursive: true }); const o = path.join(WORK, name + ".cof"); const r = py(["-m", "cof_cli.cli", "pack", d, "-o", o, "--force"]); check(r.status === 0, "D8: packed " + ex + " " + r.stderr.slice(0, 200)); return o; };
    const without = (src, name, drop) => { const o = path.join(WORK, name + ".cof"); const r = py(["-c", "import zipfile,sys\na=zipfile.ZipFile(sys.argv[1]);b=zipfile.ZipFile(sys.argv[2],'w')\nfor i in a.infolist():\n    if i.filename!=sys.argv[3]:b.writestr(i,a.read(i.filename))\nb.close()", src, o, drop]); check(r.status === 0, "D8: " + name + " made without " + drop); return o; };
    const build = async (b, out) => { await b.evaluate(() => { window.__dl = []; go("build"); $("#btnBuild").click(); }); for (let i = 0; i < 60; i++) { if (await b.evaluate(() => window.__dl.some(x => x.type === "application/vnd.cof.character+zip"))) break; const x = await b.$("#dlg.on .dbtns .primary"); if (x) await x.click().catch(() => { }); await b.waitForTimeout(250); } await getCof(b, out); };
    const openF = async f => { const b = await open("?nowelcome"); const dl = []; b.on("dialog", d => dl.push(d.message())); await b.setInputFiles("#fileOpen", f); await b.waitForFunction(() => S.loadedManifest, null, { timeout: 30000 }); await b.waitForTimeout(400); b.dl = dl; return b; };
    const issues = b => b.evaluate(() => runChecks().map(i => i.sev + "|" + i.msg));
    const t1 = pk("01-clara-text-only", "d8-text"); const srcPsy = JSON.parse(zread(t1, "elements/personality/p1/psyche.json"));
    // a missing card (the hunter's member-absent): psyche sheet kept, the build blocked while the card is empty, then the card written from what was typed
    { const f = without(t1, "d8-nocard", "elements/personality/p1/card.json"); const b = await openF(f);
      let is = await issues(b); const ln = is.find(x => /p1\/card\.json/.test(x)) || "";
      check(ln === "error|Le fichier cite « elements/personality/p1/card.json », absent de l'archive : la fiche de personnalité (p1) est vide. Remplissez-la (Personnalité) ou retirez cette déclinaison — le builder n'écrit pas de fiche vide." && await b.evaluate(() => !!S.elements.personality.variants.p1._psycheRaw), "D8: missing card → a blocking line that says what to do; the psyche sheet read anyway — " + ln);
      b.dl.length = 0; await b.evaluate(() => { go("build"); $("#btnBuild").click(); }); await b.waitForTimeout(500);
      check(b.dl.some(x => /^Corrigez d'abord/.test(x) && /p1\/card\.json/.test(x)) && await b.evaluate(() => !window.__dl.some(x => x.type === "application/vnd.cof.character+zip")), "D8: nothing is written while the card is empty");
      await b.evaluate(() => { S.elements.personality.variants.p1.card.description = "Typed again by the user."; }); is = await issues(b);
      check(is.some(x => x === "minor|Le fichier cite « elements/personality/p1/card.json », absent de l'archive : la carte est réécrite à partir de ce que vous avez saisi."), "D8: once typed, « À relire » says the card is written from what was typed");
      const out = path.join(WORK, "d8-nocard-out.cof"); await build(b, out); await b.ctx.close();
      const card = JSON.parse(zread(out, "elements/personality/p1/card.json")), psy = JSON.parse(zread(out, "elements/personality/p1/psyche.json") || "null");
      check(card.data.description === "Typed again by the user." && psy && JSON.stringify(psy.traits.big5) === JSON.stringify(srcPsy.traits.big5), "D8: rebuilt — the card from the typed text, the psyche sheet kept (big5 " + JSON.stringify(psy && psy.traits.big5) + ")");
      validate(out, "D8 missing card, rebuilt"); }
    // a missing psyche sheet
    { const f = without(t1, "d8-nopsy", "elements/personality/p1/psyche.json"); const b = await openF(f); const is = await issues(b);
      check(is.includes("minor|Le fichier cite « elements/personality/p1/psyche.json », absent de l'archive : la référence est retirée à la reconstruction."), "D8: missing psyche sheet → « À relire » " + JSON.stringify(is.filter(x => /psyche/.test(x))));
      const out = path.join(WORK, "d8-nopsy-out.cof"); await build(b, out); await b.ctx.close(); const m = JSON.parse(zread(out, "manifest.json"));
      check(!m.elements.personality.variants.p1.psyche && !members(out).includes("elements/personality/p1/psyche.json"), "D8: rebuilt — no psyche reference, no psyche member (as said)"); validate(out, "D8 missing psyche, rebuilt"); }
    // a missing image member (an asset)
    { const t3 = pk("03-clara-photos", "d8-photos"); const m0 = JSON.parse(zread(t3, "manifest.json")); const a = m0.assets.find(x => /\.jpg$/.test(x.path) && !/head\.front/.test(x.path) && !m0.assets.some(y => y.source === x.id || y.derived_from === x.id));   // an image nothing is derived from (a derived file whose source is gone is already a blocking error)
      const f = without(t3, "d8-noimg", a.path); const b = await openF(f); const is = await issues(b);
      check(is.includes("minor|Le fichier cite « " + a.path + " », absent de l'archive : la référence est retirée (elle ne sera pas réécrite).") && await b.evaluate(id => !S.assets.some(x => x.id === id), a.id), "D8: missing image member → said, and its asset gone at open (" + a.path + ")");
      check(!is.some(x => x.startsWith("error|")), "D8: no blocking error after dropping the image " + JSON.stringify(is.filter(x => x.startsWith("error|"))));
      const out = path.join(WORK, "d8-noimg-out.cof"); await build(b, out); await b.ctx.close(); const txt = zread(out, "manifest.json");
      check(!txt.includes('"' + a.id + '"') && !members(out).includes(a.path), "D8: rebuilt — neither the asset nor any reference to it"); validate(out, "D8 missing image, rebuilt"); }
    // Q8: an empty / non-JSON manifest — one translated sentence, the raw detail after it (builder and explorer)
    { const bad = path.join(WORK, "d8-badman.cof"); py(["-c", "import zipfile,sys\na=zipfile.ZipFile(sys.argv[1]);b=zipfile.ZipFile(sys.argv[2],'w')\nfor i in a.infolist():\n    b.writestr(i,b'' if i.filename=='manifest.json' else a.read(i.filename))\nb.close()", t1, bad]);
      const b = await open("?nowelcome"); const dl = []; b.on("dialog", d => dl.push(d.message())); await b.setInputFiles("#fileOpen", bad); await b.waitForTimeout(1200);
      check(dl.some(x => /^Ouverture impossible : le manifest\.json de ce fichier est absent ou n'est pas du JSON valide\. \(manifest\.json: .+\)$/.test(x)), "Q8 builder: « " + (dl[0] || "") + " »"); await b.ctx.close();
      const v = await open(""); const vl = []; v.on("dialog", d => vl.push(d.message())); await v.addInitScript(() => { try { localStorage.setItem("cof-viewer-lang", "fr"); } catch (e) { } }); await v.goto(v.url().replace(/builder\/.*$/, "viewer/index.html")); await v.waitForTimeout(500);
      await v.setInputFiles("#file", bad); await v.waitForTimeout(1200); const et = await v.evaluate(() => { const e = document.querySelector("#err") || document.querySelector(".err:not([hidden])"); return e ? e.textContent : ""; });
      const said = et || vl[0] || ""; check(/^This file is not a readable \.cof: its manifest\.json is missing or is not valid JSON\. \(manifest\.json[ :]/.test(said) && !/missing or not valid JSON/.test(said), "Q8 explorer: « " + said + " »"); await v.ctx.close(); }
    // Q10: archive members cited nowhere — the ones the rebuild will not write back are said (count and first names); nothing else changes
    { const f = path.join(WORK, "d8-extra.cof"); py(["-c", "import zipfile,sys\na=zipfile.ZipFile(sys.argv[1]);b=zipfile.ZipFile(sys.argv[2],'w')\nfor i in a.infolist():\n    b.writestr(i,a.read(i.filename))\nb.writestr('elements/undeclared/stray.txt','x');b.writestr('elements/personality/zz/orphan.txt','y');b.writestr('elements/personality/p1/notes.md','kept');b.close()", t1, f]);
      const b = await openF(f); const is = await issues(b);
      check(is.includes("minor|Fichiers de l'archive cités nulle part, non réécrits à la reconstruction (2) : « elements/undeclared/stray.txt », « elements/personality/zz/orphan.txt ».") || is.includes("minor|Fichiers de l'archive cités nulle part, non réécrits à la reconstruction (2) : « elements/personality/zz/orphan.txt », « elements/undeclared/stray.txt »."), "Q10: the two members the rebuild drops are said; the one kept with its variant is not " + JSON.stringify(is.filter(x => /nulle part/.test(x))));
      const plan = await b.evaluate(async () => (await writePlan("cof")).lines.join(" | "));
      check(/Fichiers de l'archive cités nulle part, non réécrits à la reconstruction \(2\)/.test(plan), "F4: the Q10 line in « Construire le .cof ? » too — " + plan.slice(0, 200));
      const dd = await b.evaluate(() => { const keep = S._missing; S._missing = [{ path: "elements/voice/v1/samples/x.txt", kind: "other" }, { path: "elements/voice/v1/samples/x.txt", kind: "other" }]; const n = runChecks().filter(i => /x\.txt/.test(i.msg)).length; S._missing = keep; return n; });
      check(dd === 1, "F4: a missing file cited by two merged assets is said once (" + dd + ")");
      const out = path.join(WORK, "d8-extra-out.cof"); await build(b, out); await b.ctx.close(); const mm = members(out);
      check(mm.includes("elements/personality/p1/notes.md") && !mm.includes("elements/undeclared/stray.txt") && !mm.includes("elements/personality/zz/orphan.txt"), "Q10: what is kept or dropped is unchanged (notes.md kept with p1; the two others dropped, as said)"); }
    // E3 (lot 15): two manifest entries for one path, the member present once (valid for the CLI) — the merge at open is said
    { const t3 = pk("03-clara-photos", "e3-photos"); const e3 = path.join(WORK, "e3-twin.cof");
      const r = py(["-c", "import zipfile,json,sys\na=zipfile.ZipFile(sys.argv[1]);m=json.loads(a.read('manifest.json'))\nx=[s for s in m['assets'] if s['path'].endswith('.jpg')][-1];m['assets'].append(dict(x,id=x['id']+'-twin'))\nb=zipfile.ZipFile(sys.argv[2],'w')\nfor i in a.infolist():\n    b.writestr(i,json.dumps(m) if i.filename=='manifest.json' else a.read(i.filename))\nb.close();print(x['path'])", t3, e3]);
      const twin = r.stdout.trim(); const b = await openF(e3); const is = await issues(b);
      check(is.includes("minor|Deux entrées du manifeste désignaient le même fichier « " + twin + " » : elles sont réunies."), "E3: the merge of two entries for « " + twin + " » is said " + JSON.stringify(is.filter(x => /réunies|figure/.test(x)))); await b.ctx.close(); }
    // S1 (lot 15): removal confirmations in one shape — « Retirer « x » ? » and a « Retirer » button (a relation, a memory's media)
    { const dlgOf = async (b, sel) => { await b.evaluate(q => document.querySelector(q).click(), sel); await b.waitForSelector("#dlg.on", { timeout: 5000 }); const r = await b.evaluate(() => ({ h: document.querySelector("#dlg h3").textContent, btn: [...document.querySelectorAll("#dlg.on .dbtns button")].map(x => x.textContent) })); await b.evaluate(() => [...document.querySelectorAll("#dlg.on .dbtns button")].find(x => /Annuler/.test(x.textContent)).click()); return r; };
      const b = await openF(pk("11-duo-clara-martien", "s1-duo")); await b.evaluate(() => go("identity")); await b.waitForTimeout(300);
      let r = await dlgOf(b, "[data-rdel]"); check(/^Retirer « .+ » \?$/.test(r.h) && r.btn.includes("Retirer"), "S1: a relation — " + JSON.stringify(r)); await b.ctx.close();
      const c = await openF(pk("10-clara-mercier", "s1-clara")); await c.evaluate(() => { go("memories"); renderMemories(); document.querySelectorAll("#memList details").forEach(d => d.open = true); }); await c.waitForTimeout(400);
      if (!(await c.$("[data-mrm]"))) await c.evaluate(() => { const b = [...document.querySelectorAll("#memList [data-mid]")].length ? null : document.querySelector("#memList .variant summary, #memList [data-vfold]"); if (b) b.click(); }); await c.waitForTimeout(300);
      if (await c.$("[data-mrm]")) { r = await dlgOf(c, "[data-mrm]"); check(/^Retirer « .+ » \?$/.test(r.h) && r.btn.includes("Retirer") && !r.btn.includes("retirer"), "S1: a memory's media — " + JSON.stringify(r)); } else check(false, "S1: no memory media button found in the Memories panel");
      await c.ctx.close(); }
    // S2 (lot 15): the files table names a re-encoded image as the archive will hold it
    { const b = await open("?nowelcome"); const r = await b.evaluate(() => { const a = { id: "s2", path: "elements/appearance/a1/head.front.3.png", mediaType: "image/png", role: "view", _name: "photo.png" }; const out = [archiveName(a)];
        $("#b_imgfmt").value = "keep"; $("#b_maxside").value = "0"; out.push(archiveName(a)); $("#b_imgfmt").value = "webp"; out.push(archiveName(a)); out.push(archiveName(Object.assign({}, a, { _loaded: true }))); return out; });
      const row = await b.evaluate(() => { $("#b_imgfmt").value = "jpeg"; $("#b_maxside").value = "1024"; S.assets.push({ id: "s2b", path: "elements/appearance/a1/head.front.png", mediaType: "image/png", role: "view", bytes: 10 }); const r = fileRows().find(x => x.key === "asset:s2b"); S.assets.pop(); return r; });
      check(row && row.path === "elements/appearance/a1/head.front.jpg" && row.format === "PNG → JPEG" && row.name === "head.front.jpg", "F4: one truth per row — path and format as they will be written " + JSON.stringify(row && { p: row.path, f: row.format, n: row.name }));
      /* G3 (lot 15, changed on purpose): the name column is the member's final name, always — « photo.png » kept as PNG is written head.front.3.png */
      const g3 = await b.evaluate(() => { $("#b_imgfmt").value = "keep"; $("#b_maxside").value = "0"; S.assets.push({ id: "g3", path: "elements/voice/v1/samples/v.2.wav", mediaType: "audio/wav", role: "voice-sample", _name: "v.wav", bytes: 4 }); const r = fileRows().find(x => x.key === "asset:g3"); const html = filesTable([r], ["name", "path"]); S.assets.pop(); return { name: r.name, path: r.path, orig: r.orig, html: /fichier d(&#39;|&#x27;|')origine : v\.wav/.test(html) }; });
      check(g3.name === "v.2.wav" && g3.path === "elements/voice/v1/samples/v.2.wav" && g3.orig === "v.wav" && g3.html, "G3: a renamed file (not re-encoded) — the name column shows its final name, the original on a second line " + JSON.stringify(g3));
      check(JSON.stringify(r) === JSON.stringify(["head.front.3.jpg", "head.front.3.png", "head.front.3.webp", "head.front.3.png"]), "S2: JPEG → .jpg; kept → the name as given; WebP → .webp; an image of the opened file kept as is → unchanged " + JSON.stringify(r)); await b.ctx.close(); }
    // S4 (lot 15): replacing a « Character sheet » says so, under the sheet option
    { const b = await open("?nowelcome"); const r = await b.evaluate(async () => { setMode("advanced"); const mk = async n => { const c = document.createElement("canvas"); c.width = c.height = 8; const bl = await new Promise(r => c.toBlob(r, "image/png")); return new File([bl], n, { type: "image/png" }); };
        curCat = "appearance"; const vid = addVariant("appearance", { kind: "character-sheet", label: "Sheet" }); const v = variants("appearance")[vid];
        await onFiles("appearance", vid, v, "image", [await mk("first.png")]); renderPanel(); const before = !!document.querySelector("[data-sheetnote]");
        await onFiles("appearance", vid, v, "image", [await mk("second.png")]); renderPanel(); const n = document.querySelector("[data-sheetnote]"); return { before, note: n ? n.textContent : "", imgs: (v.images || []).length }; });
      check(!r.before && r.note === "✓ Planche remplacée : first.png → second.png." && r.imgs === 1, "S4: " + JSON.stringify(r)); await b.ctx.close(); }
    // F1 (lot 15): two DIFFERENT images must never land on one archive path (r24/r25 lost the added one: two assets, one member)
    { const t3 = pk("03-clara-photos", "f1-photos");
      const mkPng = (b, seed, name) => b.evaluate(async ([seed, name]) => { const c = document.createElement("canvas"); c.width = 640; c.height = 480; const x = c.getContext("2d"); for (let i = 0; i < 400; i++) { x.fillStyle = `hsl(${(i * 37 + seed * 91) % 360},70%,${30 + (i * seed) % 40}%)`; x.fillRect((i * 53) % 640, (i * 29 + seed) % 480, 40, 30); } const bl = await new Promise(r => c.toBlob(r, "image/png")); return new File([bl], name, { type: "image/png" }); }, [seed, name]);
      const addPng = (b, vid, seed, name) => b.evaluate(async ([vid, seed, name]) => { const c = document.createElement("canvas"); c.width = 640; c.height = 480; const x = c.getContext("2d"); for (let i = 0; i < 400; i++) { x.fillStyle = `hsl(${(i * 37 + seed * 91) % 360},70%,${30 + (i * seed) % 40}%)`; x.fillRect((i * 53) % 640, (i * 29 + seed) % 480, 40, 30); } const bl = await new Promise(r => c.toBlob(r, "image/png")); await onFiles("appearance", vid, variants("appearance")[vid], "image", [new File([bl], name, { type: "image/png" })]); return S.assets.filter(a => (variants("appearance")[vid].images || []).includes(a.id)).map(a => a.path); }, [vid, seed, name]);
      const imgsOf = (f, vid) => { const { m } = unpackAll(f); const ids = m.elements.appearance.variants[vid].images || []; return ids.map(id => (m.assets.find(a => a.id === id) || {}).path); };
      const oneMemberEach = f => { const mm = members(f); const { m } = unpackAll(f); const paths = m.assets.filter(a => a.path).map(a => a.path); return paths.length === new Set(paths).size && paths.every(p => mm.filter(x => x === p).length === 1) && mm.length === new Set(mm).size; };
      // 1. the opened file's head.front.jpg kept as is + a PNG of the same view added (re-encoded to JPEG at build)
      { const b = await openF(t3); const added = await addPng(b, "f1", 1, "head.front.png"); const out = path.join(WORK, "f1-a.cof"); await build(b, out); await b.ctx.close();
        const im = imgsOf(out, "f1"); check(added.some(x => /head\.front\.2\.png$/.test(x)) && im.includes("elements/appearance/f1/head.front.jpg") && im.includes("elements/appearance/f1/head.front.2.jpg") && oneMemberEach(out), "F1 (a): the added PNG named after the archive's future names — both images written " + JSON.stringify(im)); validate(out, "F1 jpg in file + png added");
        const r = await openF(out); check(await r.evaluate(() => (variants("appearance").f1.images || []).length) === 4, "F1: reopened, f1 holds its three images plus the added one"); await r.ctx.close(); }
      // 2. the other order: a PNG first (kept as PNG), then the format switched to JPEG before the build — the build net renames
      { const b = await openF(t3); await b.evaluate(() => { $("#b_imgfmt").value = "keep"; $("#b_maxside").value = "0"; }); await addPng(b, "f1", 2, "head.front.png");
        await b.evaluate(() => { const a = S.assets.find(x => /f1\/head\.front\.png$/.test(x.path)); if (a) { const bl = S.files.get(a.path); S.files.delete(a.path); a.path = a.path.replace(/head\.front\.png$/, "head.front.png"); S.files.set(a.path, bl); } $("#b_imgfmt").value = "jpeg"; $("#b_maxside").value = "1024"; });
        const out = path.join(WORK, "f1-b.cof"); await build(b, out); const ren = await b.evaluate(() => S._buildRenamed); await b.ctx.close();
        const im = imgsOf(out, "f1"); check(im.includes("elements/appearance/f1/head.front.jpg") && im.some(x => /head\.front\.\d\.jpg$/.test(x)) && oneMemberEach(out) && ren.length === 1, "F1 (b): a PNG that becomes head.front.jpg at build is renamed, every reference follows " + JSON.stringify([im, ren])); validate(out, "F1 build net"); }
      // 3. two PNGs of the same view in one session (a new character)
      { const b = await openF(t3); await addPng(b, "b1", 3, "body.front.png"); await addPng(b, "b1", 4, "body.front.png"); const out = path.join(WORK, "f1-c.cof"); await build(b, out); await b.ctx.close();
        const im = imgsOf(out, "b1"); check(im.filter(x => /body\.front(\.\d)?\.jpg$/.test(x)).length === 3 && oneMemberEach(out), "F1: two PNGs of one view added to a variant that holds body.front.jpg — three distinct members " + JSON.stringify(im)); validate(out, "F1 two PNGs"); } }
    // F2 (lot 15): the self-check at the end of the build — each inconsistency, forced through a hook, refuses the build with the path, logs it, downloads nothing
    { const t3c = pk("03-clara-photos", "f2-photos");
      const cases = {
        "a member twice": ["const x=e.find(z=>/\\.jpg$/.test(z.name));e.push({name:x.name,data:x.data});window.__p=x.name", /member written 2 times/],
        "bytes": ["const a=m.assets.find(z=>/\\.jpg$/.test(z.path));a.bytes=a.bytes+1;window.__p=a.path", /bytes \d+ declared/],
        "sha256": ["const a=m.assets.find(z=>/\\.jpg$/.test(z.path));a.sha256='1'.repeat(64);window.__p=a.path", /sha256 differs/],
        "asset without member": ["const a=m.assets.find(z=>/\\.jpg$/.test(z.path));e.splice(e.findIndex(z=>z.name===a.path),1);window.__p=a.path", /0 member/],
        "cited file missing": ["const v=Object.values(m.elements.appearance.variants)[0];v.params='elements/appearance/zz/none.json';window.__p=v.params", /cited, not in the archive/],
        /* K2 (lot 15): references — an asset id cited anywhere that the manifest does not hold */
        "variant image unknown": ["const [vid,v]=Object.entries(m.elements.appearance.variants)[0];v.images=[...(v.images||[]),'a-nope'];window.__p='appearance.'+vid+'.images'", /unknown asset a-nope/],
        "memory media unknown": ["m.elements.memories={variants:{ev9:{kind:'moment',label:'x',memory:'elements/memories/ev9/memory.json',media:['a-nope']}}};e.push({name:'elements/memories/ev9/memory.json',data:new TextEncoder().encode('{}')});window.__p='memories.ev9.media'", /unknown asset a-nope/],
        "primary_image unknown": ["const pid=Object.keys(m.presets)[0];m.presets[pid].primary_image='a-nope';window.__p='presets.'+pid+'.primary_image'", /unknown asset a-nope/],
        "thumbnail_source unknown": ["m.thumbnail_source='a-nope';window.__p='thumbnail_source'", /unknown asset a-nope/],
        "preset slot unknown": ["const pid=Object.keys(m.presets)[0];(m.presets[pid].slots.appearance=m.presets[pid].slots.appearance||[]).push('zz9');window.__p='presets.'+pid+'.slots.appearance'", /unknown variant zz9/],
        "asset source unknown": ["const a=m.assets.find(z=>z.role==='derived')||m.assets[0];a.source='a-nope';window.__p='asset '+a.id+'.source'", /unknown asset a-nope/] };
      for (const [tag, [code, re]] of Object.entries(cases)) {
        const b = await openF(t3c); const dl = []; b.on("dialog", d => dl.push(d.message()));
        const r = await b.evaluate(async code => { window.__selfCheckHook = new Function("m", "e", code); const m0 = COFAI.log.entries().length; window.__dl = []; let err = null;
          try { await buildBlob({ maxside: "0", fmt: "keep", loaded: "keep" }); } catch (x) { err = x.message; } window.__selfCheckHook = null;
          return { err, p: window.__p, notes: COFAI.log.entries().slice(m0).filter(x => x.kind === "note").map(x => x.message), dl: window.__dl.filter(x => x.type === "application/vnd.cof.character+zip").length }; }, code);
        check(r.err && r.err.startsWith("Construction annulée : le fichier produit serait incohérent (« " + r.p) && dl.some(x => x === r.err) && r.notes.some(x => x.startsWith(r.p + " — ") && re.test(x)) && r.dl === 0, "F2 (" + tag + "): refused, the path named, the log has it, nothing downloaded — " + JSON.stringify(r).slice(0, 260));
        await b.ctx.close(); }
      const b = await openF(t3c); const ok2 = await b.evaluate(async () => { try { await buildBlob({ maxside: "0", fmt: "keep", loaded: "keep" }); return true; } catch (x) { return x.message; } }); check(ok2 === true, "F2: a sound build passes the self-check (" + ok2 + ")"); await b.ctx.close(); }
    // G1 (lot 15): names the format refuses (« a..b.txt », « ..txt », « v1..final.wav ») — cleaned when added; renamed and said when opened; the build net checks every member
    { const b = await open("?nowelcome"); const added = await b.evaluate(async () => { setMode("advanced"); S.identities[S.defaultIdentity].name = "G1"; const vid = addVariant("files", { kind: "document", label: "docs" }); const v = variants("files")[vid];
        for (const n of ["a..b.txt", "..txt", "v1..final.wav", ".hidden"]) await onFiles("files", vid, v, "file", [new File(["x" + n], n, { type: "text/plain" })]); return S.assets.filter(a => (v.files || []).includes(a.id)).map(a => a.path.split("/").pop()); });
      check(JSON.stringify(added) === JSON.stringify(["a.b.txt", "txt", "v1.final.wav", "hidden"]) && added.every(x => /^(?!.*\.\.)[A-Za-z0-9._-]+$/.test(x)), "G1 (a): added names cleaned: dots collapsed, leading dots stripped " + JSON.stringify(added));
      // G2 (lot 15): accented names transliterated, the rest of the rule kept
      const tr = await b.evaluate(async () => { const vid = Object.keys(variants("files"))[0], v = variants("files")[vid]; const before = new Set(v.files || []);
        for (const n of ["Éric.txt", "Été 2020.txt", "é.txt", "cœur.md", "Straße.txt"]) await onFiles("files", vid, v, "file", [new File(["y" + n], n, { type: "text/plain" })]); return S.assets.filter(a => (v.files || []).includes(a.id) && !before.has(a.id)).map(a => a.path.split("/").pop()); });
      check(JSON.stringify(tr) === JSON.stringify(["Eric.txt", "Ete-2020.txt", "e.txt", "coeur.md", "Strasse.txt"]), "G2: « Éric.txt » → Eric.txt, « Été 2020.txt » → Ete-2020.txt, « é.txt » → e.txt, œ → oe, ß → ss " + JSON.stringify(tr));
      // G4 (lot 15): two names that differ only by case are written as two distinct names (a case-insensitive extractor would overwrite one); a file without extension has no format word
      await b.evaluate(async () => { const vid = Object.keys(variants("files"))[0], v = variants("files")[vid]; for (const [n, c] of [["image.txt", "lower"], ["IMAGE.TXT", "UPPER"], ["noext", "z"]]) await onFiles("files", vid, v, "file", [new File([c], n, { type: n === "noext" ? "" : "text/plain" })]); });
      const fmt = await b.evaluate(() => (fileRows().find(r => /\/noext$/.test(r.path)) || {}).format);
      check(fmt === "application/octet-stream", "G4: a file without extension shows no path as its format (" + fmt + ")");
      const out = path.join(WORK, "g1-added.cof"); await build(b, out); await b.ctx.close(); validate(out, "G1 added");
      { const mm = members(out).filter(x => /\/image(\.\d+)?\.txt$/i.test(x)); check(mm.length === 2 && new Set(mm.map(x => x.toLowerCase())).size === 2, "G4: image.txt and IMAGE.TXT written under names that differ without case " + JSON.stringify(mm)); }
      const hand = path.join(WORK, "g1-hand.cof"); const t1h = pk("01-clara-text-only", "g1-src");
      py(["-c", "import zipfile,json,sys,hashlib\na=zipfile.ZipFile(sys.argv[1]);m=json.loads(a.read('manifest.json'));d=b'hello'\nm['elements']['files']={'variants':{'fi1':{'kind':'document','label':'v1','files':['a-x']}}}\nm['assets'].append({'id':'a-x','path':'elements/files/fi1/a..b.txt','role':'document','mediaType':'text/plain','bytes':len(d),'sha256':hashlib.sha256(d).hexdigest(),'license':'CC0-1.0'})\nb=zipfile.ZipFile(sys.argv[2],'w')\nfor i in a.infolist():\n    b.writestr(i,json.dumps(m) if i.filename=='manifest.json' else a.read(i.filename))\nb.writestr('elements/files/fi1/a..b.txt',d);b.close()", t1h, hand]);
      /* K5 (lot 15, changed on purpose): an opened file whose ASSET path holds « .. » inside a name (older builders wrote such files) opens, is renamed and said — it was refused at open */
      { const c = await openF(hand); const is = await issues(c); const ap = await c.evaluate(() => S.assets.find(a => a.id === "a-x").path);
        check(ap === "elements/files/fi1/a.b.txt" && is.includes("minor|Chemin non conforme au format (« elements/files/fi1/a..b.txt ») : le fichier est écrit « elements/files/fi1/a.b.txt » à la reconstruction."), "K5: « a..b.txt » opened, renamed, said " + JSON.stringify([ap, is.filter(x => /conforme/.test(x))]));
        const o5 = path.join(WORK, "k5-out.cof"); await build(c, o5); await c.ctx.close(); validate(o5, "K5 opened a..b.txt, rebuilt"); check(members(o5).includes("elements/files/fi1/a.b.txt"), "K5: written as a.b.txt"); }
      { const bad = path.join(WORK, "k5-seg.cof"); py(["-c", "import zipfile,json,sys\na=zipfile.ZipFile(sys.argv[1]);m=json.loads(a.read('manifest.json'));m['assets'][-1]['path']='elements/files/../x.txt'\nb=zipfile.ZipFile(sys.argv[2],'w')\nfor i in a.infolist():\n    b.writestr(i,json.dumps(m) if i.filename=='manifest.json' else a.read(i.filename))\nb.close()", hand, bad]);
        const c = await open("?nowelcome"); const dl = []; c.on("dialog", d => dl.push(d.message())); await c.setInputFiles("#fileOpen", bad); await c.waitForTimeout(1500);
        check(dl.some(x => x === "Ouverture impossible : chemin dangereux dans l'archive : elements/files/../x.txt"), "K5 / L5 (changed on purpose: the sentence now says what it is, with the path): « .. » as a path segment stays refused at open — " + (dl[0] || "")); await c.ctx.close(); }
      // a member nothing cites (kept as read) with such a name: renamed at open, said, rebuilt valid
      const hand2 = path.join(WORK, "g1-hand2.cof"); py(["-c", "import zipfile,sys\na=zipfile.ZipFile(sys.argv[1]);b=zipfile.ZipFile(sys.argv[2],'w')\nfor i in a.infolist():\n    b.writestr(i,a.read(i.filename))\nb.writestr('extensions/notes..v1.txt',b'kept');b.close()", t1h, hand2]);
      const c = await openF(hand2); const is = await issues(c);
      check(is.includes("minor|Chemin non conforme au format (« extensions/notes..v1.txt ») : le fichier est écrit « extensions/notes.v1.txt » à la reconstruction."), "G1: an opened file's kept member « notes..v1.txt » renamed at open and said " + JSON.stringify(is.filter(x => /conforme/.test(x))));
      const out2 = path.join(WORK, "g1-hand-out.cof"); await build(c, out2); await c.ctx.close(); validate(out2, "G1 opened hand-made file, rebuilt"); check(members(out2).includes("extensions/notes.v1.txt"), "G1: the kept member written under its conforming name");
      const n = await openF(t1h); const r = await n.evaluate(async () => { window.__selfCheckHook = (m, e) => { e.push({ name: "elements/files/x/a..b.txt", data: new Uint8Array([1]) }); }; try { await buildBlob({ maxside: "0", fmt: "keep", loaded: "keep" }); return "built"; } catch (x) { return x.message; } finally { window.__selfCheckHook = null; } });
      check(/^Construction annulée : le fichier produit serait incohérent \(« elements\/files\/x\/a\.\.b\.txt/.test(r), "G1 (b): the self-check refuses a member name the CLI refuses — " + r); await n.ctx.close();
      // parity: the builder's path rule is the released CLI's (cof_cli/container.py SAFE_PATH)
      const src = fs.readFileSync(path.join(fs.existsSync(path.join(REL_CLI, "cof_cli")) ? REL_CLI : path.join(ROOT, "cli"), "cof_cli", "container.py"), "utf8"); const mm = src.match(/SAFE_PATH = re\.compile\(r"([^"]+)"\)/);
      const q = await open("?nowelcome"); const js = await q.evaluate(() => COF_PATH.source); await q.ctx.close();
      check(mm && mm[1].replace(/\\Z$/, "$") === js.replace(/\\\//g, "/"), "G1: the builder's path rule equals the CLI's SAFE_PATH (" + (mm && mm[1]) + " / " + js + ")"); }
    // K1 (lot 15): every intake makes a cleaned name unique against its folder AFTER cleaning (é/e, 写真/😀, image/IMAGE, the same file twice)
    { const b = await open("?nowelcome"); const r = await b.evaluate(async () => { setMode("advanced"); S.identities[S.defaultIdentity].name = "K1";
        const pairs = [["é", "e"], ["写真", "😀"], ["image", "IMAGE"], ["same", "same"]]; const out = {};
        const mk = (n, i, type) => new File(["content-" + n + "-" + i], n, { type });
        // files
        { const vid = addVariant("files", { kind: "document", label: "docs" }), v = variants("files")[vid]; for (const [x, y] of pairs) for (const [i, n] of [[1, x], [2, y]]) await onFiles("files", vid, v, "file", [mk(n + ".txt", i, "text/plain")]); out.files = S.assets.filter(a => (v.files || []).includes(a.id)).map(a => a.path.split("/").pop()); }
        // voice samples
        { const vid = addVariant("voice", { kind: "samples", label: "v" }), v = variants("voice")[vid]; for (const [x, y] of pairs) for (const [i, n] of [[1, x], [2, y]]) await onFiles("voice", vid, v, "sample", [mk(n + ".wav", i, "audio/wav")]); out.samples = S.assets.filter(a => (v.samples || []).includes(a.id)).map(a => a.path.split("/").pop()); }
        // motion clips
        { const vid = addVariant("motion", { kind: "clips", label: "m" }), v = variants("motion")[vid]; for (const [x, y] of pairs) for (const [i, n] of [[1, x], [2, y]]) await onFiles("motion", vid, v, "clip", [mk(n + ".bvh", i, "text/plain")]); out.clips = S.assets.filter(a => (v.clips || []).includes(a.id)).map(a => a.path.split("/").pop()); }
        // memory media (advanced and guided share memAttachOne)
        { memNew("moment"); const vid = Object.keys(S.memories).pop(), m = S.memories[vid]; m.node.gist = { fr: "Un moment." }; m.label = "Moment"; for (const [x, y] of pairs) for (const [i, n] of [[1, x], [2, y]]) memAttachOne(vid, m, mk(n + ".png", i, "image/png")); out.mem = m.media.map(a => a.path.split("/").pop()); }
        // psyche images and voice engines use the same helper: checked through it
        { S.psyche.k1 = { kind: "value", node: {}, media: [{ id: "a-psy-k1", path: "elements/psyche/k1/e.png" }] }; out.psy = [uniqName("elements/psyche/k1/E.png"), uniqName("elements/psyche/k1/f.png")]; delete S.psyche.k1;
          S.files.set("elements/voice/v9/engines/model.onnx", new Blob(["x"])); out.eng = [uniqName("elements/voice/v9/engines/MODEL.onnx")]; S.files.delete("elements/voice/v9/engines/model.onnx"); }
        return out; });
      check(JSON.stringify(r.psy) === JSON.stringify(["elements/psyche/k1/E.2.png", "elements/psyche/k1/f.png"]) && r.eng[0] === "elements/voice/v9/engines/MODEL.2.onnx", "K1: psyche images and voice engines — the same uniqueness (without case) " + JSON.stringify([r.psy, r.eng])); delete r.psy; delete r.eng;
      const lowerUnique = L => new Set(L.map(x => x.toLowerCase())).size === L.length;
      for (const [k, L] of Object.entries(r)) check(L.length === 8 && lowerUnique(L) && L.every(x => /^(?!.*\.\.)[A-Za-z0-9._-]+$/.test(x)), "K1 " + k + ": eight files, eight names unique without case, conformant " + JSON.stringify(L));
      const errs = await b.evaluate(() => runChecks().filter(i => i.sev === "error").map(i => i.msg)); check(!errs.length, "K1: no blocking error before the build " + JSON.stringify(errs).slice(0, 300));
      const out = path.join(WORK, "k1.cof"); await build(b, out); await b.ctx.close(); validate(out, "K1 every intake");
      const { m } = unpackAll(out); const mm = members(out); const ids = new Set((m.assets || []).map(a => a.id));
      const memMedia = Object.values((m.elements.memories || {}).variants || {}).flatMap(v => { try { return []; } catch (e) { return []; } });
      check((m.assets || []).filter(a => a.path).every(a => mm.includes(a.path)) && mm.length === new Set(mm).size, "K1: every asset has its member, no member twice"); }
    // K3 (lot 15): (a) the case rule applied when a file is added, so the table is right before the build; (b) an opened conformant file's case-only pair is never renamed
    { const b = await open("?nowelcome"); const t = await b.evaluate(async () => { setMode("advanced"); S.identities[S.defaultIdentity].name = "K3"; const vid = addVariant("files", { kind: "document", label: "d" }), v = variants("files")[vid];
        await onFiles("files", vid, v, "file", [new File(["lower"], "image.txt", { type: "text/plain" })]); await onFiles("files", vid, v, "file", [new File(["UPPER"], "IMAGE.TXT", { type: "text/plain" })]);
        return fileRows().filter(r => r.vid === vid).map(r => [r.name, r.path.split("/").pop()]); });
      check(JSON.stringify(t) === JSON.stringify([["image.txt", "image.txt"], ["IMAGE.2.TXT", "IMAGE.2.TXT"]]), "K3 (a): the table shows the written names before the build " + JSON.stringify(t));
      const out = path.join(WORK, "k3a.cof"); await build(b, out); await b.ctx.close(); check(members(out).some(x => /\/IMAGE\.2\.TXT$/.test(x)) && members(out).some(x => /\/image\.txt$/.test(x)), "K3 (a): the archive holds what the table said");
      const pair = path.join(WORK, "k3-pair.cof"); const t1p = pk("01-clara-text-only", "k3-src");
      py(["-c", "import zipfile,json,sys,hashlib\na=zipfile.ZipFile(sys.argv[1]);m=json.loads(a.read('manifest.json'))\nm['elements']['files']={'variants':{'fi1':{'kind':'document','label':'v1','files':['a-x','a-y']}}}\nfor i,(p,d) in zip(('a-x','a-y'),(('elements/files/fi1/doc.jpg.txt',b'one'),('elements/files/fi1/Doc.JPG.txt',b'two'))):\n    m['assets'].append({'id':i,'path':p,'role':'document','mediaType':'text/plain','bytes':len(d),'sha256':hashlib.sha256(d).hexdigest(),'license':'CC0-1.0'})\nb=zipfile.ZipFile(sys.argv[2],'w')\nfor i in a.infolist():\n    b.writestr(i,json.dumps(m) if i.filename=='manifest.json' else a.read(i.filename))\nb.writestr('elements/files/fi1/doc.jpg.txt',b'one');b.writestr('elements/files/fi1/Doc.JPG.txt',b'two');b.close()", t1p, pair]);
      const c = await openF(pair); const out2 = path.join(WORK, "k3b.cof"); await build(c, out2); await c.ctx.close();
      check(members(out2).includes("elements/files/fi1/doc.jpg.txt") && members(out2).includes("elements/files/fi1/Doc.JPG.txt"), "K3 (b): an opened conformant file's case-only pair kept as named " + JSON.stringify(members(out2).filter(x => /fi1/.test(x)))); validate(out2, "K3 (b) rebuilt"); }
    // K4 (lot 15): names trimmed; nothing usable left → « file »; samples keep their lower-case slug with the same accent rule
    { const b = await open("?nowelcome"); const r = await b.evaluate(async () => { setMode("advanced"); const fv = addVariant("files", { kind: "document", label: "d" }), F = variants("files")[fv]; const vv = addVariant("voice", { kind: "samples", label: "v" }), V = variants("voice")[vv];
        for (const n of ["end space.txt ", "写真.txt", "😀.txt", "… .txt"]) await onFiles("files", fv, F, "file", [new File([n], n, { type: "text/plain" })]);
        for (const n of ["Straße.wav", "a..b.wav", "写真.wav"]) await onFiles("voice", vv, V, "sample", [new File([n], n, { type: "audio/wav" })]);
        return { files: S.assets.filter(a => (F.files || []).includes(a.id)).map(a => a.path.split("/").pop()), samples: S.assets.filter(a => (V.samples || []).includes(a.id)).map(a => a.path.split("/").pop()) }; }); await b.ctx.close();
      check(JSON.stringify(r.files) === JSON.stringify(["end-space.txt", "file.txt", "file.2.txt", "file.3.txt"]) && JSON.stringify(r.samples) === JSON.stringify(["strasse.wav", "a-b.wav", "file.wav"]), "K4: « end space.txt␠ » → end-space.txt; 写真 / 😀 / … → file, file.2, file.3; samples: strasse.wav, a-b.wav, file.wav " + JSON.stringify(r)); }
    // L1 (lot 15): a name ending with a space through each intake → a clean extension, valid
    { const b = await open("?nowelcome"); const r = await b.evaluate(async () => { setMode("advanced"); S.identities[S.defaultIdentity].name = "L1"; const out = {}; const F = (n, type) => new File(["x" + n], n, { type: type || "" });
        { const vid = addVariant("volume3d", { kind: "mesh", label: "m" }), v = variants("volume3d")[vid]; await onFiles("volume3d", vid, v, "model", [F("sp ace.glb ")]); out.v3d = (S.assets.find(a => a.id === v._assetId) || {}).path || v.path || ""; }
        { const vid = addVariant("voice", { kind: "samples", label: "v" }), v = variants("voice")[vid]; await onFiles("voice", vid, v, "sample", [F("t ail.wav ")]); out.sample = S.assets.find(a => (v.samples || []).includes(a.id)).path; }
        { const vid = addVariant("motion", { kind: "clips", label: "c" }), v = variants("motion")[vid]; await onFiles("motion", vid, v, "clip", [F("t ail.bvh ")]); out.clip = S.assets.find(a => (v.clips || []).includes(a.id)).path; }
        { const vid = addVariant("motion", { kind: "video", label: "w" }), v = variants("motion")[vid]; await onFiles("motion", vid, v, "video", [F("t ail.mp4 ")]); out.video = S.assets.find(a => (v.videos || []).includes(a.id)).path; }
        { const vid = addVariant("files", { kind: "document", label: "d" }), v = variants("files")[vid]; await onFiles("files", vid, v, "file", [F("end space.txt ")]); out.file = S.assets.find(a => (v.files || []).includes(a.id)).path; }
        { memNew("moment"); const vid = Object.keys(S.memories).pop(), m = S.memories[vid]; m.node.gist = { fr: "x" }; m.label = "x"; memAttachOne(vid, m, F("pho to.png ")); out.mem = m.media[0].path + " " + m.media[0].mediaType; }
        { const vid = addVariant("appearance", { kind: "face", label: "f", age: 30, age_basis: "apparent" }), v = variants("appearance")[vid]; await onFiles("appearance", vid, v, "image", [F("head.front.png ", "")]); out.image = S.assets.find(a => (v.images || []).includes(a.id)).path; }
        out.psyType = cofType(F("ill.png ")); return out; });
      check(/\/avatar\.glb$/.test(r.v3d) && /\.wav$/.test(r.sample) && /\.bvh$/.test(r.clip) && /\.mp4$/.test(r.video) && /end-space\.txt$/.test(r.file) && /pho-to\.png image\/png$/.test(r.mem) && /\.png$/.test(r.image) && r.psyType === "image/png" && Object.values(r).every(x => !/ $/.test(x.split(" ")[0])), "L1: a trailing space never reaches an extension (3D, sample, clip, video, file, memory media, image; psyche image typed from its name) " + JSON.stringify(r));
      const out = path.join(WORK, "l1.cof"); const errs = await b.evaluate(() => runChecks().filter(i => i.sev === "error").map(i => i.msg)); check(!errs.length, "L1: no blocking error " + JSON.stringify(errs).slice(0, 300));
      if (!errs.length) { const bb = await b.evaluate(async () => { try { const { blob } = await buildBlob({ maxside: "0", fmt: "keep", loaded: "keep" }); const u = new Uint8Array(await blob.arrayBuffer()); let s = ""; for (let i = 0; i < u.length; i += 32768) s += String.fromCharCode.apply(null, u.subarray(i, i + 32768)); return { b64: btoa(s) }; } catch (x) { return { err: x.message }; } });
        check(!bb.err, "L1: the build passes the self-check " + (bb.err || "")); if (bb.b64) { fs.writeFileSync(out, Buffer.from(bb.b64, "base64")); validate(out, "L1 trailing spaces"); } } await b.ctx.close(); }
    // M4 (lot 15): an image without extension or with a trailing dot is named from its type (never .bin); the type is judged on the cleaned name (« a.pñg » → a.png typed image/png; « a.png. » → a.png)
    { const b = await open("?nowelcome"); const jpg = fs.readFileSync(IMG_KEPT).toString("base64");
      const r = await b.evaluate(async (b64) => { setMode("advanced"); S.identities[S.defaultIdentity].name = "M4"; const s_ = atob(b64), u = new Uint8Array(s_.length); for (let i = 0; i < s_.length; i++) u[i] = s_.charCodeAt(i); const F = n => new File([u], n, { type: "" });
        const vid = addVariant("appearance", { kind: "face", label: "f", age: 30, age_basis: "apparent" }), v = variants("appearance")[vid]; const img = [];
        for (const n of ["photo", "photo.", "a.pñg", "a.png."]) { await onFiles("appearance", vid, v, "image", [F(n)]); const a = S.assets[S.assets.length - 1]; img.push([n, a.path.split("/").pop(), a.mediaType]); }
        memNew("moment"); const mv = Object.keys(S.memories).pop(), m = S.memories[mv]; m.node.gist = { fr: "x" }; m.label = "x"; for (const n of ["a.pñg", "a.png."]) await memAttachOne(mv, m, F(n)).ready;
        const mem = m.media.map(a => [a.path.split("/").pop(), a.mediaType]);
        const exec = runChecks().filter(i => /exécutable/.test(i.msg)).map(i => i.msg);
        return { img, mem, exec, types: [cofType(F("a.pñg")), cofType(F("a.png.")), cofExt("a.png."), cofName("a.png.")] }; }, jpg);
      check(JSON.stringify(r.img) === JSON.stringify([["photo", "head.front.jpg", "image/jpeg"], ["photo.", "head.front.2.jpg", "image/jpeg"], ["a.pñg", "head.front.3.png", "image/png"], ["a.png.", "head.front.4.png", "image/png"]]), "M4: appearance names follow the type, no .bin " + JSON.stringify(r.img));
      check(!r.exec.length, "M4: step 7 sees no « exécutable » .bin " + JSON.stringify(r.exec));
      check(JSON.stringify(r.mem) === JSON.stringify([["a.png", "image/png"], ["a.2.png", "image/png"]]), "M4: memory media typed on the cleaned name " + JSON.stringify(r.mem));
      check(JSON.stringify(r.types) === JSON.stringify(["image/png", "image/png", "png", "a.png"]), "M4: cofType / cofExt / cofName after cleaning " + JSON.stringify(r.types));
      /* the name the table shows (archiveName) is the one step 7 and the archive use */
      const names = await b.evaluate(() => { go("build"); return S.assets.filter(a => a.role === "view").map(a => archiveName(a)); });
      const bb = await b.evaluate(async () => { const { blob } = await buildBlob({ maxside: "1024", fmt: "jpeg", loaded: "keep" }); const u = new Uint8Array(await blob.arrayBuffer()); let s = ""; for (let i = 0; i < u.length; i += 32768) s += String.fromCharCode.apply(null, u.subarray(i, i + 32768)); return btoa(s); });
      const out = path.join(WORK, "m4.cof"); fs.writeFileSync(out, Buffer.from(bb, "base64")); validate(out, "M4 images without extension"); const mem_ = members(out);
      check(names.every(n => mem_.some(x => x.endsWith("/" + n))) && !mem_.some(x => /\.bin$/.test(x)), "M4: the table's names are the archive's members " + JSON.stringify(names)); await b.ctx.close(); }
    // L2 (lot 15): a member path the format refuses is said at step 7 (« À corriger »), not only by the self-check at the end
    { const b = await open("?nowelcome"); const r = await b.evaluate(() => { S.assets.push({ id: "a-l2", path: "elements/files/fi9/a..b.txt", role: "document", mediaType: "text/plain" }); const is = runChecks().filter(i => i.code === "path-refused").map(i => i.sev + "|" + i.msg); S.assets.pop(); return is; }); await b.ctx.close();
      check(r.length === 1 && r[0] === "error|Chemin refusé par le format : « elements/files/fi9/a..b.txt » — retirez ce fichier ou ajoutez-le de nouveau (son nom sera nettoyé).", "L2: step 7 names the file the format would refuse " + JSON.stringify(r)); }
    // L4 (lot 15): a rename decided at open reaches every field that carries the path (here a files variant's entry, in another folder and in its own)
    { const t8 = pk("08-agent-skills", "l4-src");
      const mk = (name, entryFolder) => { const o = path.join(WORK, name); py(["-c", "import zipfile,json,sys,hashlib\na=zipfile.ZipFile(sys.argv[1]);m=json.loads(a.read('manifest.json'));ef=sys.argv[3];d=b'# notes'\nv=m['elements']['files']['variants']\nvid=[k for k,x in v.items() if x.get('kind')=='memory'][0]\nold=[x for x in m['assets'] if x['id'] in v[vid]['files']][0]\nnp='elements/files/'+(ef or vid)+'/a..b.txt'\nm['assets']=[x for x in m['assets'] if x['id']!=old['id']]+[dict(old,path=np,bytes=len(d),sha256=hashlib.sha256(d).hexdigest())]\nv[vid]['entry']=np\nb=zipfile.ZipFile(sys.argv[2],'w')\nfor i in a.infolist():\n    if i.filename==old['path']: continue\n    b.writestr(i,json.dumps(m) if i.filename=='manifest.json' else a.read(i.filename))\nb.writestr(np,d);b.close();print(vid)", t8, o, entryFolder || ""]); return o; };
      for (const [tag, f] of [["entry in another folder", mk("l4-cross.cof", "fi1")], ["entry in its own folder", mk("l4-own.cof", "")]]) {
        const c = await openF(f); const is = await issues(c); const out = path.join(WORK, "l4-" + tag.replace(/\W+/g, "-") + ".cof");
        check(is.some(x => /^minor\|Chemin non conforme au format \(« elements\/files\/fi\d\/a\.\.b\.txt »\)/.test(x)) && !is.some(x => /path-unrepaired|ne peut pas être réparé/.test(x)), "L4 (" + tag + "): renamed and said, nothing left unrepaired " + JSON.stringify(is.filter(x => /conforme|réparé/.test(x))));
        await build(c, out); await c.ctx.close(); validate(out, "L4 " + tag); const { m } = unpackAll(out); const e = Object.values(m.elements.files.variants).map(v => v.entry).filter(Boolean);
        check(e.every(x => !/\.\./.test(x) && members(out).includes(x)), "L4 (" + tag + "): every entry names a written member " + JSON.stringify(e)); }
      const n = await openF(t8); const r = await n.evaluate(async () => { window.__selfCheckHook = (m) => { const v = Object.values(m.elements.files.variants)[0]; v.entry = "elements/files/zz/a..b.txt"; }; try { await buildBlob({ maxside: "0", fmt: "keep", loaded: "keep" }); return "built"; } catch (x) { return x.message; } finally { window.__selfCheckHook = null; } }); await n.ctx.close();
      check(/^Construction annulée : le fichier produit serait incohérent \(« elements\/files\/zz\/a\.\.b\.txt/.test(r), "L4: the self-check refuses a path-valued field the format refuses (an entry) — " + r); }
    // L8 (lot 15): removing the image chosen as the thumbnail says the choice goes back to « Automatique »; L7: after a character is deleted the selectors list one
    { const c = await openF(pk("03-clara-photos", "l8-src")); const r = await c.evaluate(async () => { const a = S.assets.find(x => x.role === "view"); S.thumbSrc = a.id; const pr = confirmRemove(a.id); await new Promise(r => setTimeout(r, 200)); const html = document.querySelector("#dlg.on .dbody").textContent; [...document.querySelectorAll("#dlg.on .dbtns button")].find(x => /Annuler/.test(x.textContent)).click(); await pr; return html; }); await c.ctx.close();
      check(/Image de la vignette : elle reviendra à « Automatique »\./.test(r), "L8: the removal confirmation names the thumbnail's choice — " + r.slice(0, 160));
      const d = await openF(pk("11-duo-clara-martien", "l7-src")); await d.evaluate(() => { go("identity"); }); await d.waitForTimeout(300);
      const n0 = await d.evaluate(() => S.identities && Object.keys(S.identities).length);
      /* L6 (lot 15): a memory without identity belongs to the default character (memOwner) — deleting that character counts it and removes it */
      const l6 = await d.evaluate(async () => { const del = S.defaultIdentity; memNew("moment"); const vid = Object.keys(S.memories).pop(); delete S.memories[vid].identity; S.memories[vid].node.gist = { fr: "x" }; renderIdentities(); const b = document.querySelector(`[data-iid="${del}"] [data-idel]`) || [...document.querySelectorAll("[data-idel]")][0]; b.click(); await new Promise(r => setTimeout(r, 200)); const txt = document.querySelector("#dlg.on .dbody").textContent; [...document.querySelectorAll("#dlg.on .dbtns button")].find(x => /Annuler/.test(x.textContent)).click(); await new Promise(r => setTimeout(r, 100)); delete S.memories[vid]; return { txt, owner: del }; });
      check(/souvenir/.test(l6.txt), "L6: the deletion's confirmation counts a memory owned by default (no identity) " + l6.txt.slice(0, 200));
      await d.evaluate(() => { const b = [...document.querySelectorAll("[data-idel]")].pop(); b.click(); }); await d.waitForSelector("#dlg.on"); await d.evaluate(() => [...document.querySelectorAll("#dlg.on .dbtns button")].find(x => x.textContent.trim() === "Supprimer").click()); await d.waitForTimeout(400);
      const sel = await d.evaluate(() => { go("elements"); return { ids: Object.keys(S.identities).length, charSel: [...(document.querySelector("#charSel") || { options: [] }).options].length, bar: getComputedStyle(document.querySelector("#charBar")).display, perms: [...(document.querySelector("#c_identity") || { options: [] }).options].length }; }); await d.ctx.close();
      check(n0 === 2 && sel.ids === 1 && sel.bar === "none" && sel.perms <= 1, "L7: after deleting a character, one identity, the selector bar gone (one character), the rights selector one name " + JSON.stringify(sel)); }
    // M1 (lot 15): a solo file, a second empty character added, then the DEFAULT character deleted — the remaining one gets an empty « Défaut » preset (as a new character), said beforehand; the file built is valid
    { const c = await openF(pk("03-clara-photos", "m1-src")); await c.evaluate(() => { go("identity"); newIdentity({ name: "Second" }); renderIdentities(); }); await c.waitForTimeout(200);
      const txt = await c.evaluate(async () => { const b = [...document.querySelectorAll("#identityList [data-idel]")].find(x => x.closest("h4").querySelector("input[name=defid]").checked); b.click(); await new Promise(r => setTimeout(r, 200)); return (document.querySelector("#dlg.on [data-freshp]") || {}).textContent || ""; });
      check(txt === "« Second » n'a pas de preset : il recevra un preset « Défaut » vide, comme un nouveau personnage.", "M1: the confirmation says the remaining character gets a fresh preset — " + txt);
      await c.evaluate(() => [...document.querySelectorAll("#dlg.on .dbtns button")].find(x => x.textContent.trim() === "Supprimer").click()); await c.waitForTimeout(400);
      const st = await c.evaluate(() => ({ ids: Object.keys(S.identities), presets: Object.keys(S.presets), dp: S.defaultPreset, ok: !!S.presets[S.defaultPreset] }));
      check(st.ids.length === 1 && st.presets.length === 1 && st.ok, "M1: one character left, with its default preset " + JSON.stringify(st));
      const is = await issues(c); check(!is.some(x => /preset/i.test(x) && /^error/.test(x)), "M1: no preset error at step 7 " + JSON.stringify(is.filter(x => /^error/.test(x))));
      const out = path.join(WORK, "m1.cof"); await build(c, out); validate(out, "M1 default character deleted"); const { m } = unpackAll(out);
      check(Object.keys(m.presets || {}).length === 1 && m.presets[m.default_preset], "M1: the built file has a preset and its default_preset " + JSON.stringify({ p: Object.keys(m.presets || {}), d: m.default_preset }));
      /* step 7 refuses a state without preset / with a default preset that does not exist */
      const s7 = await c.evaluate(() => { const keep = S.presets, kd = S.defaultPreset; S.presets = {}; const a = runChecks().filter(i => i.code === "no-preset").map(i => i.sev + "|" + i.msg); S.presets = keep; S.defaultPreset = "nope"; const b = runChecks().filter(i => i.code === "no-default-preset").map(i => i.sev + "|" + i.msg); S.defaultPreset = kd; return { a, b }; });
      check(s7.a.length === 1 && s7.a[0] === "error|Aucun preset : le fichier n'aurait aucune façon de présenter le personnage — ajoutez un preset à l'étape Presets.", "M1: step 7 refuses a file without preset " + JSON.stringify(s7.a));
      check(s7.b.length === 1 && s7.b[0] === "error|Le preset par défaut n'existe pas — choisissez-en un à l'étape Presets.", "M1: step 7 refuses a missing default preset " + JSON.stringify(s7.b));
      /* the self-check refuses both, whatever step 7 said (K2 skipped an absent default_preset) */
      for (const [tag, fn] of [["presets {} and no default_preset", "m.presets = {}; delete m.default_preset;"], ["no default_preset", "delete m.default_preset;"]]) {
        const r = await c.evaluate(async (fn) => { window.__selfCheckHook = new Function("m", fn); try { await buildBlob({ maxside: "0", fmt: "keep", loaded: "keep" }); return "built"; } catch (e) { return e.message; } finally { window.__selfCheckHook = null; } }, fn);
        check(/^Construction annulée : le fichier produit serait incohérent \(« (presets|default_preset)/.test(r), "M1: the self-check refuses (" + tag + ") — " + r.slice(0, 200)); }
      await c.ctx.close(); }
    // M2 (lot 15): deleting Martien in 11-duo — the confirmation says beforehand that Clara's relation and one of her memories cite him; the relation goes, the memory keeps him by name; step 7 clean, the file valid
    { const c = await openF(pk("11-duo-clara-martien", "m2-src")); await c.evaluate(() => go("identity")); await c.waitForTimeout(200);
      const txt = await c.evaluate(async () => { const b = [...document.querySelectorAll("#identityList [data-idel]")].find(x => /Martien/.test(x.closest("h4").textContent)); b.click(); await new Promise(r => setTimeout(r, 200)); const q = s => (document.querySelector("#dlg.on " + s) || {}).textContent || ""; return { rel: q("[data-mentrel]"), who: q("[data-mentwho]") }; });
      check(txt.rel === "1 relation d'autres personnages vers « Martien » : retirée avec lui.", "M2: the confirmation counts the relations towards him — " + txt.rel);
      check(txt.who === "« Martien » est cité dans « avec qui » par 1 souvenir ou trait d'autres personnages : il y reste nommé, sans lien vers un personnage.", "M2: the confirmation counts the « avec qui » mentions — " + txt.who);
      await c.evaluate(() => [...document.querySelectorAll("#dlg.on .dbtns button")].find(x => x.textContent.trim() === "Supprimer").click()); await c.waitForTimeout(400);
      const is = await issues(c); check(!is.some(x => /^error/.test(x)), "M2: step 7 has no error after the deletion " + JSON.stringify(is.filter(x => /^error/.test(x))));
      const out = path.join(WORK, "m2.cof"); await build(c, out); await c.ctx.close(); validate(out, "M2 Martien deleted"); const { m } = unpackAll(out);
      const ev1 = JSON.parse(zread(out, "elements/memories/ev1/memory.json") || "{}");
      check(Object.keys(m.identities).length === 1 && !(m.identities["clara-mercier"].relations || []).some(r => r.to === "martien"), "M2: Clara's relation towards Martien is gone " + JSON.stringify(m.identities["clara-mercier"].relations));
      check((ev1.who || []).some(w => !w.identity && w.label && w.label.fr === "Martien" && w.shown === true) && !(ev1.who || []).some(w => w.identity === "martien"), "M2: Clara's memory keeps Martien by name " + JSON.stringify(ev1.who)); }
    // M5 (lot 15): L8's thumbnail line also in the recap when the image's whole VARIANT is deleted
    { const c = await openF(pk("03-clara-photos", "m5-src")); const r = await c.evaluate(async () => { setMode("advanced"); const a = S.assets.find(x => x.role === "view"); let cat, vid; for (const [k, e] of Object.entries(S.elements)) for (const [w, v] of Object.entries(e.variants || {})) if ((v.images || []).includes(a.id)) { cat = k; vid = w; } S.thumbSrc = a.id;
        const pr = deleteVariantFlow(cat, vid); let line = ""; for (let i = 0; i < 20; i++) { await new Promise(r => setTimeout(r, 150)); const d = document.querySelector("#dlg.on"); if (!d) break; const th = d.querySelector("[data-rmthumb]"); if (th) { line = th.textContent; [...d.querySelectorAll(".dbtns button")].find(x => x.textContent.trim() === "Supprimer").click(); break; } (d.querySelector(".dbtns .primary") || {}).click?.(); }
        const ok = await pr; return { line, ok, gone: !Object.values(S.elements[cat]?.variants || {}).some(v => (v.images || []).includes(a.id)), thumb: S.thumbSrc === a.id && S.assets.some(x => x.id === a.id) }; });
      check(/Image de la vignette : elle reviendra à « Automatique »\./.test(r.line) && r.ok === true && r.gone && !r.thumb, "M5: the variant-deletion recap names the thumbnail's choice " + JSON.stringify(r)); await c.ctx.close(); }
    // M6 (lot 15): an opened file whose member path holds a space or an accent opens, is renamed and said (as K5); « dangereux » stays for « .. » segments, a leading « / » and backslashes
    { const RN = "import zipfile,json,sys\na=zipfile.ZipFile(sys.argv[1]);m=json.loads(a.read('manifest.json'));aid=sys.argv[3];new=sys.argv[4]\nA=[x for x in m['assets'] if x['id']==aid][0];old=A['path'];A['path']=new\nb=zipfile.ZipFile(sys.argv[2],'w')\nfor i in a.infolist():\n    d=json.dumps(m) if i.filename=='manifest.json' else a.read(i.filename)\n    b.writestr(new if i.filename==old else i.filename,d)\nb.close()";
      const idOf = (f, re) => JSON.parse(zread(f, "manifest.json")).assets.find(a => re.test(a.path || "")).id;
      const t3 = pk("03-clara-photos", "m6a-src"), t11 = pk("11-duo-clara-martien", "m6b-src");
      for (const [tag, src, re, np] of [["appearance image with a space and an accent", t3, /appearance\/.*\.jpg$/, "elements/appearance/b1/body front é.jpg"], ["memory media with a space", t11, /^elements\/memories\/ev1\/.*\.(webp|png|jpe?g)$/, "elements/memories/ev1/la rencontre.webp"]]) {
        const f = path.join(WORK, "m6-" + tag.split(" ")[0] + ".cof"); const aid = idOf(src, re); const r_ = py(["-c", RN, src, f, aid, np]); check(r_.status === 0, "M6: forged " + tag + " " + r_.stderr.slice(0, 200));
        const c = await openF(f); const st = await c.evaluate(id => ({ loaded: !!S.loadedManifest, path: (S.assets.find(a => a.id === id) || [...Object.values(S.memories || {}), ...Object.values(S.psyche || {})].flatMap(o => o.media || []).find(a => a.id === id) || {}).path || "" }), aid); const is = await issues(c);
        check(st.loaded && !c.dl.some(x => /dangereux/.test(x)) && COF_OK(st.path), "M6 (" + tag + "): opened, no « dangereux », renamed to a conformant path " + JSON.stringify([st, c.dl]));
        check(is.some(x => x.startsWith("minor|Chemin non conforme au format (« " + np + " »)")) && !is.some(x => /^error/.test(x)), "M6 (" + tag + "): the rename said, nothing blocking " + JSON.stringify(is.filter(x => /conforme|^error/.test(x))));
        const out = path.join(WORK, "m6-out-" + tag.split(" ")[0] + ".cof"); await build(c, out); await c.ctx.close(); validate(out, "M6 " + tag); check(members(out).every(COF_OK), "M6 (" + tag + "): every member conformant"); }
      for (const [tag, np] of [["leading slash", "/elements/x.jpg"], ["backslash", "elements\\appearance\\x.jpg"]]) {
        const f = path.join(WORK, "m6-bad-" + tag.split(" ")[0] + ".cof"); py(["-c", RN, t3, f, idOf(t3, /appearance\/.*\.jpg$/), np]);
        const c = await open("?nowelcome"); const dl = []; c.on("dialog", d => dl.push(d.message())); await c.setInputFiles("#fileOpen", f); await c.waitForTimeout(1500);
        check(dl.some(x => x.startsWith("Ouverture impossible : chemin dangereux dans l'archive : ")), "M6 (" + tag + "): still refused as « dangereux » — " + (dl[0] || "")); await c.ctx.close(); }
      { const f = path.join(WORK, "m6-html.cof"); py(["-c", RN, t3, f, idOf(t3, /appearance\/.*\.jpg$/), "elements/appearance/b1/a\"b<i>.jpg"]);
        const c = await open("?nowelcome"); const dl = []; c.on("dialog", d => dl.push(d.message())); await c.setInputFiles("#fileOpen", f); await c.waitForTimeout(1500);
        check(dl.some(x => x === "Ouverture impossible : chemin non conforme au format dans l'archive : elements/appearance/b1/a\"b<i>.jpg"), "M6 (HTML characters): refused as « non conforme au format », not « dangereux » — " + (dl[0] || "")); await c.ctx.close(); } }
    // S3 (r30): a hostile .cof (an HTML / script payload in every free-text field) opened and walked through every step, list and
    // tiles views, Presets included: no script runs, no element is injected; an accessory / accessory_use that is not a word is refused at open
    for (const ex of ["10-clara-mercier", "11-duo-clara-martien", "08-agent-skills"]) {
      const src = pk(ex, "s3-" + ex), hf = path.join(WORK, "s3-h-" + ex + ".cof"); const r0 = py([path.join(ROOT, "tests", "builder", "hostile_cof.py"), src, hf]); check(r0.status === 0, "S3: hostile copy of " + ex + " " + r0.stderr.slice(0, 200));
      const c = await openF(hf); await c.evaluate(() => { window.COF_UNFOLD = true; setMode("advanced"); });
      const res = await c.evaluate(async () => { const hits = []; let shown = 0; const sleep = ms => new Promise(r => setTimeout(r, ms));
        const scan = where => { if (window.__pwned) hits.push(where + ": ran " + window.__pwned); const bad = [...document.querySelectorAll('img[src="x"],svg[onload],[onerror]')]; if (bad.length) hits.push(where + ": injected " + bad[0].outerHTML.slice(0, 80)); shown = Math.max(shown, [...document.querySelectorAll("input,textarea")].filter(x => /__pwned/.test(x.value)).length + (document.body.innerText.match(/__pwned/g) || []).length); };
        S._fold = new Proxy({}, { get: () => false, set: () => true });
        const walk = async tag => { for (const st of ["identity", "elements", "memories", "psyche", "presets", "rights", "checks", "build"]) { go(st); await sleep(120); document.querySelectorAll("details").forEach(d => d.open = true); scan(tag + st); if (st === "elements") for (const cat of Object.keys(S.elements)) { curCat = cat; renderTabs(); renderPanel(); await sleep(60); document.querySelectorAll("#elPanel details").forEach(d => d.open = true); scan(tag + "el:" + cat); } } };
        await walk(""); runChecks(); scan("checks");
        for (const id of ["elPanel", "presetList", "memList", "psyList", "identityList"]) { const r = document.getElementById(id); if (r) try { setView(r, "tiles"); } catch (e) { } } await walk("tiles ");
        /* the reviewed sink itself: triChip with hostile accessory_use / area (as a file older than the intake check would bring them) */
        const a = Object.entries(S.elements.appearance?.variants || {})[0]; if (a) { a[1].kind = "accessory"; a[1].accessory_use = '<img src=x onerror="window.__pwned=3">'; a[1].area = '<img src=x onerror="window.__pwned=4">'; go("presets"); renderPresets(); await sleep(150); scan("triChip"); }
        return { hits, shown }; });
      check(!res.hits.length && res.shown > 0, "S3 (" + ex + "): payloads shown as text, nothing ran, nothing injected " + JSON.stringify(res).slice(0, 400)); await c.ctx.close(); }
    { const src = pk("03-clara-photos", "s3-acc"), f = path.join(WORK, "s3-acc-hostile.cof");
      py(["-c", "import zipfile,json,sys\na=zipfile.ZipFile(sys.argv[1]);m=json.loads(a.read('manifest.json'));v=list(m['elements']['appearance']['variants'].values())[0];v['accessory']='<img src=x onerror=1>'\nb=zipfile.ZipFile(sys.argv[2],'w')\nfor i in a.infolist():\n    b.writestr(i,json.dumps(m) if i.filename=='manifest.json' else a.read(i.filename))\nb.close()", src, f]);
      const c = await open("?nowelcome"); const dl = []; c.on("dialog", d => dl.push(d.message())); await c.setInputFiles("#fileOpen", f); await c.waitForTimeout(1500);
      check(dl.some(x => /^Ouverture impossible : identifiants non conformes .*appearance\.[a-z0-9.-]+\.accessory/.test(x)) && !(await c.evaluate(() => window.__pwned)), "S3: an accessory that is not a word is refused at open, as kind / garment / area — " + (dl[0] || "")); await c.ctx.close(); }
    // M1 (r30): the builder's reader is bounded like the player's — a member above 1 Mo compressed more than 100 times, or one that inflates past its declared size, is refused
    { const src = pk("01-clara-text-only", "zb-src");
      const bomb = path.join(WORK, "zb-ratio.cof"), liar = path.join(WORK, "zb-liar.cof");
      py(["-c", "import zipfile,sys\na=zipfile.ZipFile(sys.argv[1]);b=zipfile.ZipFile(sys.argv[2],'w',zipfile.ZIP_DEFLATED)\nfor i in a.infolist():\n    b.writestr(i,a.read(i.filename))\nb.writestr('extensions/zeros.bin',b'\\0'*(3<<20));b.close()", src, bomb]);
      py(["-c", "import zipfile,sys,struct\na=zipfile.ZipFile(sys.argv[1]);b=zipfile.ZipFile(sys.argv[2],'w',zipfile.ZIP_DEFLATED)\nfor i in a.infolist():\n    b.writestr(i,a.read(i.filename))\nb.writestr('extensions/notes.txt',b'abc'*20000);b.close()\nd=bytearray(open(sys.argv[2],'rb').read());k=d.rfind(b'PK\\x01\\x02')\nwhile k>=0:\n    n=struct.unpack('<H',d[k+28:k+30])[0]\n    if d[k+46:k+46+n]==b'extensions/notes.txt': d[k+24:k+28]=struct.pack('<I',1000);break\n    k=d.rfind(b'PK\\x01\\x02',0,k)\nopen(sys.argv[2],'wb').write(bytes(d))", src, liar]);
      for (const [tag, f, name] of [["ratio", bomb, "extensions/zeros.bin"], ["inflates past its declared size", liar, "extensions/notes.txt"]]) {
        const c = await open("?nowelcome"); const dl = []; c.on("dialog", d => dl.push(d.message())); await c.setInputFiles("#fileOpen", f); await c.waitForTimeout(1500);
        check(dl.some(x => x === "Ouverture impossible : trop gros ou trop compressé : " + name), "M1 (r30, " + tag + "): refused with the player's words — " + (dl[0] || "")); await c.ctx.close(); }
      const c = await openF(src); check(await c.evaluate(() => !!S.loadedManifest), "M1 (r30): an ordinary file still opens"); await c.ctx.close(); }
    // a sound file: no line
    { const b = await openF(t1); check(!(await issues(b)).some(x => /absent de l'archive/.test(x)), "D8: a complete file → no such line"); await b.ctx.close(); } }

  check(errors.length === 0, "no page errors " + errors.slice(0, 5).join(" | "));
  await browser.close(); server.close();
  console.log(ok ? "ALL OK" : "SOME CHECKS FAILED"); process.exit(ok ? 0 : 1);
})().catch(e => { console.error(e); process.exit(1); });
