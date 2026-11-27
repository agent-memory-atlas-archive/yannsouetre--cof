#!/usr/bin/env node
/* import/ — a conversation the import's keyword pass flags (final check of lots 1 and 2, B-1; hard rule 1).
   The rule the release notes state, now true of the page as of `cof import`: a conversation whose messages the pass (CAI.contentPass)
   reads as sexual carries the tag « mentions:sexual »; while no adult age is declared (« Adulte, sans âge précis » unticked and no typed
   age of 18 or more — a typed 15, or no age at all) it is not written at all, and one line under the age says so before anything is
   written; with an adult age it is written, flagged. A typed age is the preset's age with or without the avatar.
   Files: PersonaText exports (own site and Character.AI source) built here — a portrait and the suites' sentence « …the kitten's sex yet. »
   (as the final check's pt/gen.py cases flag_own / flag_cai). Every written file validates with both command lines.
   Also: « Vos conversations mentionnent : sexuel » says « (marqué sur la conversation ; pas dans le contenu signalé du fichier) » when it is
   written, « (non écrit dans le fichier) » when it is not.
   Usage: node tests/builder/import_page_flagged_lot1_test.js [repo-root] [work-dir]. Exit code 1 on any failure. */
"use strict";
const fs = require("fs"), path = require("path"), http = require("http"), os = require("os"), zlib = require("zlib"), { spawnSync } = require("child_process");
const { chromium } = require("playwright");
const ROOT = path.resolve(process.argv[2] || path.join(__dirname, "..", ".."));
const WORK = path.resolve(process.argv[3] || fs.mkdtempSync(path.join(os.tmpdir(), "cof-impflag1-")));
const OWN_WORK = !process.argv[3];
process.on("exit", () => { if (OWN_WORK) try { fs.rmSync(WORK, { recursive: true, force: true }); } catch (e) { } });
fs.mkdirSync(WORK, { recursive: true });
let ok = true;
const check = (c, m) => { console.log((c ? "ok   " : "FAIL ") + m); ok = ok && !!c; };
const PY = process.env.PYTHON || "python3";
const py = (args, cwd) => spawnSync(PY, args, { encoding: "utf8", cwd: cwd || path.join(ROOT, "cli") });
const REL = process.env.COF_REL_CLI && fs.existsSync(path.join(process.env.COF_REL_CLI, "cof_cli")) ? process.env.COF_REL_CLI : "";
const valid = (f, cli) => { const c = path.join(WORK, "v.cof"); fs.copyFileSync(f, c); const r = py(["-m", "cof_cli.cli", "validate", c], cli); fs.rmSync(c, { force: true }); return r.status === 0 ? "OK" : (r.stdout + r.stderr).split("\n").filter(l => /ERROR/.test(l)).slice(0, 2).join(" | "); };
const FACTS = `import json,sys,zipfile
z=zipfile.ZipFile(sys.argv[1]);m=json.loads(z.read("manifest.json"));V=((m.get("elements") or {}).get("memories") or {}).get("variants") or {}
mom={v:json.loads(z.read(x["memory"])).get("tags") or [] for v,x in V.items() if x.get("kind")=="moment"}
kit=any(b"kitten's sex" in z.read(n) for n in z.namelist() if n.endswith(".md"))
print(json.dumps({"moments":mom,"age":(m["presets"]["default"].get("age_override") or {}).get("value"),"kitten":kit}))`;
const facts = f => JSON.parse(py(["-c", FACTS, f]).stdout);
function png() { const crc = b => { let c, t = []; for (let n = 0; n < 256; n++) { c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } c = 0xffffffff; for (const x of b) c = t[(c ^ x) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
  const ch = (ty, d) => { const l = Buffer.alloc(4); l.writeUInt32BE(d.length); const td = Buffer.concat([Buffer.from(ty), d]); const c = Buffer.alloc(4); c.writeUInt32BE(crc(td)); return Buffer.concat([l, td, c]); };
  const ih = Buffer.alloc(13); ih.writeUInt32BE(2, 0); ih.writeUInt32BE(2, 4); ih[8] = 8; ih[9] = 2; const raw = Buffer.from([0, 64, 128, 192, 64, 128, 192, 0, 64, 128, 192, 64, 128, 192]);
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), ch("IHDR", ih), ch("IDAT", zlib.deflateSync(raw)), ch("IEND", Buffer.alloc(0))]); }
const PNG = "data:image/png;base64," + png().toString("base64");
const card = src => { const e = { source: src, personatext: { appearance: "Brown hair.", sex: "female", nsfw: false }, export: { exporter_version: "2.3.1" }, avatar_data_url: PNG,
  chat_history: [{ role: "assistant", content: "The vet says we cannot tell the kitten's sex yet.", timestamp: "2026-11-06T18:00:00Z" }, { role: "user", content: "Then we wait.", timestamp: "2026-11-06T18:01:00Z" }, { role: "assistant", content: "We wait, and we name it later.", timestamp: "2026-11-06T18:02:00Z" }] };
  if (src === "character.ai") e.character_ai = { character_id: "abc" };
  return { spec: "chara_card_v2", spec_version: "2.0", data: { name: "Wren Calloway", description: "Wren Calloway is a bookbinder.", personality: "Calm.", scenario: "", first_mes: "Hello.", mes_example: "", creator_notes: "", system_prompt: "", post_history_instructions: "", alternate_greetings: [], tags: [], creator: "", character_version: "", extensions: e } }; };
