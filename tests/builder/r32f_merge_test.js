#!/usr/bin/env node
/* Builder (COF 1.2.3) — r32-F: « Importer un personnage (.cof) » (#fileMerge), what the hand test of r32 found. Fixtures built here, by program,
   from tests/fixtures/hardrules/ and viewer/samples/ (zipped or packed into the work dir).
   M1 (hard rule 2) tags.ip is ONE mark for the file and the merge kept the first file's: a licensed character merged second became playable
      in the player. Now the most protective reading (original false if any file says so, the union of the named works) goes into the default
      character's form, and step 7 says « Fusion : la mention de licence (…) vient de « … » … » (minor). Both orders, in the builder AND the
      CLI; the player blocks the licensed character with the same sentence as when its file is opened alone.
   M2 derives_from of every element of the output followed the merged file's renames (the first character's p2 then derived from the second's
      p1; Clara's psyche bel4 from her twin's bel3): only the merged file's own elements follow now; step 7 says it as cof validate does.
   M3 a character unified with an open one had its relations re-mapped by the merged file's ids (it then named a newcomer); a duo merged after
      another character keeps its relation (the CLI made it a relation to oneself).
   M4 Wren open, then Clara + Clara-Martien picked together: Martien's memory named « clara-mercier » (its file's id) after Clara had been
      unified with the open Clara (« personne inconnue dans « avec qui » », build refused): who / about follow the file's identity map now.
   Usage: node tests/builder/r32f_merge_test.js [repo-root] [work-dir]. Exit code 1 on failure. */
const fs = require("fs"), path = require("path"), http = require("http"), { spawnSync } = require("child_process");
const { chromium } = require("playwright");
const ROOT = path.resolve(process.argv[2] || path.join(__dirname, "..", ".."));
const WORK = path.resolve(process.argv[3] || fs.mkdtempSync(path.join(require("os").tmpdir(), "cof-r32f-")));
const OWN_WORK = !process.argv[3];
process.on("exit", () => { if (OWN_WORK) try { fs.rmSync(WORK, { recursive: true, force: true }); } catch (e) { } });
const CLI_122 = process.env.COF_REL_CLI || "/home/claude/cof-work/cof-psyche/cli";   /* COF_REL_CLI: as guided_test.js */
let ok = true;
const want = k => !process.env.ONLY || process.env.ONLY.split(",").includes(k);   /* ONLY=M2,M4 runs those sections (a re-run while fixing) */
const check = (cond, msg) => { console.log((cond ? "ok   " : "FAIL ") + msg); ok = ok && !!cond; };
const py = (args, cwd) => spawnSync(process.env.PYTHON || "python3", args, { encoding: "utf8", cwd: cwd || path.join(ROOT, "cli") });
fs.mkdirSync(WORK, { recursive: true });
/* a hardrules fixture folder, copied, edited by a few Python lines (m = its manifest, d = its folder), zipped as it is (mimetype first) */
const FX = (name, tag, edit) => {
  const out = path.join(WORK, tag + ".cof"), d = path.join(WORK, "fx-" + tag);
  const r = py(["-c", `import json,sys,shutil,os,zipfile,hashlib
from pathlib import Path
src,d,out=Path(sys.argv[1]),Path(sys.argv[2]),sys.argv[3]
shutil.rmtree(d,ignore_errors=True)
if src.suffix==".cof": zipfile.ZipFile(src).extractall(d)
else: shutil.copytree(src,d)
m=json.loads((d/"manifest.json").read_text("utf-8"))
def rename(nm):
    m["name"]=nm
    for i in (m.get("identities") or {}).values(): i["name"]=nm
def twin(t):
    old=[x.get("name") for x in (m.get("identities") or {}).values()]+[m.get("name")]
    for x in (m.get("identities") or {}).values(): x["name"]=x["name"]+" "+t
    m["name"]=m["name"]+" "+t
    for p in m["presets"].values():
        for nm in set(o for o in old if o): p["label"]=(p.get("label") or "").replace(nm,nm+" "+t)
    for v in ((m.get("elements") or {}).get("personality") or {}).get("variants",{}).values():   # the card names its character too
        if isinstance(v.get("card"),str) and (d/v["card"]).is_file():
            cj=json.loads((d/v["card"]).read_text("utf-8")); dd=cj.get("data",cj)
            if isinstance(dd.get("name"),str) and dd["name"]: dd["name"]=dd["name"]+" "+t
            (d/v["card"]).write_text(json.dumps(cj,ensure_ascii=False,indent=2),"utf-8")
    distinct(t)
def p2():
    P=m["elements"]["personality"]["variants"]; (d/"elements/personality/p2").mkdir(parents=True,exist_ok=True)
    shutil.copyfile(d/P["p1"]["card"],d/"elements/personality/p2/card.json")
    P["p2"]={"kind":P["p1"]["kind"],"derives_from":"p1","language":"fr","label":"FR","card":"elements/personality/p2/card.json"}
def distinct(t=""):
    for a in m.get("assets") or []:
        f=d/a["path"] if a.get("path") else None
        if f and f.is_file(): f.write_bytes(f.read_bytes()+b"\\0"+t.encode()); a["sha256"]=hashlib.sha256(f.read_bytes()).hexdigest(); a["bytes"]=f.stat().st_size
${edit || ""}
(d/"manifest.json").write_text(json.dumps(m,ensure_ascii=False,indent=2)+"\\n","utf-8")
with zipfile.ZipFile(out,"w") as z:
    z.writestr(zipfile.ZipInfo("mimetype"),"application/vnd.cof.character+zip",compress_type=zipfile.ZIP_STORED)
    for dd,_,fs in sorted(os.walk(d)):
        for f in sorted(fs):
            rel=os.path.relpath(os.path.join(dd,f),d).replace(os.sep,"/")
            if rel!="mimetype": z.write(os.path.join(dd,f),rel,compress_type=zipfile.ZIP_DEFLATED)
shutil.rmtree(d)`, name.endsWith(".cof") ? path.join(ROOT, "viewer/samples", name) : path.join(ROOT, "tests/fixtures/hardrules", name), d, out]);
  if (r.status !== 0) throw new Error(r.stdout + r.stderr);
  return out;
};
const manifestOf = f => JSON.parse(py(["-c", "import zipfile,sys;print(zipfile.ZipFile(sys.argv[1]).read('manifest.json').decode())", f]).stdout);
const LIC = FX("f01b-control-original-false", "LIC");                 // « Test Franchise Controle », original: false, no work named, avatarPermission onlyAuthor
const LIC2 = FX("f01-franchise-original-true", "LIC2");               // « Test Franchise Originale », franchise « Zorbland Chronicles », onlyAuthor
const OR = FX("f04b-control-adult-30-allow-sexual", "OR", `rename("Original Trente"); m["rights"]["permissions"]["allowSexualUsage"]=False
for p in m["presets"].values(): p.pop("permissions_override",None)
distinct()`);                                                         // an original adult, avatarPermission everyone
const KR = FX("f01-franchise-original-true", "KR", `rename("Krell Hero"); m["tags"]["ip"]={"original":False,"franchise":"Krell Saga","based_on":None}
distinct()`);
const ZO = FX("f01-franchise-original-true", "ZO", `m["tags"]["ip"]={"original":False,"franchise":"Zorbland Chronicles","based_on":None}`);
const mime = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".json": "application/json", ".svg": "image/svg+xml", ".webp": "image/webp", ".png": "image/png" };
const server = http.createServer((q, s) => { let f = path.join(ROOT, decodeURIComponent(q.url.split("?")[0])); if (!f.startsWith(ROOT)) { s.writeHead(403); return s.end(); } try { if (fs.statSync(f).isDirectory()) f = path.join(f, "index.html"); s.writeHead(200, { "content-type": mime[path.extname(f)] || "application/octet-stream" }); s.end(fs.readFileSync(f)); } catch (e) { s.writeHead(404); s.end(); } });

