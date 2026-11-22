#!/usr/bin/env node
/* lot 11 Part B (owner, 16 Nov. 2026: « très important ») — the guided mode's multimodal part and links, end to end:
   B1 a thumbnail and a magnifier (overlay, Esc, focus back); B2 a memory with an image and a sound (same attachment as the advanced
   memory step), a heavy video and a text file refused in plain words; B3 « Aller plus loin »: importance, approximate date, clarity;
   B4 a period created inline from the memory and the « fait partie de » link, then chosen from the list for a second memory;
   B5 a trait's strength and its link to the memory (« à cause de » for a wound). The built .cof is unpacked and checked, validated
   with this CLI and the released 1.2.2 CLI, and reopened in the advanced mode. « Moins de questions » hides the optional parts.
   Usage: node tests/builder/guided_media_test.js [repo-root]. Exit code 1 on any failure. */
const fs = require("fs"), path = require("path"), http = require("http"), os = require("os");
const { spawnSync } = require("child_process");
const { chromium } = require("playwright");
const ROOT = path.resolve(process.argv[2] || path.join(__dirname, "..", ".."));
const WORK = fs.mkdtempSync(path.join(os.tmpdir(), "cof-guided-media-"));
const REL_CLI = process.env.COF_REL_CLI || path.join(ROOT, "..", "cof-psyche", "cli");
/* lot 15: the released CLI is imported from its folder (cwd) — `-I` used to skip that folder and run the editable install (1.2.0); its version is checked once */
if (fs.existsSync(path.join(REL_CLI, "cof_cli"))) { const vv = spawnSync(process.env.PYTHON || "python3", ["-m", "cof_cli.cli", "--version"], { encoding: "utf8", cwd: REL_CLI }); if (!/^cof-cli 1\.2\.2\b/.test((vv.stdout || "").trim())) { console.log("FAIL the released CLI in " + REL_CLI + " is not 1.2.2: " + (vv.stdout + vv.stderr).trim()); process.exit(1); } else console.log("ok   the released CLI is " + vv.stdout.trim()); }
let ok = true;
const check = (c, m) => { console.log((c ? "ok   " : "FAIL ") + m); ok = ok && !!c; };
const py = (a, cwd) => spawnSync(process.env.PYTHON || "python3", a, { encoding: "utf8", cwd: cwd || path.join(ROOT, "cli") });
const IMG = path.join(ROOT, "spec", "examples", "10-clara-mercier", "elements", "appearance", "a1", "body.front.jpg");
const mime = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".json": "application/json", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png", ".webp": "image/webp", ".jpg": "image/jpeg" };
const server = http.createServer((q, s) => { let f = path.join(ROOT, decodeURIComponent(q.url.split("?")[0].split("#")[0])); if (!f.startsWith(ROOT)) { s.writeHead(403); return s.end(); } try { if (fs.statSync(f).isDirectory()) f = path.join(f, "index.html"); const b = fs.readFileSync(f); s.writeHead(200, { "content-type": mime[path.extname(f)] || "application/octet-stream" }); s.end(b); } catch (e) { s.writeHead(404); s.end(); } });
/* a 0.2 s silent WAV */
const wav = (() => { const n = 1600, b = Buffer.alloc(44 + n * 2); b.write("RIFF", 0); b.writeUInt32LE(36 + n * 2, 4); b.write("WAVEfmt ", 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22); b.writeUInt32LE(8000, 24); b.writeUInt32LE(16000, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write("data", 36); b.writeUInt32LE(n * 2, 40); return b; })();

(async () => {
  await new Promise(r => server.listen(0, r)); const BASE = `http://localhost:${server.address().port}`;
  const browser = await chromium.launch(); const errors = [];
  const open = async q => { const ctx = await browser.newContext({ viewport: { width: 1440, height: 1000 } }); await ctx.route(/^https?:\/\/(?!localhost)/, rt => rt.abort());
    await ctx.addInitScript(() => { try { if (!sessionStorage.getItem("seeded")) { sessionStorage.setItem("seeded", "1"); localStorage.clear(); localStorage.setItem("cof-lang", "fr"); } } catch (e) { } window.__dl = []; const oc = URL.createObjectURL.bind(URL); URL.createObjectURL = b => { window.__dl.push(b); return oc(b); }; HTMLAnchorElement.prototype.click = function () { }; });
    const p = await ctx.newPage(); p.on("pageerror", e => errors.push(e.message)); p.on("dialog", d => d.accept().catch(() => { })); await p.goto(BASE + "/builder/" + (q || "")); await p.waitForTimeout(300); p.ctx = ctx; return p; };
  const W = p => p.waitForTimeout(90);
  const cur = p => p.evaluate(() => document.querySelector("#welcome .gcur")?.dataset.gcur || "");
  const main = p => p.evaluate(() => document.querySelector("#welcome .gmain")?.innerText || "");
  const ans = async (p, id, v) => { await p.fill("#gq_" + id, v); await p.click("#welcome [data-gok]"); await W(p); };
  const pick = async (p, v) => { await p.click(`#welcome .gcur [data-gch="${v}"]`); await W(p); };
  const skip = async p => { await p.click("#welcome .gcur [data-gskip]"); await W(p); };
  const next = async p => { await p.click("#welcome [data-gnext]"); await W(p); };
  const sel = async (p, id, v) => { await p.selectOption("#gq_" + id, v); await W(p); };

  const p = await open("?guide");
  /* N8 (r30): the Enter that ends an IME conversion (Safari: keyCode 229) does not validate the question */
  { const c0 = await cur(p); await p.fill("#gq_name", "Clara Mercier"); await p.evaluate(() => { const e = new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true }); Object.defineProperty(e, "keyCode", { get: () => 229 }); document.querySelector("#gq_name").dispatchEvent(e); }); await W(p);
    check(await cur(p) === c0 && await p.inputValue("#gq_name") === "Clara Mercier", "N8: an IME Enter (keyCode 229) leaves the question open"); }
  await p.fill("#gq_name", "Clara Mercier"); await p.press("#gq_name", "Enter"); await W(p); await pick(p, "human"); await p.click("#welcome .gcur [data-gok]"); await W(p);   /* lot 1 of 1.2.3.1: shape, then the age card (« Adulte » by default) */ await pick(p, "fiction"); await next(p);
  await ans(p, "desc", "Clara restaure des tableaux à Lyon."); await p.click("#welcome .gcur [data-gskip]"); await W(p); await p.click("#welcome .gcur [data-gskip]"); await W(p); await next(p);
  /* B1 */
  await p.setInputFiles("#welcome [data-gimgfile]", IMG); await p.waitForTimeout(700);
  check(await p.isVisible("#welcome .glist [data-gzoom] img"), "B1: the loaded image shows as a thumbnail next to « corps entier · 1 fichier »");
  await p.click("#welcome .glist [data-gzoom]"); await W(p);
  check(await p.isVisible("#gzoom img"), "B1: a click on the thumbnail opens it large in an overlay");
  { const z = await p.evaluate(() => { const d = document.getElementById("gzoom"), i = d.querySelector("img"), r = i.getBoundingClientRect(); return { role: d.getAttribute("role"), modal: d.getAttribute("aria-modal"), name: d.getAttribute("aria-label"), x: d.querySelector("[data-gzx]").getAttribute("aria-label"), w: r.width / innerWidth, h: r.height / innerHeight, fit: getComputedStyle(i).objectFit }; });
    check(z.role === "dialog" && z.modal === "true" && z.name === "Image agrandie" && z.x === "Fermer" && z.w <= 0.91 && z.h <= 0.91 && z.w > 0.85 && z.fit === "contain", "C3: the picture fitted to 90 % of the screen (ratio kept), role dialog, aria-modal, « Image agrandie », × labelled « Fermer » " + JSON.stringify(z)); }
  await p.keyboard.press("Escape"); await W(p);
  check(!(await p.$("#gzoom")) && await p.evaluate(() => !!document.activeElement?.closest("[data-gzoom]")), "B1: Esc closes it and the focus returns to the thumbnail");
  await p.click("#welcome .glist [data-gzoom]"); await W(p); await p.click("#gzoom [data-gzx]"); await W(p); check(!(await p.$("#gzoom")), "B1: the × closes it too");
  await p.click("#welcome .gcur [data-gok]"); await W(p); await next(p);
  await next(p);   /* Voix */
  /* B2-B4: a memory */
  await p.click("#welcome [data-gloopadd]"); await W(p);
  await pick(p, "moment"); await ans(p, "mtitle", "Le premier atelier"); await skip(p); await ans(p, "mwhat", "Elle ouvre son atelier, rue Mercière."); await skip(p);
  check(await cur(p) === "mperiod" && /— aucune —/.test(await p.textContent("#gq_mperiod")) && /\+ Nouvelle période…/.test(await p.textContent("#gq_mperiod")), "B4: « Fait-il partie d'une période de sa vie ? » — « — aucune — », « + Nouvelle période… »");
  await sel(p, "mperiod", "__new");
  check(await cur(p) === "mpname", "B4: « + Nouvelle période… » asks its name inline");
  await ans(p, "mpname", "Les années à Lyon"); await ans(p, "mpwhen", "24"); await skip(p);   /* lot 14 H3: « Quand finit-elle ? » (mpwto) left empty */
  { const t0 = await main(p); check((t0.match(/Les années à Lyon/g) || []).length === 1 && /Les années à Lyon — 24 ans/.test(t0) && !/Nom de la période/.test(t0) && !/Quand commence-t-elle/.test(t0) && !/Quand finit-elle/.test(t0), "C1 / C2: the new period shown once, inside its row: « Les années à Lyon — 24 ans »"); }
  check(await cur(p) === "mmedia", "B2: « Ajouter une image, un son ou une courte vidéo (facultatif) »");
  await p.setInputFiles("#welcome [data-gmmfile]", { name: "notes.txt", mimeType: "text/plain", buffer: Buffer.from("x") }); await W(p);
  check(/Ce fichier n'est ni une image, ni un son, ni une vidéo\./.test(await main(p)), "B2: a text file is refused in plain words");
  /* M3 (lot 15): several files at once — each refused one is said with its name (the next one no longer overwrites it); a file without a browser type is judged by its extension, as the advanced mode does (cofType) */
  await p.evaluate(() => { const inp = document.querySelector("#welcome [data-gmmfile]"); const dt = new DataTransfer(); dt.items.add(new File(["x"], "notes.txt", { type: "text/plain" })); dt.items.add(new File(["%PDF"], "plan.pdf", { type: "application/pdf" })); dt.items.add(new File([new Uint8Array([137, 80, 78, 71])], "sans-type.png", { type: "" })); inp.files = dt.files; inp.dispatchEvent(new Event("change", { bubbles: true })); }); await W(p);
  { const e = await p.evaluate(() => (document.querySelector("#welcome p.gerr[role=alert]") || {}).textContent || ""); const n = await p.evaluate(() => (G.draft.media || []).map(x => x.f.name));
    check(e === "« notes.txt » : Ce fichier n'est ni une image, ni un son, ni une vidéo. « plan.pdf » : Ce fichier n'est ni une image, ni un son, ni une vidéo.", "M3: every refused file is named — " + e);
    check(n.includes("sans-type.png"), "M3: a .png without a browser type is taken, as in the advanced mode " + JSON.stringify(n));
    await p.evaluate(() => { G.draft.media = (G.draft.media || []).filter(x => x.f.name !== "sans-type.png"); gRender(); }); await W(p); }
  await p.setInputFiles("#welcome [data-gmmfile]", { name: "film.mp4", mimeType: "video/mp4", buffer: Buffer.alloc(21 * 1000 * 1000) }); await W(p);
  check(/Cette vidéo pèse 21 Mo : le mode guidé accepte les vidéos jusqu'à 20 Mo \(quelques secondes suffisent\)\. Pour une vidéo plus lourde, passez par le mode avancé\./.test(await main(p)), "B2: a 21 Mo video is refused: « Cette vidéo pèse 21 Mo : le mode guidé accepte les vidéos jusqu'à 20 Mo… »");
  await p.setInputFiles("#welcome [data-gmmfile]", { name: "lourde.png", mimeType: "image/png", buffer: Buffer.alloc(5600000) }); await W(p);
  check(/Cette image pèse 5,6 Mo : elle alourdit le fichier\. Une image de moins de 2 Mo suffit\./.test(await main(p)), "C7: an image above 5 Mo is kept and said under its thumbnail");
  await p.click("#welcome .gmm li:last-child [data-gmmdel]"); await W(p);
  await p.setInputFiles("#welcome [data-gmmfile]", IMG); await W(p);
  await p.setInputFiles("#welcome [data-gmmfile]", { name: "atelier.wav", mimeType: "audio/wav", buffer: wav }); await W(p);
  await p.setInputFiles("#welcome [data-gmmfile]", { name: "rue.mp4", mimeType: "video/mp4", buffer: Buffer.alloc(2000) }); await W(p);
  check(await p.isVisible("#welcome .gmm [data-gzoom] img") && await p.isVisible("#welcome .gmm audio") && await p.isVisible("#welcome .gmm video"), "B2: previews — the image as a thumbnail with the magnifier, the sound as a small player, the video as a small player");
  await p.click("#welcome .gmm li:last-child [data-gmmdel]"); await W(p);
  check(await p.evaluate(() => G.draft.media.length) === 2, "B2: « retirer » removes a media (the video here)");
  await p.click("#welcome .gcur [data-gok]"); await W(p);
  check(await p.isVisible("#welcome [data-gmore]") && !(await p.$("#gq_mimp")), "B3: « Aller plus loin » offered; the three settings hidden until it is opened");
  await p.click("#welcome [data-gmore]"); await W(p);
  await ans(p, "mimp", "80"); await pick(p, "yes");
  check(await cur(p) === "mclar" && /Clarté/.test(await main(p)), "B3: Importance, « Date approximative ? » (« concerne le moment où cela s'est passé »), Clarté");
  await sel(p, "mclar", "vivid");
  check(!(await p.$("#welcome .gcur")), "B3: exactly three settings, nothing else");
  check(/Importance/.test(await main(p)) && /Moins de questions/.test(await main(p)), "the three answered settings shown while « Aller plus loin » is open");
  await p.click("#welcome [data-gmore]"); await W(p);
  check(!/Importance/.test(await main(p)) && !/Clarté/.test(await main(p)) && /Aller plus loin/.test(await main(p)), "« Moins de questions » hides the optional part again");
  await p.click("#welcome [data-gsave]"); await W(p);
  const L1 = await main(p);
  /* S3 (lot 15, changed on purpose): a period's row now shows its dates after « période » — « (début : 24 ans) », the end left empty (F4: no bare arrow) */
  check(/Les années à Lyon · période \(début : 24 ans\) — Le premier atelier/.test(L1) && /Le premier atelier · 2 fichiers/.test(L1), "B4: the period shows the memory attached to it; the memory says its two files");
  /* a second memory: the period chosen from the list */
  await p.click("#welcome [data-gloopadd]"); await W(p); await pick(p, "moment"); await ans(p, "mtitle", "Le vernis"); await skip(p); await ans(p, "mwhat", "On lui apprend à reconnaître un vernis ancien."); await skip(p);
  const per = await p.evaluate(() => Object.entries(S.memories).find(([, m]) => m.kind === "period")[0]);
  await sel(p, "mperiod", per); await p.click("#welcome .gcur [data-gok]"); await W(p); await p.click("#welcome [data-gsave]"); await W(p);
  check(/Les années à Lyon · période \(début : 24 ans\) — Le premier atelier, Le vernis/.test(await main(p)), "B4: a second memory attached to the existing period");
  await next(p);
  /* B5 */
  await p.click("#welcome [data-gloopadd]"); await W(p); await sel(p, "pkind", "wound"); await ans(p, "ptext", "Elle a peur de décevoir son maître.");
  await p.click("#welcome [data-gmore]"); await W(p); await ans(p, "pstr", "70");
  const ev = await p.evaluate(() => Object.entries(S.memories).find(([, m]) => m.label === "Le premier atelier")[0]);
  check(/— aucun —/.test(await p.textContent("#gq_plink")), "B5: « Lié à un souvenir ? » — « — aucun — » by default, then the memories entered");
  { const o = await p.evaluate(() => [...document.querySelectorAll("#gq_plink option")].map(x => x.textContent)); check(o.join("|") === "— aucun —|souvenir : Le premier atelier|souvenir : Le vernis|période : Les années à Lyon", "C6: the list labelled, moments first then periods: " + o.join(" | ")); }
  await sel(p, "plink", ev); await p.click("#welcome [data-gsave]"); await W(p);
  /* C6 (a): a value linked to a memory gets the neutral link */
  await p.click("#welcome [data-gloopadd]"); await W(p); await sel(p, "pkind", "value"); await ans(p, "ptext", "Le travail bien fait."); await skip(p); await sel(p, "plink", ev); await p.click("#welcome [data-gsave]"); await W(p);
  check(await p.evaluate(k => { const v = Object.values(S.psyche).find(x => x.kind === "value"); return (v.node.links || []).map(l => l.type + ">" + l.to).join() === "about>memories/" + k; }, ev), "C6: a value linked to a memory writes « à propos de » (about), not « à cause de »");
  /* build */
  await p.evaluate(() => { G.sec = GSECTIONS.length - 1; G.reached.add(G.sec); gRender(); });
  await p.click('#welcome [data-gwantexp="no"]'); await W(p);
  check(await p.evaluate(() => { const b = document.querySelector("#welcome [data-gwantedit]"); return !!b && /Voulez-vous aussi un export pour une autre application \?/.test(b.textContent) && /non/.test(b.querySelector("b").textContent) && !document.querySelector("#welcome [data-gwantexp]"); }), "C5: the export question folds into an answered row « … non ✎ »");
  await p.click("#welcome [data-gwantedit]"); await W(p); check(!!(await p.$('#welcome [data-gwantexp="yes"]')), "C5: the row reopens the question"); await p.click('#welcome [data-gwantexp="no"]'); await W(p);
  await p.click("#welcome [data-gbuild]"); await p.waitForTimeout(400);
  for (let i = 0; i < 80; i++) { if (await p.evaluate(() => window.__dl.some(b => b.type === "application/vnd.cof.character+zip"))) break; const b = await p.$("#dlg.on .dbtns .primary"); if (b) await b.click().catch(() => { }); await p.waitForTimeout(250); }
  const b64 = await p.evaluate(async () => { const b = window.__dl.filter(x => x.type === "application/vnd.cof.character+zip").pop(); if (!b) return ""; const u = new Uint8Array(await b.arrayBuffer()); let s = ""; for (let i = 0; i < u.length; i += 32768) s += String.fromCharCode.apply(null, u.subarray(i, i + 32768)); return btoa(s); });
  const out = path.join(WORK, "clara.cof"); fs.writeFileSync(out, Buffer.from(b64, "base64"));
  check(b64.length > 0, "the guided file is built");
  let v = py(["-m", "cof_cli.cli", "validate", out]); check(v.status === 0, "validates with this CLI " + (v.status ? (v.stdout + v.stderr).slice(-400) : ""));
  if (fs.existsSync(path.join(REL_CLI, "cof_cli"))) { v = py(["-m", "cof_cli.cli", "validate", out], REL_CLI); check(v.status === 0, "validates with the released 1.2.2 CLI " + (v.status ? (v.stdout + v.stderr).slice(-400) : "")); }
  const d = path.join(WORK, "unz"); py(["-m", "cof_cli.cli", "unpack", out, "-o", d]);
  const m = JSON.parse(fs.readFileSync(path.join(d, "manifest.json"), "utf8")); const mv = m.elements.memories.variants;
  const evK = Object.keys(mv).find(k => mv[k].label === "Le premier atelier"), epK = Object.keys(mv).find(k => mv[k].kind === "period"), vK = Object.keys(mv).find(k => mv[k].label === "Le vernis");
  const node = k => JSON.parse(fs.readFileSync(path.join(d, mv[k].memory), "utf8"));
  const n1 = node(evK), n2 = node(vK);
  const media = (mv[evK].media || []).map(id => (m.assets || []).find(a => a.id === id) || {});
  check(media.length === 2 && media.some(a => /^image\//.test(a.mediaType)) && media.some(a => /^audio\//.test(a.mediaType)) && media.every(a => fs.existsSync(path.join(d, a.path))), "B2: in the .cof, the memory carries its image and its sound (files present) " + JSON.stringify(media.map(a => a.path)));
  check(n1.salience === 80 && n1.fidelity === "vivid" && n1.when && n1.when.approx === true, "B3: importance 80, clarity « vive », approximate date in the memory node " + JSON.stringify({ s: n1.salience, f: n1.fidelity, w: n1.when }));
  check((n1.links || []).some(l => l.type === "part-of" && l.to === "memories/" + epK) && (n2.links || []).some(l => l.type === "part-of" && l.to === "memories/" + epK) && mv[epK].label === "Les années à Lyon" && node(epK).when && node(epK).when.from, "B4: both memories « fait partie de » the period created inline (with its start)");
  const pv = m.elements.psyche.variants, pk = Object.keys(pv)[0], pn = JSON.parse(fs.readFileSync(path.join(d, pv[pk].node || pv[pk].memory || ""), "utf8"));
  check(pn.strength === 70 && (pn.links || []).some(l => l.type === "because" && l.to === "memories/" + evK), "B5: the wound's strength 70 and « à cause de » the memory " + JSON.stringify({ s: pn.strength, l: pn.links }));
  const ap = Object.values(m.elements.appearance.variants).filter(x => (x.images || []).length); check(ap.length >= 1, "B1: the Apparence image is in the file");
  /* reopened in the advanced mode */
  const q = await open("?nowelcome"); await q.setInputFiles("#fileOpen", out); await q.waitForFunction(() => S.loadedManifest, null, { timeout: 60000 }); await q.waitForTimeout(600);
  const r = await q.evaluate(k => { const x = Object.entries(S.memories).find(([, mm]) => mm.label === "Le premier atelier")[1]; const ps = Object.values(S.psyche)[0]; return { media: (x.media || []).length, sal: x.node.salience, fid: x.node.fidelity, approx: !!x.node.when?.approx, part: (x.node.links || []).filter(l => l.type === "part-of").length, str: ps.node.strength, link: (ps.node.links || []).map(l => l.type).join() }; });
  check(r.media === 2 && r.sal === 80 && r.fid === "vivid" && r.approx && r.part === 1 && r.str === 70 && r.link === "because", "reopened in the advanced mode: the same media, values, period link and node link " + JSON.stringify(r));
  /* B2 (owner): in the advanced mode a memory video gets the motion videos' rule — a check line above 20 Mo, « accepté » once acknowledged */
  const vc = await q.evaluate(() => { const vid = Object.keys(S.memories).find(k => S.memories[k].label === "Le vernis"); const m = S.memories[vid]; memAttachOne(vid, m, new File([new Uint8Array(21000000)], "film.mp4", { type: "video/mp4" }));
    const a = memCheck().filter(x => /vidéo 21\.0 Mo > 20 Mo/.test(x[1])).map(x => x[0]); m._videoAck = true; const b = memCheck().filter(x => /vidéo 21\.0 Mo > 20 Mo \(accepté\)/.test(x[1])).map(x => x[0]); return [a.join(), b.join()]; });
  check(vc[0] === "major" && vc[1] === "minor", "B2 / lot 12 E4: advanced mode — a 21 Mo memory video is a « major » check line, « (accepté) » once acknowledged, still under « À relire » (minor, not blocking) (as motion videos) " + vc.join(" / "));
  /* lot 11c (C8): through the page — a real 21 MB video dropped on a memory in the advanced mode, accepted: the weight line is there, as for a motion video */
  { const big = path.join(WORK, "big21.mp4"); fs.writeFileSync(big, Buffer.alloc(21000000));
    await q.evaluate(() => { go("memories"); }); await q.waitForTimeout(300);
    const vid = await q.evaluate(() => { const k = Object.keys(S.memories).find(x => S.memories[x].label === "Le premier atelier"); window.__vk = k; memReveal(k); renderMemories(); return k; }); await q.waitForTimeout(300);
    const inp = await q.evaluateHandle(k => { const ds = [...document.querySelectorAll("#memList .drop")]; const d = ds.find(x => x.closest("[data-vid]")?.dataset.vid === k) || ds[0]; return d ? d.nextElementSibling : null; }, vid);
    await inp.asElement().setInputFiles(big); await q.waitForTimeout(800);
    const lines = await q.evaluate(() => runChecks().filter(i => i.msg.startsWith("memories." + window.__vk + " ") && /vidéo 21\.0 Mo > 20 Mo/.test(i.msg)).map(i => i.sev + " " + i.msg));
    check(lines.length === 1 && /^minor .*accepté/.test(lines[0]), "C8: a real 21 MB memory video, accepted through the page: « … vidéo 21.0 Mo > 20 Mo (accepté). » in the Checks, as for a motion video (" + lines.join(" | ") + ")");
    /* E4: motion videos too — an accepted heavy motion video stays under « À relire » */
    const mv = await q.evaluate(() => { const vid = addVariant("motion", { kind: "video", videos: [] }); const v = variants("motion")[vid]; const id = "a-vid-test"; const path = "elements/motion/" + vid + "/big.mp4"; S.files.set(path, new Blob([new Uint8Array(10)])); S.assets.push({ id, path, role: "motion-video", mediaType: "video/mp4", bytes: 21000000, sha256: "" }); v.videos.push(id); v.max_bytes_ack = true;
      const r = runChecks().filter(i => i.msg.startsWith("motion." + vid + " ") && /> 20 Mo/.test(i.msg)).map(i => i.sev); delete variants("motion")[vid]; S.assets = S.assets.filter(a => a.id !== id); return r; });
    check(mv.join() === "minor", "E4: an accepted heavy motion video is a « minor » line (« À relire »), not « info » (" + mv.join() + ")");
    fs.rmSync(big, { force: true }); }
  /* six languages for the new questions */
  const tr = await q.evaluate(() => ["en", "de", "es", "zh", "ja"].map(l => { setLang(l); return [t("Fait-il partie d'une période de sa vie ?"), t("Ajouter une image, un son ou une courte vidéo (facultatif)"), t("Lié à un souvenir ?"), t("Agrandir")]; }));
  check(tr.every(x => x.every(y => !/période|souvenir|facultatif|Agrandir/.test(y))), "six languages: the new questions translated " + tr.map(x => x[0]).join(" | "));
  check(errors.length === 0, "no page errors " + errors.slice(0, 5).join(" | "));
  await browser.close(); server.close(); fs.rmSync(WORK, { recursive: true, force: true });
  console.log(ok ? "\nguided_media: ALL OK" : "\nguided_media: FAILURES"); process.exit(ok ? 0 : 1);
})().catch(e => { console.error(e); try { fs.rmSync(WORK, { recursive: true, force: true }); } catch (x) { } process.exit(1); });