const FILES = {}; for (const [k, src] of [["flag_own", "personatext"], ["flag_cai", "character.ai"]]) { const f = path.join(WORK, k + ".json"); fs.writeFileSync(f, JSON.stringify(card(src))); FILES[k] = f; }
const mime = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".json": "application/json", ".svg": "image/svg+xml", ".png": "image/png" };
const server = http.createServer((q, s) => { let f = path.join(ROOT, decodeURIComponent(q.url.split("?")[0])); if (!f.startsWith(ROOT)) { s.writeHead(403); return s.end(); } try { if (fs.statSync(f).isDirectory()) f = path.join(f, "index.html"); s.writeHead(200, { "content-type": mime[path.extname(f)] || "application/octet-stream" }); s.end(fs.readFileSync(f)); } catch (e) { s.writeHead(404); s.end(); } });

(async () => {
  await new Promise(r => server.listen(0, "127.0.0.1", r)); const BASE = `http://127.0.0.1:${server.address().port}/import/`;
  const browser = await chromium.launch(); const errors = [];
  const newPage = async () => { const ctx = await browser.newContext({ viewport: { width: 1200, height: 900 }, acceptDownloads: true }); await ctx.route(/^https?:\/\/(?!127)/, r => r.abort());
    const p = await ctx.newPage(); p.on("pageerror", e => errors.push(e.message)); p.on("dialog", d => d.accept().catch(() => {}));
    await p.addInitScript(() => { try { localStorage.setItem("cofi-lang", "fr"); } catch (e) {} }); await p.goto(BASE); await p.waitForTimeout(400); return p; };
  const confirmAsk = async p => { for (let i = 0; i < 15; i++) { if (await p.evaluate(() => !!document.querySelector("#askBox.on"))) { await p.click('#askBox [data-ask="1"]'); return; } await p.waitForTimeout(60); } };
  const download = async (p, name) => { const [d] = await Promise.all([p.waitForEvent("download", { timeout: 15000 }), p.click("#dlMine").then(() => confirmAsk(p))]); const out = path.join(WORK, name); await d.saveAs(out); return out; };
  /* « Adulte » without an age: the page's own control (lot 1: the box « Adulte, sans âge précis »; lot 2: « Ce preset est… Adulte ») */
  const declareAdult = p => p.evaluate(() => { const a = document.getElementById("adult"); if (a) { if (!a.checked) a.click(); return "box"; } const b = document.querySelector('#ageSeg [data-agecls="adult"]'); if (b) b.click(); return "seg"; });
  const isLot1 = await (async () => { const p = await newPage(); const r = await p.evaluate(() => !!document.getElementById("adult")); await p.context().close(); return r; })();
  for (const k of ["flag_own", "flag_cai"]) for (const age of ["15", "17", "30", "", "adult"]) for (const noav of [false, true]) {
    const tag = `${k}, ${age === "adult" ? "« Adulte, sans âge précis »" : age ? "typed " + age : "no age"}, ${noav ? "without" : "with"} the avatar`;
    if (age === "" && !noav) continue;                          // a face needs its age: refused, as before (the existing suites)
    const p = await newPage();
    await p.setInputFiles("#file", FILES[k]); await p.waitForFunction(() => window.cofImport.ST.ready, null, { timeout: 15000 }); await p.waitForTimeout(300);
    if (noav && await p.$("#noav")) { await p.evaluate(() => { const n = document.getElementById("noav"); if (n && !n.checked) n.click(); }); }
    if (age === "adult") await declareAdult(p); else if (age) { await p.fill("#age", age); await p.dispatchEvent("#age", "input"); }
    else if (!isLot1) await p.click('#ageSeg [data-agecls="minor"]');
    await p.waitForTimeout(250);
    const line = await p.evaluate(() => { const e = document.getElementById("ageFlag"); return e && !e.hidden ? e.textContent : null; });
    const cfl = await p.evaluate(() => (document.querySelector("[data-chatflags]") || {}).textContent || "");
    const btn = await p.evaluate(() => document.getElementById("dlMine").textContent);
    let f = null; try { f = await download(p, `${k}-${age || "none"}-${noav ? "noav" : "av"}.cof`); } catch (e) { f = null; }
    const F = f ? facts(f) : null, adult = age === "adult" || age === "30";
    const flagged = F ? Object.values(F.moments).filter(t => t.includes("mentions:sexual")).length : -1;
    check(f && (adult ? flagged === 1 && F.kitten && line === null && /sexuel \(marqué sur la conversation ; pas dans le contenu signalé du fichier\)/.test(cfl)
                      : flagged === 0 && !F.kitten && Object.keys(F.moments).length === 0 && /Aucun preset écrit n'est « Adulte » : 1 souvenir, image ou conversation nu, intime ou explicite n'est pas écrit\./.test(line || "") && /sexuel \(non écrit dans le fichier\)/.test(cfl))
      && (age === "15" || age === "30" ? F.age === Number(age) : true) && valid(f, path.join(ROOT, "cli")) === "OK" && (!REL || valid(f, REL) === "OK"),
      `${tag}: ${adult ? "the conversation written, flagged" : "the conversation not written, the line shown"}; age ${F && F.age}; both command lines validate — line « ${line} » · « ${cfl} »`);
    /* re-check « final 2 », m-1: the button and the note after the download speak of conversations only when one is written */
    const note = await p.evaluate(() => (document.getElementById("dlNote") || {}).textContent || "");
    check(f && (adult ? btn === "Télécharger mon .cof (avec mes conversations — à garder pour moi)" && /Gardez-le pour vous : il contient vos conversations\./.test(note)
                      : btn === "Télécharger mon .cof" && !/conversations/.test(btn) && !/il contient vos conversations/.test(note) && /Celui-ci peut se partager : aucune conversation dedans\./.test(note)),
      `${tag}: button « ${btn} », note « ${note} »`);
    await p.context().close();
  }
  check(!errors.length, "no page error " + JSON.stringify(errors));
  await browser.close(); server.close();
  console.log(ok ? "\nimport page, flagged conversations (lot 1): all passed" : "\nimport page, flagged conversations (lot 1): FAILED"); process.exit(ok ? 0 : 1);
})().catch(e => { console.error(e); process.exit(1); });