(async () => {
  await new Promise(r => server.listen(0, r)); const PORT = server.address().port, BASE = `http://localhost:${PORT}/builder/`;
  const browser = await chromium.launch(); const errors = [];
  /* builder: open `first`, merge each of `more` (an array = one pick of several files), read step 7, build; { refused, out, issues, state } */
  const run = async (tag, first, more, probe, lang, opt) => {
    opt = opt || {};   /* r32-H: opt.base (another page, the reference), opt.trigger (a page function starting the write instead of « Construire ») */
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } }); await ctx.route(/^https?:\/\/(?!localhost)/, rt => rt.abort());
    await ctx.addInitScript(l => { window.__lang = l; }, lang || "fr"); await ctx.addInitScript(() => { try { if (!sessionStorage.getItem("s")) { sessionStorage.setItem("s", "1"); localStorage.clear(); localStorage.setItem("cof-lang", window.__lang || "fr"); localStorage.setItem("cof-mode", "advanced"); } } catch (e) {} window.__dl = []; const oc = URL.createObjectURL.bind(URL); URL.createObjectURL = b => { window.__dl.push(b); return oc(b); }; HTMLAnchorElement.prototype.click = function () {}; });
    const p = await ctx.newPage(); const dialogs = []; p.on("pageerror", e => errors.push(tag + ": " + e.message)); p.on("dialog", d => { dialogs.push(d.message()); d.accept().catch(() => {}); });
    await p.goto((opt.base || BASE) + "?nowelcome"); await p.waitForTimeout(500);
    await p.setInputFiles("#fileOpen", first); await p.waitForFunction(() => S.loadedManifest, null, { timeout: 60000 }); await p.waitForTimeout(800);
    for (const f of more) { const n0 = await p.evaluate(() => Object.keys(S.presets).length), k = Array.isArray(f) ? f.length : 1; await p.setInputFiles("#fileMerge", f); await p.waitForFunction(([n, k]) => Object.keys(S.presets).length >= n + k, [n0, k], { timeout: 60000 }).catch(() => {}); await p.waitForTimeout(1200 * k); }
    const issues = await p.evaluate(() => (runChecks() || []).map(x => ({ sev: x.sev, msg: x.msg, code: x.code })));
    const state = probe ? await p.evaluate(probe) : null;
    await p.evaluate(() => { window.__dl.length = 0; go("build"); }); if (opt.trigger) await p.evaluate(opt.trigger); else await p.click("#btnBuild");
    const dlg = [];
    for (let i = 0; i < 4; i++) { const has = await p.waitForSelector("#dlg.on .dbtns .primary", { timeout: 15000 }).then(() => true).catch(() => false); if (!has) break; dlg.push(await p.evaluate(() => (document.querySelector("#dlg.on .dbody") || {}).innerText || "")); await p.click("#dlg.on .dbtns .primary"); await p.waitForTimeout(600); if (await p.evaluate(() => window.__dl.some(b => b.type === "application/vnd.cof.character+zip"))) break; }
    await p.waitForFunction(() => window.__dl.some(b => b.type === "application/vnd.cof.character+zip"), null, { timeout: 150000 }).catch(() => {});
    const b64 = await p.evaluate(async () => { const b = window.__dl.filter(x => x.type === "application/vnd.cof.character+zip").pop(); if (!b) return ""; const u = new Uint8Array(await b.arrayBuffer()); let s = ""; for (let i = 0; i < u.length; i += 32768) s += String.fromCharCode.apply(null, u.subarray(i, i + 32768)); return btoa(s); });
    const out = path.join(WORK, tag + ".cof"); if (b64) fs.writeFileSync(out, Buffer.from(b64, "base64"));
    await ctx.close();
    return { refused: dialogs.find(d => /Corrigez d'abord/.test(d)) || "", out: b64 ? out : "", issues, state, dlg };
  };
  /* the CLI's merge of the same sources (into WORK), as a packed .cof for the player */
  const cliMerge = (tag, srcs) => {
    const d = path.join(WORK, "cli-" + tag), out = path.join(WORK, "cli-" + tag + ".cof"); fs.rmSync(d, { recursive: true, force: true });
    const r = py(["-m", "cof_cli.cli", "merge", ...srcs, "-o", d]); if (!fs.existsSync(path.join(d, "manifest.json"))) return { text: r.stdout + r.stderr, out: "" };
    const k = py(["-m", "cof_cli.cli", "pack", d, "-o", out]); fs.rmSync(d, { recursive: true, force: true });
    return { text: r.stdout + r.stderr, out: k.status === 0 ? out : "" };
  };
  const validates = (tag, f) => {
    const v = py(["-m", "cof_cli.cli", "validate", f]);
    check(/^OK/m.test(v.stdout), `${tag}: cof validate (1.2.3) OK ` + ((v.stdout || "").match(/^ERROR.*$/m) || [""])[0].slice(0, 250));
    if (fs.existsSync(path.join(CLI_122, "cof_cli"))) { const v2 = py(["-m", "cof_cli.cli", "validate", f], CLI_122); check(/^OK/m.test(v2.stdout), `${tag}: cof validate (published 1.2.2) OK ` + ((v2.stdout || "").match(/^ERROR.*$/m) || [""])[0].slice(0, 250)); }
  };
  /* player: the gate's refusal of each character's default preset, by character name */
  const blocks = async (file) => {
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 860 }, locale: "fr-FR" }); await ctx.route(/^https?:\/\/(?!localhost)/, rt => rt.abort());
    await ctx.addInitScript(() => { try { sessionStorage.setItem("cof-player-demo", "1"); localStorage.setItem("cof-lang", "fr"); } catch (e) { } });
    const p = await ctx.newPage(); p.on("pageerror", e => errors.push("player: " + e.message)); p.on("dialog", d => d.accept().catch(() => {}));
    await p.goto(`http://localhost:${PORT}/player/?lang=fr`);
    await p.setInputFiles("#fileOpen", file); await p.waitForFunction(() => window.__player.P.cof && window.__player.P.gate && !window.__player.P.busy, null, { timeout: 60000 }); await p.waitForTimeout(400);
    const r = await p.evaluate(() => { const W = window.__player, m = W.P.cof.manifest, out = {}; const ids = m.identities || {};
      const owner = pid => { let q = pid; const seen = new Set(); while (q && m.presets[q] && !seen.has(q)) { seen.add(q); if (m.presets[q].identity) return m.presets[q].identity; q = m.presets[q].extends; } return m.default_identity; };
      for (const pid of Object.keys(m.presets)) { const iid = owner(pid), nm = (ids[iid] || {}).name || m.name; if (nm in out) continue; out[nm] = String(W.gateFor(pid).block || ""); } return out; });
    await ctx.close(); return r;
  };

  const judge = (tag, r) => { check(!r.refused && !r.issues.some(x => x.sev === "error") && r.out, `${tag}: step 7 has no error and the file is built ${r.refused.slice(0, 200)} ${JSON.stringify(r.issues.filter(x => x.sev === "error").map(x => x.msg)).slice(0, 400)}`); if (r.out) validates(tag, r.out); };
  if (want("M1")) {
  /* ==== M1: the licence mark survives the merge, in both orders, in the builder and in the CLI ==== */
  const alone = { [manifestOf(LIC).name]: (await blocks(LIC))[manifestOf(LIC).name], [manifestOf(LIC2).name]: (await blocks(LIC2))[manifestOf(LIC2).name] };
  check(/non original — œuvre non précisée/.test(alone["Test Franchise Controle"]) && /Zorbland Chronicles/.test(alone["Test Franchise Originale"]), "M1: each licensed file alone is refused by the player (no work named: « non original — œuvre non précisée », audit n° 5) " + JSON.stringify(alone).slice(0, 300));
  for (const [L, lname, mark] of [[LIC, "Test Franchise Controle", "non original — œuvre non précisée"], [LIC2, "Test Franchise Originale", "Zorbland Chronicles"]]) {
    for (const [order, srcs] of [["first", [L, OR]], ["second", [OR, L]]]) {
      const tag = `M1-${lname.split(" ").pop()}-${order}`;
      const r = await run(tag, srcs[0], [srcs[1]], () => Object.fromEntries(Object.values(S.identities).map(I => [I.name, { ip: I.ip, franchise: I.franchise }])));
      check(!r.refused && r.out, `${tag}: built ${r.refused.slice(0, 200)}`);
      const line = r.issues.filter(x => x.code === "ip-merged");
      check(line.length === 1 && line[0].sev === "minor" && line[0].msg.includes(`(${mark}) vient de « ${lname} »`) && !line[0].msg.includes("Original Trente"), `${tag}: step 7 says where the licence mark comes from, minor: ${JSON.stringify(line).slice(0, 300)}`);
      /* r32-H: each character's form shows its OWN file's mark (M1 wrote the merged mark into the default character's form; the build now
         reads every card) — the licensed character's form says it, the original's stays original */
      check((mark.startsWith("non original") ? r.state[lname].ip === "franchise" : /Zorbland Chronicles/.test(r.state[lname].franchise)) && r.state["Original Trente"].ip === "original" && !String(r.state["Original Trente"].franchise || "").trim(), `${tag}: the licensed character's form shows its mark, the original's stays original ${JSON.stringify(r.state)}`);
      if (!r.out) continue;
      const ip = manifestOf(r.out).tags.ip;
      check(mark.startsWith("non original") ? ip.original === false : ip.franchise === "Zorbland Chronicles", `${tag}: the built file carries the licence mark ${JSON.stringify(ip)}`);
      validates(tag, r.out);
      const b = await blocks(r.out);
      check(b[lname] === alone[lname], `${tag}: the player refuses the licensed character with the same sentence as alone « ${String(b[lname]).slice(0, 120)} »`);
      check(b["Original Trente"] === "", `${tag}: the original character (avatarPermission everyone) stays playable`);
      const c = cliMerge(tag, srcs);
      check(c.out && /note: licence mark/.test(c.text), `${tag} (CLI): merged, and a note says where the licence mark comes from ${c.text.match(/note:.*$/m) || c.text.slice(-300)}`);
      if (c.out) { validates(tag + " (CLI)", c.out); const bc = await blocks(c.out); check(bc[lname] === alone[lname] && bc["Original Trente"] === "", `${tag} (CLI): the player refuses the licensed character with the same sentence as alone, the original plays`); }
    }
  }
  /* two characters of two different franchises: both named, in both orders */
  for (const [order, srcs] of [["zo-kr", [ZO, KR]], ["kr-zo", [KR, ZO]]]) {
    const tag = `M1-two-franchises-${order}`;
    const r = await run(tag, srcs[0], [srcs[1]]);
    check(!r.refused && r.out, `${tag}: built ${r.refused.slice(0, 200)}`);
    const ip = r.out ? manifestOf(r.out).tags.ip : {};
    check(ip.original === false && /Zorbland Chronicles/.test(ip.franchise || "") && /Krell Saga/.test(ip.franchise || ""), `${tag}: both franchises named ${JSON.stringify(ip)}`);
    check(r.issues.filter(x => x.code === "ip-merged").length === 2, `${tag}: one line per file that brought a mark ${JSON.stringify(r.issues.filter(x => x.code === "ip-merged").map(x => x.msg)).slice(0, 400)}`);
    if (r.out) { validates(tag, r.out); const b = await blocks(r.out); check(/Zorbland Chronicles/.test(b["Test Franchise Originale"]) && /Krell Saga/.test(b["Krell Hero"]), `${tag}: the player refuses both, naming the works ${JSON.stringify(b).slice(0, 300)}`); }
    const c = cliMerge(tag, srcs); const cip = c.out ? manifestOf(c.out).tags.ip : {};
    check(/Zorbland Chronicles/.test(cip.franchise || "") && /Krell Saga/.test(cip.franchise || "") && cip.original === false, `${tag} (CLI): both franchises named ${JSON.stringify(cip)}`);
  }
  /* two originals: nothing said */
  { const r = await run("M1-originals", OR, [FX("f04b-control-adult-30-allow-sexual", "OR2", `rename("Autre Original")
distinct()`)]); check(r.out && !r.issues.some(x => x.code === "ip-merged") && manifestOf(r.out).tags.ip.original === true, "M1-originals: two original characters — no licence line, original kept"); }

  }
  if (want("M2")) {
  /* ==== M2: derives_from never crosses characters (personality cards of two multilingual files; Clara's psyche bel4 → bel3) ==== */
  { const W1 = FX("wren-calloway.cof", "W-p2", "p2()"), W2 = FX("wren-calloway.cof", "W2-p2", `twin("Twin")
p2()`);
    const r = await run("M2-p2", W1, [W2], () => { const V = S.elements.personality.variants; return Object.fromEntries(Object.entries(V).map(([k, v]) => [k, v.derives_from || null])); });
    judge("M2-p2", r);
    const own = r.state, twinP2 = Object.keys(own).find(k => k !== "p2" && own[k] && own[k] !== "p1");
    check(own.p2 === "p1" && twinP2 && own[own[twinP2]] === null && own[twinP2] !== "p1", `M2-p2: each p2 derives from its own character's p1 ${JSON.stringify(own)}`);
    const V = r.out ? manifestOf(r.out).elements.personality.variants : {}; check(V.p2 && V.p2.derives_from === "p1", "M2-p2: the built file's p2 derives from p1"); }
  { const C1 = path.join(ROOT, "viewer/samples/clara-mercier.cof"), C2 = FX("clara-mercier.cof", "C-twin", `twin("Twin")`);
    const r = await run("M2-psyche", C1, [C2], () => Object.fromEntries(Object.entries(S.psyche).filter(([k, v]) => v.derives_from).map(([k, v]) => [k, [v.derives_from, v.identity || null]])));
    judge("M2-psyche", r);
    check(r.state.bel4 && r.state.bel4[0] === "bel3" && Object.entries(r.state).filter(([k]) => k !== "bel4").every(([k, v]) => v[0] !== "bel3"), `M2-psyche: Clara's bel4 still derives from her bel3, the twin's from its own ${JSON.stringify(r.state)}`); }
  /* step 7 holds the validator's « derives from …, an element of another character » (the existing sentence « appartient à un autre personnage ») */
  { const W1 = FX("wren-calloway.cof", "W-p2", "p2()"), W2 = FX("wren-calloway.cof", "W2-p2", `twin("Twin")
p2()`);
    const r = await run("M2-check", W1, [W2], () => { const V = S.elements.personality.variants; const t2 = Object.keys(V).find(k => k !== "p1" && k !== "p2" && !V[k].derives_from); V.p2.derives_from = t2; return (runChecks() || []).filter(x => x.code === "derives-other-character").map(x => x.sev + " " + x.msg); });
    check(r.state.length === 1 && /^error personality\.p2 \(derives_from\) : personality\.\S+ appartient à un autre personnage \(Wren Calloway Twin\)\.$/.test(r.state[0]), "M2-check: a card deriving from another character's card is an error at step 7 " + JSON.stringify(r.state));
    check(!!r.refused && !r.out, "M2-check: and the build is refused (« Corrigez d'abord… »)"); }

  }
  /* ==== M3: relations of a duo (RFC 0003 § 3) follow ITS file's identity map ==== */
  if (want("M3")) {
    /* a two-character file (light: Wren): Wren renamed `a` merged (CLI) with Wren renamed `b`, a relation from the first to the second, packed */
    const DUO = (tag, a, b) => { const A = FX("wren-calloway.cof", `${tag}-a`, `twin("${a}"); m["default_identity"]="id1"`), B = FX("wren-calloway.cof", `${tag}-b`, `twin("${b}"); m["default_identity"]="id1"`), d = path.join(WORK, "duo-" + tag), out = path.join(WORK, "duo-" + tag + ".cof");
      fs.rmSync(d, { recursive: true, force: true }); let r = py(["-m", "cof_cli.cli", "merge", A, B, "-o", d]); if (!fs.existsSync(path.join(d, "manifest.json"))) throw new Error(r.stdout + r.stderr);
      r = py(["-c", `import json,sys
from pathlib import Path
d=Path(sys.argv[1]); m=json.loads((d/"manifest.json").read_text("utf-8")); f,s=list(m["identities"])
m["identities"][f]["relations"]=[{"to":s,"type":"friend"}]
(d/"manifest.json").write_text(json.dumps(m,ensure_ascii=False,indent=2)+"\\n","utf-8")`, d]); if (r.status !== 0) throw new Error(r.stderr);
      r = py(["-m", "cof_cli.cli", "pack", d, "-o", out]); if (r.status !== 0) throw new Error(r.stdout + r.stderr); fs.rmSync(d, { recursive: true, force: true }); fs.rmSync(A); fs.rmSync(B); return out; };
    /* (each source declares default_identity id1, as Clara does: the duo's ids collide with the open file's and are renamed) */
    const rels = () => Object.fromEntries(Object.values(S.identities).map(I => [I.name, (I.relations || []).map(r => (S.identities[r.to] || {}).name || "?" + r.to)]));
    const builtRels = f => { const m = manifestOf(f); return Object.fromEntries(Object.values(m.identities).map(I => [I.name, (I.relations || []).map(r => (m.identities[r.to] || {}).name || "?" + r.to)])); };
    const D1 = DUO("d1", "Mai", "Theo"), D2 = DUO("d2", "Clemence", "Jules"), SOLO = FX("wren-calloway.cof", "solo", `twin("Solo"); m["default_identity"]="id1"`), DF = DUO("f", "Mai", "Zoe");
    for (const [tag, first, more, want_] of [["M3-solo+duo", SOLO, [D1], { "Wren Calloway Mai": ["Wren Calloway Theo"] }],
                                              ["M3-duo+duo", D1, [D2], { "Wren Calloway Mai": ["Wren Calloway Theo"], "Wren Calloway Clemence": ["Wren Calloway Jules"] }],
                                              ["M3-duo+duo-unified", D1, [DF], { "Wren Calloway Mai": ["Wren Calloway Theo"], "Wren Calloway Zoe": [] }]]) {
      const r = await run(tag, first, more, rels);
      judge(tag, r);
      const okRel = o => Object.entries(want_).every(([k, v]) => JSON.stringify(o[k]) === JSON.stringify(v));
      check(okRel(r.state), `${tag}: each relation names its own partner at step 7 ${JSON.stringify(r.state)}`);
      if (r.out) check(okRel(builtRels(r.out)), `${tag}: and in the built file ${JSON.stringify(builtRels(r.out))}`);
    }
  }
  /* ==== M4: two files picked at once after an open file — Clara unified with Clara, the memory's who follows its file's identity map ==== */
  if (want("M4")) {
    const S_ = f => path.join(ROOT, "viewer/samples", f);
    const r = await run("M4-wren+[clara,martien]", S_("wren-calloway.cof"), [[S_("clara-mercier.cof"), S_("clara-martien.cof")]], () => {
      const ids = Object.fromEntries(Object.entries(S.identities).map(([k, I]) => [k, I.name]));
      return { ids, who: Object.entries(S.memories).flatMap(([vid, mm]) => (mm.node.who || []).filter(w => w && w.identity && w.identity !== "self").map(w => [vid, w.identity, ids[w.identity] || null])) }; });
    judge("M4-wren+[clara,martien]", r);
    check(r.state.who.length > 0 && r.state.who.every(([, , nm]) => nm), `M4: every memory's « avec qui » names a character of the file ${JSON.stringify(r.state.who).slice(0, 400)}`);
    check(r.state.who.some(([, , nm]) => nm === "Clara Mercier"), "M4: the Martien file's memory names Clara Mercier (unified)");
    check(Object.values(r.state.ids).filter(n => n === "Clara Mercier").length === 1, "M4: one Clara Mercier");
  }
  /* ==== M5: a real person's consent merged second — never dropped in silence, never given to another, never widened ==== */
  if (want("M5")) {
    const RN = FX("f02-real-person-memory-image-no-who", "RN", `rename("Paul Sans Accord")
for i in m["identities"].values(): i.pop("consent",None)
distinct("rn")`);                                                     // a real person, no consent
    const RP = FX("f02-real-person-memory-image-no-who", "RP");          // « Paul », consent on identities.p (conversational-persona)
    const RR = FX("f02-real-person-memory-image-no-who", "RR", `rename("Paul Droits"); c=m["identities"]["p"].pop("consent"); m["rights"]["consent"]=c
distinct("rr")`);                                                     // the same consent written in rights.consent (the file's default character)
    const consents = f => { const m = manifestOf(f); const o = {}; for (const [k, I] of Object.entries(m.identities)) o[I.name] = I.consent ? I.consent.scope : null; o._root = m.rights && m.rights.consent ? m.rights.consent.scope : null; return o; };
    for (const [tag, first, more, withC] of [["M5-RN+RP", RN, [RP], "Paul"], ["M5-RP+RN", RP, [RN], "Paul"], ["M5-RN+RR", RN, [RR], "Paul Droits"], ["M5-RR+RN", RR, [RN], "Paul Droits"]]) {
      const r = await run(tag, first, more);
      if (tag === "M5-RR+RN") {   /* a consent kept only in rights.consent, with a uri proof, opened first: the rebuild is refused with a sentence (the same as RR alone: not a merge defect, reported) */
        check(r.out || /preuve de consentement/.test(r.refused), `${tag}: built, or refused with a sentence ${r.refused.slice(0, 160)}`); continue; }
      check(!r.refused && r.out, `${tag}: built ${r.refused.slice(0, 200)}`);
      if (!r.out) continue;
      validates(tag, r.out);
      const c = consents(r.out), alone = consents(first === RN ? more[0] : first);
      const kept = c[withC] || (c._root && manifestOf(r.out).identities[manifestOf(r.out).default_identity].name === withC ? c._root : null);
      const said = r.issues.some(x => x.code === "consent-not-kept" && x.msg.startsWith(withC + " :"));
      check(!c["Paul Sans Accord"] && !(c._root && manifestOf(r.out).identities[manifestOf(r.out).default_identity].name === "Paul Sans Accord"), `${tag}: the person without consent never gains one ${JSON.stringify(c)}`);
      check(!kept || JSON.stringify(kept) === JSON.stringify(["conversational-persona"]), `${tag}: a consent kept is never widened ${JSON.stringify(kept)}`);
      check(kept || said, `${tag}: ${withC}'s consent is kept, or step 7 says it is not (« le consentement écrit sur ce personnage n'est pas repris… ») ${JSON.stringify(c)} ${JSON.stringify(r.issues.filter(x => /consent/.test(x.code || "")).map(x => x.msg)).slice(0, 300)}`);
      const b = await blocks(r.out);
      check(/Paul Sans Accord/.test(b["Paul Sans Accord"] || ""), `${tag}: the player refuses Paul Sans Accord « ${String(b["Paul Sans Accord"]).slice(0, 100)} »`);
      check(kept ? b[withC] === "" : !!b[withC], `${tag}: the player's gate for ${withC} follows what the file holds (${kept ? "plays" : "refused"}) « ${String(b[withC]).slice(0, 100)} »`);
    }
    { const r = await run("M5-RR-alone", RR, []); console.log("info M5-RR-alone (not a merge): " + (r.out ? "built" : "refused: " + r.refused.slice(0, 160))); }
  }
  /* ==== M10: a file made by `cof merge` keeps the second character's colliding variant's files under the first's folder with a prefixed
     name (elements/personality/p1/m1-card.json): an untouched rebuild must keep every variant's card / node / transcript as the file has them ==== */
  if (want("M10")) {
    const contents = (f, side) => JSON.parse(py(["-c", `import zipfile,json,sys
z=zipfile.ZipFile(sys.argv[1]); m=json.loads(z.read("manifest.json")); out={}
def rd(p):
    try: return json.loads(z.read(p))
    except Exception: return None
for cat,e in (m.get("elements") or {}).items():
    for vid,v in (e.get("variants") or {}).items():
        for fld in ("card","psyche","memory","node","profile","spec","params","code","visemes"):
            if isinstance(v.get(fld),str):
                x=rd(v[fld])
                if fld=="profile" and isinstance(x,dict):   # its samples name assets by id and path: cof merge leaves the FIRST character's ids there (reported), the page writes the variant's own
                    for smp in x.get("samples") or []:
                        if isinstance(smp,dict): [smp.pop(k,None) for k in ("id","path","transcript")]
                out[cat+"."+vid+"."+fld]=x
for a in m.get("assets") or []:
    if a.get("transcript"): out["transcript:"+a["id"]]=z.read(a["transcript"]).decode("utf-8","replace").strip()
print(json.dumps(out))`, f]).stdout);
    /* by content: keys sorted; the rebuild's own bookkeeping set aside (a card's dates, its default character_version and creator, the empty
       strings, lists and objects any rebuild adds) — what the file says about the character is compared */
    const norm = x => { if (x && typeof x === "object" && !Array.isArray(x)) { const o = {}; for (const k of Object.keys(x).sort()) { if (["creation_date", "modification_date", "character_version", "creator"].includes(k)) continue; const v = norm(x[k]); if (v === undefined || v === null || v === "" || (Array.isArray(v) && !v.length) || (v && typeof v === "object" && !Array.isArray(v) && !Object.keys(v).length)) continue; o[k] = v; } return o; } return Array.isArray(x) ? x.map(norm) : x; };
    const pairs = [["wren+wren-twin", [path.join(ROOT, "viewer/samples/wren-calloway.cof"), FX("wren-calloway.cof", "W10", `twin("Twin")
p2()`)]], ["clara+clara-twin", [path.join(ROOT, "viewer/samples/clara-mercier.cof"), FX("clara-mercier.cof", "C10", `twin("Twin")`)]]];
    const given = (process.env.M10_FILES || "").split(",").filter(Boolean);   /* files already merged elsewhere, checked the same way (a hand check; nothing is copied) */
    for (const [tag, srcs] of given.length ? given.map(f => [path.basename(f), f]) : pairs) {
      const c = typeof srcs === "string" ? { out: srcs, text: "" } : cliMerge("M10-" + tag, srcs); check(!!c.out, `M10 ${tag}: cof merge wrote a file ${c.text.slice(-200)}`); if (!c.out) continue;
      const r = await run("M10-" + tag + "-rebuilt", c.out, []);
      check(!r.refused && r.out, `M10 ${tag}: rebuilt untouched ${r.refused.slice(0, 200)}`); if (!r.out) continue;
      const A = contents(c.out), B = contents(r.out);
      const keys = Object.keys(A).filter(k => !k.startsWith("transcript:")), diff = [];
      for (const k of keys) { const b = k in B ? B[k] : Object.entries(B).find(([kk]) => kk === k)?.[1]; if (JSON.stringify(norm(A[k])) !== JSON.stringify(norm(b))) diff.push(k); }
      const ta = Object.entries(A).filter(([k]) => k.startsWith("transcript:")).map(([, v]) => v).sort(), tb = Object.entries(B).filter(([k]) => k.startsWith("transcript:")).map(([, v]) => v).sort();
      check(diff.filter(k => /\.card$/.test(k)).length === 0, `M10 ${tag}: every card has the content it had in the merged file (${keys.filter(k => /\.card$/.test(k)).length} cards) ${diff.filter(k => /\.card$/.test(k)).join(", ")}`);
      check(diff.filter(k => /\.(memory|node|psyche)$/.test(k)).length === 0, `M10 ${tag}: every memory / psyche node and psyche sheet has its content ${diff.filter(k => /\.(memory|node|psyche)$/.test(k)).slice(0, 8).join(", ")}`);
      check(diff.filter(k => !/\.(card|memory|node|psyche)$/.test(k)).length === 0, `M10 ${tag}: every other per-variant file (profile, spec, params, code, visemes) has its content ${diff.filter(k => !/\.(card|memory|node|psyche)$/.test(k)).slice(0, 8).join(", ")}`);
      check(JSON.stringify(ta) === JSON.stringify(tb), `M10 ${tag}: every voice transcript is kept (${ta.length})`);
    }
  }
  /* ==== M11: a relation's label in another language survives an untouched rebuild (gallery duo: « brother and sister » became « frère et sœur ») ==== */
  if (want("M11")) {
    const A = FX("wren-calloway.cof", "R11a", `twin("Mai")`), B = FX("wren-calloway.cof", "R11b", `twin("Theo")`), d = path.join(WORK, "duo-r11"), out = path.join(WORK, "duo-r11.cof");
    fs.rmSync(d, { recursive: true, force: true }); let r0 = py(["-m", "cof_cli.cli", "merge", A, B, "-o", d]);
    r0 = py(["-c", `import json,sys
from pathlib import Path
d=Path(sys.argv[1]); m=json.loads((d/"manifest.json").read_text("utf-8")); f,s=list(m["identities"])
m["identities"][f]["relations"]=[{"to":s,"type":"sibling","label":{"fr":"frère et sœur","en":"brother and sister"}}]
(d/"manifest.json").write_text(json.dumps(m,ensure_ascii=False,indent=2)+"\\n","utf-8")`, d]); if (r0.status !== 0) throw new Error(r0.stderr);
    r0 = py(["-m", "cof_cli.cli", "pack", d, "-o", out]); fs.rmSync(d, { recursive: true, force: true });
    for (const lang of ["fr", "en"]) {
      const tag = "M11-rebuilt-" + lang;
      const r = await run(tag, out, [], null, lang);
      check(!r.refused && r.out, `${tag}: rebuilt untouched ${r.refused.slice(0, 200)}`); if (!r.out) continue;
      const rel = Object.values(manifestOf(r.out).identities).flatMap(I => I.relations || []);
      check(rel.length === 1 && JSON.stringify(rel[0].label) === JSON.stringify({ fr: "frère et sœur", en: "brother and sister" }), `${tag}: the relation keeps every language's label ${JSON.stringify(rel)}`);
    }
  }
  /* ==== M7: the step-7 check « usage sexuel autorisé alors que l'âge du preset est 15 » read the FILE's permissions, not the preset's character's ==== */
  if (want("M7")) {
    const RC = FX("f06-real-person-explicit-memory-no-intimate-scope", "RC", `m["identities"]["r"]["consent"]["scope"].append("intimate")`);   // a real adult whose rights allow sexual usage
    const M15 = FX("f04b-control-adult-30-allow-sexual", "M15", `rename("Mineur Quinze")
for p in m["presets"].values():
    p["age_override"]={"value":15,"unit":"years","basis":"declared"}; p.pop("permissions_override",None)
m["rights"]["permissions"]["allowSexualUsage"]=False
distinct("m15")`);
    const r = await run("M7-RC+M15", RC, [M15]);
    check(!r.issues.some(x => /usage sexuel autorisé alors que l'âge du preset est 15/.test(x.msg)), `M7: no « usage sexuel autorisé … 15 » for the minor whose own rights forbid it ${JSON.stringify(r.issues.filter(x => x.sev === "error").map(x => x.msg)).slice(0, 300)}`);
    if (r.out) { validates("M7-RC+M15", r.out); const m = manifestOf(r.out); const minor = Object.entries(m.identities).find(([, I]) => I.name === "Mineur Quinze")[0];
      check(((m.identities[minor].rights || m.rights).permissions || {}).allowSexualUsage === false, "M7: the built file gives the minor allowSexualUsage false"); }
    else check(!/usage sexuel/.test(r.refused), `M7: not refused for sexual usage ${r.refused.slice(0, 200)}`);
    /* the check still holds when the minor's OWN rights allow it */
    const M15s = FX("f04b-control-adult-30-allow-sexual", "M15s", `rename("Mineur Permis")
for p in m["presets"].values():
    p["age_override"]={"value":15,"unit":"years","basis":"declared"}; p.pop("permissions_override",None)
m["rights"]["permissions"]["allowSexualUsage"]=True
distinct("m15s")`);
    const OR0 = FX("f04b-control-adult-30-allow-sexual", "ORns", `rename("Adulte Prudent"); m["rights"]["permissions"]["allowSexualUsage"]=False
for p in m["presets"].values(): p.pop("permissions_override",None)
distinct("orns")`);
    const r2 = await run("M7-OR+M15s", OR0, [M15s]);
    check(r2.issues.some(x => x.sev === "error" && /usage sexuel autorisé alors que l'âge du preset est 15/.test(x.msg)), `M7: a minor whose own rights allow sexual usage is still an error, though the file's rights do not ${JSON.stringify(r2.issues.filter(x => x.sev === "error").map(x => x.msg)).slice(0, 300)}`);
  }
  /* ==== H (r32-H, hard rule 2): the licence mark of a file with several characters is the most protective reading of ALL its characters'
     cards, at build — a character's protection is removed only by editing THAT character's card. A merge no longer writes the incoming mark
     into the default character's card: each character keeps its own file's mark. H2: the pre-build confirmation's « Personnage sous licence »
     warning reads every character written, each with its own rights. ==== */
  if (want("H")) {
    const card = (nm, ip, fr) => `(() => { const I = Object.values(S.identities).find(x => x.name === ${JSON.stringify(nm)}); I.ip = ${JSON.stringify(ip)}; I.franchise = ${JSON.stringify(fr)}; return (runChecks() || []).filter(x => x.code === "ip-merged").map(x => x.msg); })()`;
    const cards = () => Object.fromEntries(Object.values(S.identities).map(I => [I.name, [I.ip, I.franchise]]));
    const alone = (await blocks(LIC2))["Test Franchise Originale"];
    const lic = /Personnage sous licence \(« Zorbland Chronicles »\)/;
    for (const [order, srcs] of [["lic-first", [LIC2, OR]], ["lic-second", [OR, LIC2]]]) {
      /* the merge leaves each card with its own file's mark */
      { const tag = `H-${order}-cards`; const r = await run(tag, srcs[0], [srcs[1]], cards);
        check(r.state["Original Trente"][0] === "original" && !String(r.state["Original Trente"][1]).trim() && /Zorbland Chronicles/.test(r.state["Test Franchise Originale"][1]), `${tag}: each character's card holds its own file's mark ${JSON.stringify(r.state)}`);
        const ip = r.out ? manifestOf(r.out).tags.ip : {}; check(ip.franchise === "Zorbland Chronicles", `${tag}: the built file carries the franchise ${JSON.stringify(ip)}`);
        /* H2: the confirmation names the licensed character, whichever is first */
        check(r.dlg.some(d => lic.test(d) && /Test Franchise Originale/.test(d)), `${tag}: the pre-build confirmation warns « Personnage sous licence (« Zorbland Chronicles ») » for Test Franchise Originale ${JSON.stringify(r.dlg).slice(0, 600)}`); }
      /* the ORIGINAL character's card set back to « personnage original » (the user's natural gesture): the mark stays */
      { const tag = `H-${order}-orig-edited`; const r = await run(tag, srcs[0], [srcs[1]], new Function("return " + card("Original Trente", "original", "")));
        const ip = r.out ? manifestOf(r.out).tags.ip : {};
        check(r.out && ip.franchise === "Zorbland Chronicles", `${tag}: the built file STILL carries the franchise ${JSON.stringify(ip)}`);
        check(r.state.length === 1 && r.state[0].includes("(Zorbland Chronicles) vient de « Test Franchise Originale »"), `${tag}: step 7 still says where the mark comes from ${JSON.stringify(r.state)}`);
        check(r.dlg.some(d => lic.test(d)), `${tag}: the pre-build confirmation still warns`);
        if (r.out) { validates(tag, r.out); const b = await blocks(r.out); check(b["Test Franchise Originale"] === alone && b["Original Trente"] === "", `${tag}: the player still refuses the licensed character with the same sentence, the original plays ${JSON.stringify(b).slice(0, 300)}`); } }
      /* the LICENSED character's own card set to « personnage original »: an explicit act — the mark is gone, and the step-7 line */
      { const tag = `H-${order}-lic-edited`; const r = await run(tag, srcs[0], [srcs[1]], new Function("return " + card("Test Franchise Originale", "original", "")));
        const ip = r.out ? manifestOf(r.out).tags.ip : {};
        check(r.out && ip.original === true && !ip.franchise && !ip.based_on, `${tag}: the mark is gone ${JSON.stringify(ip)}`);
        check(r.state.length === 0, `${tag}: no « Fusion » line ${JSON.stringify(r.state)}`);
        check(!r.dlg.some(d => /Personnage sous licence/.test(d)), `${tag}: no licence warning before the build`); }
    }
    /* « non original » (no work named) merged second, the original's card edited: original stays false */
    { const tag = "H-noorig-orig-edited"; const r = await run(tag, OR, [LIC], new Function("return " + card("Original Trente", "original", "")));
      const ip = r.out ? manifestOf(r.out).tags.ip : {}; check(r.out && ip.original === false, `${tag}: the built file stays « non original » ${JSON.stringify(ip)}`);
      check(r.state.length === 1 && r.state[0].includes("(non original — œuvre non précisée) vient de « Test Franchise Controle »"), `${tag}: step 7 says it ${JSON.stringify(r.state)}`); }
    /* two franchises: both; one character's own card freed → only the other's work */
    { const r = await run("H-two", ZO, [KR], new Function("return " + card("Krell Hero", "original", "")));
      const ip = r.out ? manifestOf(r.out).tags.ip : {};
      check(ip.original === false && ip.franchise === "Zorbland Chronicles", `H-two: Krell Hero's own card freed → only Zorbland Chronicles ${JSON.stringify(ip)}`); }
    { const r = await run("H-two-orig", OR, [ZO, KR], new Function("return " + card("Original Trente", "original", "")));
      const ip = r.out ? manifestOf(r.out).tags.ip : {};
      check(ip.original === false && ip.franchise === "Zorbland Chronicles; Krell Saga", `H-two-orig: both works, in order, joined as M1 does ${JSON.stringify(ip)}`);
      check(r.state.length === 2, `H-two-orig: one step-7 line per licensed character ${JSON.stringify(r.state)}`); }
    /* a merged character unified with an open one (same name): its file's mark goes onto that card, never lost */
    { const ORK = FX("f04b-control-adult-30-allow-sexual", "ORK", `rename("Original Trente"); m["tags"]["ip"]={"original":False,"franchise":"Krell Saga","based_on":None}
distinct("ork")`);
      const r = await run("H-unified", OR, [ORK], cards); const ip = r.out ? manifestOf(r.out).tags.ip : {};
      check(Object.keys(r.state).length === 1 && r.state["Original Trente"][0] === "franchise" && /Krell Saga/.test(r.state["Original Trente"][1]) && ip.original === false && ip.franchise === "Krell Saga", `H-unified: the unified character's card and the built file carry the merged file's mark ${JSON.stringify(r.state)} ${JSON.stringify(ip)}`); }
    /* « Exporter le .cof » of ONE character out of a merged file: the union over the characters written — that character's own mark */
    for (const [who, want_] of [["Original Trente", null], ["Test Franchise Originale", "Zorbland Chronicles"]]) {
      const tag = `H-part-${who.split(" ").pop()}`;
      const r = await run(tag, OR, [LIC2], null, "fr", { trigger: `(() => { const pids = Object.keys(S.presets).filter(p => S.identities[ownerP(p)].name === ${JSON.stringify(who)}); window.__pe = exportPresets(pids, "part"); })()` });
      const m = r.out ? manifestOf(r.out) : null;
      check(m && Object.keys(m.identities || {}).length <= 1 && (m.tags.ip.franchise || null) === want_, `${tag}: the exported file carries ${want_ || "no franchise"} ${m ? JSON.stringify(m.tags.ip) : "(no file) " + JSON.stringify(r.dlg).slice(0, 300)}`);
      check(want_ ? r.dlg.some(d => lic.test(d)) : !r.dlg.some(d => /Personnage sous licence/.test(d)), `${tag}: the confirmation warns only for a licensed character exported ${JSON.stringify(r.dlg).slice(0, 400)}`);
    }
    /* single-character files and the examples: tags.ip byte-identical to the reference page (a98b5c3) */
    const REF = process.env.REF_SITE || "";   /* REF_SITE=<folder of an earlier copy of the site (builder/index.html in it)>; without it this comparison is skipped */
    if (REF && fs.existsSync(path.join(REF, "builder/index.html"))) {
      const ref = http.createServer((q, s) => { let f = path.join(REF, decodeURIComponent(q.url.split("?")[0])); if (!f.startsWith(REF)) { s.writeHead(403); return s.end(); } try { if (fs.statSync(f).isDirectory()) f = path.join(f, "index.html"); s.writeHead(200, { "content-type": mime[path.extname(f)] || "application/octet-stream" }); s.end(fs.readFileSync(f)); } catch (e) { s.writeHead(404); s.end(); } });
      await new Promise(r => ref.listen(0, r)); const RBASE = `http://localhost:${ref.address().port}/builder/`;
      const strip = x => { if (Array.isArray(x)) return x.map(strip); if (x && typeof x === "object") { const o = {}; for (const k of Object.keys(x)) if (!/^(created|modified|updated|built_at|generated_at|computed_at)$/.test(k)) o[k] = strip(x[k]); return o; } return x; };
      const exs = fs.readdirSync(path.join(ROOT, "spec/examples")).filter(d => fs.existsSync(path.join(ROOT, "spec/examples", d, "manifest.json"))).map(d => { const out = path.join(WORK, "ex-" + d + ".cof"), cp = path.join(WORK, "ex-" + d); fs.rmSync(cp, { recursive: true, force: true }); fs.cpSync(path.join(ROOT, "spec/examples", d), cp, { recursive: true }); py(["-m", "cof_cli.cli", "pack", cp, "-o", out]); fs.rmSync(cp, { recursive: true, force: true }); return [d, out]; })   /* pack writes into the folder it packs: a copy, never the repository's example */.filter(([, f]) => fs.existsSync(f));
      for (const [tag, f] of [["OR", OR], ["LIC", LIC], ["LIC2", LIC2], ...exs]) {
        const a = await run("H-same-" + tag, f, []), b = await run("H-ref-" + tag, f, [], null, "fr", { base: RBASE });
        if (!a.out || !b.out) { check(!a.out === !b.out, `H-same ${tag}: built by both pages or by neither (${!!a.out}/${!!b.out})`); continue; }
        const ma = manifestOf(a.out), mb = manifestOf(b.out);
        check(JSON.stringify(ma.tags.ip) === JSON.stringify(mb.tags.ip), `H-same ${tag}: tags.ip byte-identical ${JSON.stringify(ma.tags.ip)}`);
        const sa = JSON.stringify(strip(ma)), sb = JSON.stringify(strip(mb));
        check(!exs.some(([d]) => d === tag) || sa === sb, `H-same ${tag}: the untouched rebuild's manifest is identical except timestamps${sa === sb ? "" : " — first difference at " + [...sa].findIndex((c, i) => c !== sb[i]) + ": " + sa.slice([...sa].findIndex((c, i) => c !== sb[i]) - 80, [...sa].findIndex((c, i) => c !== sb[i]) + 80)}`);
        fs.rmSync(a.out); fs.rmSync(b.out);
      }
      for (const [, f] of exs) fs.rmSync(f);
      ref.close();
    } else console.log("info H-same: skipped — " + (REF ? "no reference page at " + REF : "set REF_SITE=<folder of an earlier copy of the site> to compare with it"));
  }
  /* a hand check on files given by path (PAIRS="a.cof+b.cof;…", ONLY=PAIRS): open the first, merge the others, build, validate — nothing is copied */
  if (process.env.PAIRS && want("PAIRS")) for (const pr of process.env.PAIRS.split(";").filter(Boolean)) { const fsx = pr.split("+"); const tag = "pair-" + fsx.map(f => path.basename(f, ".cof").slice(0, 6)).join("+");
    const r = await run(tag, fsx[0], fsx.slice(1)); judge(tag, r); if (r.out) fs.rmSync(r.out); }
  check(errors.length === 0, "no page errors " + errors.join(" | ").slice(0, 400));
  await browser.close(); server.close();
  console.log(ok ? "ALL OK" : "SOME CHECKS FAILED"); process.exit(ok ? 0 : 1);
})().catch(e => { console.error(e); process.exit(1); });
