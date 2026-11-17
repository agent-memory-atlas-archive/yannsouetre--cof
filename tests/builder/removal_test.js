#!/usr/bin/env node
/* lot 14, H1 (owner's file roboplouf.cof, 17 Nov.): what is removed is really removed, and no archive member is written twice.
   Guided mode: a recording added, « retirer », the same file added again (twice) → one voice sample, one member; an image added,
   « retirer », another one added → the removed image's bytes are nowhere in the archive; a memory's image removed while editing
   it, and a whole memory with its image removed → their bytes are nowhere either. Advanced mode: the same sample, clip and video
   file added twice to one variant → distinct paths and ids, two members each. A forced bad state (two assets, one path; an asset
   nothing refers to) → the build still gives a valid archive. Every built file is validated with this CLI and the released 1.2.2 CLI.
   Usage: node tests/builder/removal_test.js [repo-root]. Exit code 1 on any failure. */
const fs = require("fs"), path = require("path"), http = require("http"), os = require("os"), crypto = require("crypto");
const { spawnSync } = require("child_process");
const { chromium } = require("playwright");
const ROOT = path.resolve(process.argv[2] || path.join(__dirname, "..", ".."));
const WORK = fs.mkdtempSync(path.join(os.tmpdir(), "cof-removal-"));
process.on("exit", () => { try { fs.rmSync(WORK, { recursive: true, force: true }); } catch (e) { } });
const REL_CLI = process.env.COF_REL_CLI || path.join(ROOT, "..", "cof-psyche", "cli");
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
function validate(file, tag) { let v = py(["-m", "cof_cli.cli", "validate", file]); const er = r => (r.stdout + r.stderr).split("\n").filter(l => /ERROR|Traceback|Error:/.test(l)).join(" | ").slice(0, 400);
  check(v.status === 0, tag + ": valid with this CLI " + (v.status ? er(v) : ""));
  if (fs.existsSync(path.join(REL_CLI, "cof_cli"))) { v = py(["-I", "-m", "cof_cli.cli", "validate", file], REL_CLI); check(v.status === 0, tag + ": valid with the released 1.2.2 CLI " + (v.status ? er(v) : "")); } }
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
  await p.fill("#gq_name", "Roboplouf"); await p.press("#gq_name", "Enter"); await W(p); await pick(p, "adult"); await skip(p); await pick(p, "fiction"); await next(p);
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
    await p.focus("#welcome .gcur [data-gdrop]"); const [fc] = await Promise.all([p.waitForEvent("filechooser", { timeout: 5000 }).catch(() => null), p.keyboard.press("Enter")]);
    check(!!fc, "H4: Enter on the drop zone opens the file chooser"); }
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
    check(!dup.length && !(m.assets || []).some(a => /-ghost2?$/.test(a.id)) && !mem.includes("elements/voice/zz/ghost.mp3"), "forced bad state: no member twice, the unreferenced assets not shipped (" + mem.length + " members)");
    validate(a2, "forced bad state"); }
  await q.ctx.close();
  check(errors.length === 0, "no page errors " + errors.slice(0, 5).join(" | "));
  await browser.close(); server.close();
  console.log(ok ? "ALL OK" : "SOME CHECKS FAILED"); process.exit(ok ? 0 : 1);
})().catch(e => { console.error(e); process.exit(1); });
