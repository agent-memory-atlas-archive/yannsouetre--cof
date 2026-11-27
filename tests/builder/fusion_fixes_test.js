#!/usr/bin/env node
/* Builder — the corrections after the merge of the rights audit into lot 1 (« a screen says what the file contains »).
   W2 (item 2): « Le fichier contiendra : » names memories and a psyche only when the file holds them — a new character with nothing,
       memories only, psyche only, both — in Mode simple (its window before writing), in Construire (advanced mode) and in
       « Exporter le .cof » of a preset; the file written holds what the sentence names.
   X3 (item 3): every preset of the 9 examples and 3 samples, exported alone (« Exporter le .cof »), validates with this CLI and the
       released 1.2.2 CLI (COF_REL_CLI); an element a kept memory or node cites is kept outside the preset's lists and the window says
       how many (X3); X3H: except an intimate or nude one for a « Mineur » or no-age preset: the reference is dropped and the window says so.
       A memory's `who` naming a character not exported (two-character files) is logged, not failed: the owner's decision.
   D4 (item 4): the empty date fields show the expected form (« AAAA-MM-JJ », each language's letters), never an example date: the
       Rights step's « Accordé le » and « Expire le », a memory's « Date », a psyche node's « Depuis (date) » and « Jusqu'à (date) »; only the
       placeholders change (rights_gaps_test.js n° 12 covers what a typed date writes).
   P5 (item 5): the window's line about what a « Mineur » preset leaves out agrees in number (one memory: singular; three: plural),
       presets that get the same line are named once (« Presets « Jeune » et « Variante » (« Mineur ») : … »), and the lines keep their
       order: the boxes' sentence, the presets' line, the « en coulisses » line, « Le fichier contiendra » (and six languages).
   M7 (item 7, hard rule 1): when no written preset is « Adulte » (the fifth review's setup: one preset « Mineur », typed 10 or without
       any age, with an explicit memory, a nude memory picture, a conversation flagged as sexual, a nude psyche picture, a dangerous and an
       inappropriate node), nothing nude, intimate or explicit is written — Construire, « Ouvrir dans le player » (its buildBlob), « Exporter
       le .cof », Mode simple (its window too: review 6 F-2) —, the window locks the row with one line, `tags.content` says neither nudity nor sexual, both command lines
       validate without the « every preset is a minor » warning nor a backstage warning for those elements; one « Adulte » preset added:
       everything written as before; the « Mineur » preset exported alone from that character: left out; a reopened file without any
       age: left out, then « Adulte » chosen: written.
   F6 (item 6, review 5 F-1 and m-2): the window's lines follow its boxes — for the review's scenarios (« reverse »: ticking the
       personal memories brings in a picture at 8 and the only preset reads « Mineur »; « period »: a preset typed 15 whose own list is
       a period holding an explicit moment; « adult-own »: an « Adulte » preset whose own lists leave the hidden elements in no preset)
       × Construire, « Exporter le .cof », « Ouvrir dans le player » (its buildBlob) × every combination of the window's boxes: after each
       toggle, the per-preset line, the backstage line, the « Aucun preset écrit n'est « Adulte » » row and « Avec : » are compared with
       the file actually written (fixtures-fusion/window_facts.py: lists, ages, the validator's backstage warnings).
   F4 (review 6 F-4): sequences where the locked row appears (or goes) after a box was changed, in both orders — untick « intimate » then
       tick « personnels », the reverse, back and forth, and a row that unlocks again: the window at confirmation is the file written.
   Review 6 (scenarios in fixtures-fusion/review6_scenarios.js, files read by fixtures-fusion/file_facts.py):
   RB (R-B, whole elements): a variant derived from a nude one leaves with it (all « Mineur », and the « tout public » purge of an adult);
       a nude psyche node of a character with no adult preset is not written at all, text included; a node that carries a nude variant's
       picture is such content too; both command lines validate.
   RA (R-A, per character): a file with an adult character A and a character B whose presets are all « Mineur » — A's content written
       as before, none of B's; the window's row names B; « Exporter le .cof » of B alone: none of B's, the row unnamed.
   RC (R-C, m-5): the Checks give an error when a psyche node uses a nude variant's picture without being marked (images kept as they are,
       and re-encoded JPEG 1024 px), nothing is written; marked « nudité », it is written and both command lines validate; an intimate
       variant listed by the « Mineur » preset of a second character is an error in the Checks before the last gate.
   C1 (review 6 F-1): review 5's character with no adult preset (mode minor): the PNG card and SOUL.md + IDENTITY.md are written and hold
       nothing nude, intimate or explicit (they were refused since item 7's safety net).
   MX (review 6 m-1 to m-3): no sentence about boxes when the window shows no box; one fact once (the locked row, not also the
       cited-element line) and « 1 élément gardé parce qu'un souvenir gardé le cite. »; two nodes only « à risque »: « 2 nœuds de psyché
       à risque laissés hors de sa liste ».
   NW (addendum to review 6, b): the « Nudité sans parties génitales » window names a memory (« Ce souvenir … ») and a psyche node's
       picture (« L'image de ce nœud de psyché … »), a variant as before; six languages.
   EX (review 6, verification): the 9 examples and 3 samples opened and rebuilt by Construire lose no element (R-A / R-B remove nothing
       from them).
   L6 (R-B, F-6): for every preset of the test characters, the lists shown in the Presets step are the lists written.
   Usage: node tests/builder/fusion_fixes_test.js [repo-root] [work-dir] [sections: W2,X3,X3H,D4,P5,M7,F6,F4,RB,L6,RA,RC,C1,MX,NW,EX]. Exit code 1 on any failure. */
"use strict";
const fs = require("fs"), path = require("path"), http = require("http"), os = require("os"), { spawnSync } = require("child_process");
const { chromium } = require("playwright");
const ROOT = path.resolve(process.argv[2] || path.join(__dirname, "..", ".."));
const OWN_WORK = !process.argv[3];
const WORK = path.resolve(process.argv[3] || fs.mkdtempSync(path.join(os.tmpdir(), "cof-fusionfix-")));
fs.mkdirSync(WORK, { recursive: true });
process.on("exit", () => { if (OWN_WORK && !process.env.KEEP) try { fs.rmSync(WORK, { recursive: true, force: true }); } catch (e) { } });
const ONLY = process.argv[4] ? process.argv[4].split(",") : null; const want = k => !ONLY || ONLY.includes(k);
let ok = true, nOk = 0, nFail = 0;
const check = (c, msg) => { console.log((c ? "ok   " : "FAIL ") + msg); if (c) nOk++; else nFail++; ok = ok && !!c; };
const mime = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".json": "application/json", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png", ".webp": "image/webp" };
const server = http.createServer((q, s) => { let f = path.join(ROOT, decodeURIComponent(q.url.split("?")[0])); if (!f.startsWith(ROOT)) { s.writeHead(403); return s.end(); } try { if (fs.statSync(f).isDirectory()) f = path.join(f, "index.html"); s.writeHead(200, { "content-type": mime[path.extname(f)] || "application/octet-stream" }); s.end(fs.readFileSync(f)); } catch (e) { s.writeHead(404); s.end(); } });
const READ = `import sys, zipfile
z = zipfile.ZipFile(sys.argv[1]); print(z.read("manifest.json").decode("utf-8"))`;
const REL_CLI = process.env.COF_REL_CLI && fs.existsSync(path.join(process.env.COF_REL_CLI, "cof_cli")) ? process.env.COF_REL_CLI : "";
const VAL = (f, dir) => { const r = spawnSync(process.env.PYTHON || "python3", ["-m", "cof_cli.cli", "validate", f], { encoding: "utf8", cwd: dir }); return { ok: r.status === 0, out: ((r.stdout || "") + (r.stderr || "")).split("\n").filter(l => /error|✖|FAIL|invalid|not in the file|dangl|unknown/i.test(l)).slice(0, 6).join(" | ") }; };
const pack = (ex, out) => { const d = path.join(WORK, "src-" + ex); fs.rmSync(d, { recursive: true, force: true }); fs.cpSync(path.join(ROOT, "spec", "examples", ex), d, { recursive: true });
  const r = spawnSync(process.env.PYTHON || "python3", ["-m", "cof_cli.cli", "pack", d, "-o", out, "--force"], { encoding: "utf8", cwd: path.join(ROOT, "cli") }); if (r.status !== 0) throw new Error(r.stdout + r.stderr); fs.rmSync(d, { recursive: true, force: true }); return out; };
/* the cited elements outside the preset's lists, and whether every memory / psyche node file is unchanged against the original */
const CITED = `import sys, json, zipfile
z = zipfile.ZipFile(sys.argv[1]); o = zipfile.ZipFile(sys.argv[2]); m = json.loads(z.read("manifest.json"))
inl = set()
for p in m.get("presets", {}).values():
    for c, l in (p.get("slots") or {}).items():
        for v in l: inl.add(c + "/" + v)
    for c, l in (p.get("alternatives") or {}).items():
        for v in (l if isinstance(l, list) else []): inl.add(c + "/" + v)
E = m.get("elements", {}); have = set(c + "/" + v for c, e in E.items() for v in (e.get("variants") or {}))
def anc(c, v):
    out = set(); cur = v
    while cur and (c + "/" + cur) not in out:
        out.add(c + "/" + cur); cur = ((E.get(c) or {}).get("variants") or {}).get(cur, {}).get("derives_from")
    return out
used = set()
for x in list(inl): used |= anc(*x.split("/", 1))
refs = set(); same = True
on = set(o.namelist())
for n in z.namelist():
    if n.startswith("elements/memories/") and n.endswith("memory.json") or n.startswith("elements/psyche/") and n.endswith("psyche-node.json"):
        d = json.loads(z.read(n)); w = d.get("where")
        if isinstance(w, dict) and w.get("environment"): refs.add(w["environment"])
        for x in (w if isinstance(w, list) else []):
            if x.get("environment"): refs.add(x["environment"])
        for x in d.get("what") or []:
            if x.get("item"): refs.add(x["item"])
        if n in on:
            od = json.loads(o.read(n))
            if isinstance(od.get("links"), list):   # a link to a node of a character not exported leaves with that node (review 4, B-1)
                od["links"] = [l for l in od["links"] if str(l.get("to", "")) in have]
                if not od["links"]: del od["links"]
            if od != d: same = False
print(json.dumps({"outside": len([r for r in refs if r in have and r not in used]), "same": same}))`;
const KNOWN = /ERROR\s+memories\.\w+: who: unknown identity [\w-]+/;
/* r35 (4.a): the identities of an exported file that no preset uses — each must equal the original's record (name, fictional, consent, rights,
   relations to characters still in the file), own nothing (no variant, memory or node attributed to it), and carry no content flag */
const IDFACTS = `import json,sys,zipfile
z=zipfile.ZipFile(sys.argv[1]);m=json.loads(z.read("manifest.json"))
src=sys.argv[2]
if src.endswith(".cof"): o=json.loads(zipfile.ZipFile(src).read("manifest.json"))
else: o=json.load(open(src+"/manifest.json",encoding="utf-8"))
ids=m.get("identities") or {};oids=o.get("identities") or {}
used={p.get("identity") or m.get("default_identity") for p in (m.get("presets") or {}).values()}
cited=[i for i in ids if i not in used]
def owned(i):
    for c,e in (m.get("elements") or {}).items():
        for v in (e.get("variants") or {}).values():
            if v.get("identity")==i: return True
    return False
same=True
for i in cited:
    a,b=ids[i],oids.get(i) or {}
    for k in ("name","fictional","consent","public_figure"):
        if a.get(k)!=b.get(k): same=False
    ra=(a.get("rights") or {}).get("permissions"); rb=(b.get("rights") or {}).get("permissions") or (None if b.get("rights") else (o.get("rights") or {}).get("permissions"))
    if ra is not None and rb is not None and ra!=rb: same=False
    if ra is None and rb is not None and i!=m.get("default_identity"): same=False
minimal=all(set(ids[i])<={"name","fictional","public_figure","morphology","consent","rights"} and set((ids[i].get("morphology") or {}))=={"class"} for i in cited)
print(json.dumps({"cited":len(cited),"same":same,"minimal":minimal,"contentless":all(not owned(i) and ((ids[i].get("tags") or {}).get("content") in (None,["none"])) for i in cited)}))`;
const readM = f => JSON.parse(spawnSync(process.env.PYTHON || "python3", ["-c", READ, f], { encoding: "utf8" }).stdout);

(async () => {
  await new Promise(r => server.listen(0, r)); const BASE = `http://localhost:${server.address().port}`;
  const browser = await chromium.launch(); const errors = [];
  const newPage = async (q, lang) => { const ctx = await browser.newContext({ viewport: { width: 1400, height: 900 }, locale: "fr-FR" }); await ctx.route(/^https?:\/\/(?!localhost)/, r => r.abort());
    await ctx.addInitScript(l => { try { if (!sessionStorage.getItem("seeded")) { sessionStorage.setItem("seeded", "1"); localStorage.clear(); localStorage.setItem("cof-lang", l); } } catch (e) {} window.__dl = []; const oc = URL.createObjectURL.bind(URL); URL.createObjectURL = b => { window.__dl.push(b); return oc(b); }; HTMLAnchorElement.prototype.click = function () {}; }, lang || "fr");
    const page = await ctx.newPage(); page.dialogs = []; page.on("pageerror", e => errors.push(e.message)); page.on("dialog", d => { page.dialogs.push(d.message()); d.accept().catch(() => {}); });
    await page.goto(BASE + "/builder/" + q); await page.waitForTimeout(700); return page; };
  const waitDlg = async p => { for (let i = 0; i < 80; i++) { const d = await p.evaluate(() => { const d = document.querySelector("#dlg.on"); return d ? { h: (d.querySelector("h3") || {}).textContent || "", contains: ((d.querySelector("[data-wcontains]") || {}).textContent || "").replace(/\s+/g, " ").trim(), body: (d.querySelector(".dbody") || {}).innerText || "" } : null; }); if (d && d.h) return d; await p.waitForTimeout(150); } return null; };
  const confirm = p => p.evaluate(() => document.querySelector('#dlg.on .dbtns button.primary[data-v="true"]')?.click());
  const settle = async p => { for (let i = 0; i < 80; i++) { await p.waitForTimeout(200); if (await p.evaluate(() => !_building && !document.querySelector("#dlg.on") && window.__dl.some(b => /zip/.test(b.type)))) break; } await p.waitForTimeout(300); };
  const saveBlob = async (p, f) => { const b64 = await p.evaluate(async () => { const b = window.__dl.filter(b => /zip/.test(b.type)).pop(); if (!b) return ""; const u = new Uint8Array(await b.arrayBuffer()); let s = ""; for (let i = 0; i < u.length; i += 32768) s += String.fromCharCode.apply(null, u.subarray(i, i + 32768)); return btoa(s); }); if (!b64) return null; fs.writeFileSync(f, Buffer.from(b64, "base64")); return f; };
  /* a new character « Inès Valmont » (adult by default), with or without one memory and one psyche node */
  const fill = (p, m, y) => p.evaluate(([m, y]) => { if (m) { memNew("moment"); const v = Object.keys(S.memories)[0]; S.memories[v].label = "Le lac"; S.memories[v].node.gist = { fr: "Un été au bord du lac." }; }
    if (y) { const v = psyNew("habit"); S.psyche[v].label = "Patiente"; S.psyche[v].node.gist = { fr: "Elle prend son temps." }; } }, [m, y]);

  if (want("W2")) {
    const MEM = /souvenirs/, PSY = /psyché/;
    for (const [m, y] of [[0, 0], [1, 0], [0, 1], [1, 1]]) {
      const what = m && y ? "both" : m ? "memories only" : y ? "psyche only" : "nothing";
      for (const writer of ["simple", "cof", "part"]) {
        const p = await newPage(writer === "simple" ? "?simple" : "?simple");
        await p.fill("#e_name", "Inès Valmont"); await fill(p, m, y);
        if (writer === "simple") await p.click("#e_build");
        else { await p.evaluate(() => setMode("advanced")); await p.waitForTimeout(300); if (writer === "cof") await p.evaluate(() => { go("build"); document.getElementById("btnBuild").click(); }); else await p.evaluate(() => { window.__dl.length = 0; exportPresets(["default"], "X"); }); }
        let d = await waitDlg(p);
        if (d && !/Le fichier contiendra/.test(d.contains)) { await confirm(p); d = await waitDlg(p); }   /* a recall before the window, if any */
        const c = d ? d.contains : "";
        check(/^Le fichier contiendra :/.test(c) && MEM.test(c) === !!m && PSY.test(c) === !!y, `W2 ${writer}, ${what}: « Le fichier contiendra » names ${what === "nothing" ? "neither memories nor a psyche" : what} — ${c}`);
        await confirm(p); await settle(p);
        const f = await saveBlob(p, path.join(WORK, `w2-${writer}-${m}${y}.cof`));
        const man = f ? readM(f) : null;
        const vs = c => Object.keys((((man || {}).elements || {})[c] || {}).variants || {});
        check(man && (vs("memories").length > 0) === !!m && (vs("psyche").length > 0) === !!y, `W2 ${writer}, ${what}: the file written holds what the sentence names ` + JSON.stringify(man ? [vs("memories"), vs("psyche")] : null));
        await p.context().close();
      }
    }
    /* the six languages carry the three new sentences of each kind */
    const p = await newPage("?nowelcome", "en");
    const miss = await p.evaluate(() => { const K = ["Le .cof complet : le personnage, ses éléments et leurs fichiers, ses souvenirs, ses presets et ses droits.", "Le .cof complet : le personnage, ses éléments et leurs fichiers, sa psyché, ses presets et ses droits.", "Le .cof complet : le personnage, ses éléments et leurs fichiers, ses presets et ses droits.", "Un .cof avec les presets choisis, les éléments qu'ils utilisent, leurs fichiers, les souvenirs et les droits du personnage.", "Un .cof avec les presets choisis, les éléments qu'ils utilisent, leurs fichiers, la psyché et les droits du personnage.", "Un .cof avec les presets choisis, les éléments qu'ils utilisent, leurs fichiers et les droits du personnage."];
      const out = []; for (const l of ["en", "de", "es", "zh", "ja"]) for (const k of K) if (!(I18N[l] || {})[k]) out.push(l + ": " + k); return out; });
    check(!miss.length, "W2: the new sentences in five other languages " + JSON.stringify(miss));
    await p.context().close();
  }

  if (want("X3")) {
    const files = fs.readdirSync(path.join(ROOT, "spec", "examples")).filter(d => /^\d\d-/.test(d)).map(d => ["ex " + d, pack(d, path.join(WORK, "x3-" + d + ".cof"))])
      .concat(fs.readdirSync(path.join(ROOT, "viewer", "samples")).filter(f => f.endsWith(".cof")).map(f => ["sample " + f, path.join(ROOT, "viewer", "samples", f)]));
    const table = [];
    for (const [name, file] of files) {
      const p = await newPage("?nowelcome");
      await p.setInputFiles("#fileOpen", file); await p.waitForFunction(() => S.loadedManifest, null, { timeout: 90000 }); await p.waitForTimeout(800);
      await p.evaluate(() => { if (MODE !== "advanced") setMode("advanced"); go("build"); });
      const pids = await p.evaluate(() => Object.keys(S.presets));
      for (const pid of pids) {
        await p.evaluate(() => { window.__dl.length = 0; }); p.dialogs.length = 0;
        await p.evaluate(pid => { exportPresets([pid], "X"); }, pid);
        let lines = [], refused = "", n = 0;
        for (let i = 0; i < 4; i++) { const d = await waitDlg(p); if (!d) break; lines.push(d.body);
          const can = await p.evaluate(() => { const b = document.querySelector('#dlg.on .dbtns button.primary[data-v="true"]'); return !!b && !b.disabled; });
          if (!can) { refused = d.body.split("\n").filter(Boolean).slice(0, 2).join(" "); await p.evaluate(() => document.querySelector("#dlg.on .dx")?.click()); break; }
          await confirm(p); await p.waitForTimeout(300); if (!(await p.evaluate(() => !!document.querySelector("#dlg.on")))) break; }
        if (p.dialogs.length) refused = refused || p.dialogs.join(" ").slice(0, 160);
        if (refused) { table.push({ name, pid, refused }); check(true, `X3 ${name} « ${pid} » alone: refused before writing (${refused.slice(0, 140)})`); continue; }
        await settle(p);
        const f = await saveBlob(p, path.join(WORK, `x3-${name.replace(/\W+/g, "_")}-${pid}.cof`));
        const v1 = f ? VAL(f, path.join(ROOT, "cli")) : { ok: false, out: "no file" }, v2 = f && REL_CLI ? VAL(f, REL_CLI) : { ok: !REL_CLI, out: REL_CLI ? "no file" : "skipped" };
        const kept = (lines.join("\n").match(/(\d+) éléments? gardés? parce qu'un souvenir gardé les cite\./) || [])[1] || "0";
        const dropped = (lines.join("\n").match(/\d+ éléments? intimes? ou nus? cités? par un souvenir gardé[^\n]*/) || [""])[0];
        /* the window's count is the number of elements outside the preset's lists that the file holds and a memory or node cites */
        const facts = f ? JSON.parse(spawnSync(process.env.PYTHON || "python3", ["-c", CITED, f, file], { encoding: "utf8" }).stdout || "{}") : {};
        table.push({ name, pid, cur: v1.ok, rel: v2.ok, kept, dropped, err: v1.ok ? v2.out : v1.out, facts });
        check(String(facts.outside || 0) === kept && facts.same === true, `X3 ${name} « ${pid} »: the window says ${kept} element(s) kept, the file holds ${facts.outside} cited element(s) outside the preset's lists; every kept memory and node says what it said in the original file`);
        /* merge of lot 1 into lot 2 (r35, item 4.a): no exception any more — a memory's « who » naming the other character keeps that
           character's identity record (its rights as recorded, no content), and the window says it in one line */
        if (KNOWN.test(v1.out + v2.out)) table[table.length - 1].known = true;
        { const ci = (lines.join("\n").match(/(\d+) personnages? cités? par un souvenir gardé : fiche d'identité gardée, sans contenu\./) || [])[1] || "0";
          const idf = f ? JSON.parse(spawnSync(process.env.PYTHON || "python3", ["-c", IDFACTS, f, file], { encoding: "utf8" }).stdout || "{}") : {};
          check(String(idf.cited || 0) === ci && idf.same === true && idf.contentless === true && idf.minimal === true, `X3 ${name} « ${pid} »: the window says ${ci} cited character(s); the file holds ${idf.cited} identity record(s) with no preset, each with the name, « fictional », consent and rights of the original file, and nothing else (review of the r35 merge, C5: morphology.class only, the schema requires it) ` + JSON.stringify(idf)); }
        check(v1.ok && v2.ok, `X3 ${name} « ${pid} » exported alone: valid with this CLI${REL_CLI ? " and the released 1.2.2 CLI" : ""}${kept !== "0" ? `, ${kept} element(s) kept` : ""}${dropped ? ", " + dropped : ""}${v1.ok && v2.ok ? "" : " — " + (v1.out || v2.out)}`);
      }
      await p.context().close();
    }
    if (process.env.X3_TABLE) fs.writeFileSync(process.env.X3_TABLE, JSON.stringify(table, null, 1));
  }

  if (want("X3H")) {
    const CL = pack("10-clara-mercier", path.join(WORK, "x3h-clara.cof"));
    /* the hard rule: an element a kept memory cites, marked nude, is never kept for a minor preset (typed 12) — the reference leaves the
       exported copy of the memory and the window says so; for the adult preset it is kept as any other */
    for (const [pid, minor] of [["fr-12", true], ["fr", false]]) {
      const p = await newPage("?nowelcome");
      await p.setInputFiles("#fileOpen", CL); await p.waitForFunction(() => S.loadedManifest, null, { timeout: 90000 }); await p.waitForTimeout(800);
      await p.evaluate(() => { if (MODE !== "advanced") setMode("advanced"); go("build"); S.elements.appearance.variants.x1.nudity = true; S.psyche.contra1.media = []; window.__dl.length = 0;   /* its picture is also contra1's illustration: removed there (a nude picture on a node is another rule) */ });
      await p.evaluate(pid => { exportPresets([pid], "X"); }, pid);
      let body = ""; for (let i = 0; i < 4; i++) { const d = await waitDlg(p); if (!d) break; body += d.body + "\n"; await confirm(p); await p.waitForTimeout(300); if (!(await p.evaluate(() => !!document.querySelector("#dlg.on")))) break; }
      await settle(p); const f = await saveBlob(p, path.join(WORK, `x3h-${pid}.cof`)); const man = f ? readM(f) : {};
      const hasX1 = !!(((man.elements || {}).appearance || {}).variants || {}).x1;
      const ev2 = f ? JSON.parse(spawnSync(process.env.PYTHON || "python3", ["-c", "import sys,zipfile;sys.stdout.write(zipfile.ZipFile(sys.argv[1]).read('elements/memories/ev2/memory.json').decode())", f], { encoding: "utf8" }).stdout || "{}") : {};
      const cites = JSON.stringify(ev2.what || []).includes("appearance/x1");
      const v1 = f ? VAL(f, path.join(ROOT, "cli")) : { ok: false }, v2 = f && REL_CLI ? VAL(f, REL_CLI) : { ok: !REL_CLI };
      const said = /Aucun preset écrit n'est « Adulte » : 1 souvenir, image ou conversation nu, intime ou explicite n'est pas écrit\. Pour le garder, déclarez un preset « Adulte »\./.test(body);   /* review 6 R-B: the element leaves whole, said by the one minor-only line (it was a line of its own) */
      if (minor) check(!hasX1 && !cites && said && v1.ok && v2.ok && /3 éléments gardés parce qu'un souvenir gardé les cite\./.test(body), `X3 hard rule: « ${pid} » (12) alone, the guitar marked nude — not in the file, the memory's reference removed, the window says so, both command lines validate ` + JSON.stringify({ hasX1, cites, said, v1: v1.out }));
      else check(hasX1 && cites && !said && v1.ok && v2.ok && /3 éléments gardés parce qu'un souvenir gardé les cite\./.test(body), `X3 hard rule: « ${pid} » (adult) alone, the guitar marked nude — kept as any cited element, both command lines validate ` + JSON.stringify({ hasX1, cites, v1: v1.out }));
      await p.context().close();
    }
  }

  if (want("D4")) {
    const src = fs.readFileSync(path.join(ROOT, "builder", "index.html"), "utf8");
    const ex = (src.match(/placeholder="[^"$]*\d{4}-\d\d[^"]*"/g) || []).concat(src.match(/placeholder="\$\{t\("ex\. \d{4}[^"]*"\)\}"/g) || []);
    check(!ex.length, "D4: no date field of the builder has an example date as placeholder " + JSON.stringify(ex));
    const WANT = { fr: ["AAAA-MM-JJ", "AAAA, AAAA-MM ou AAAA-MM-JJ"], en: ["YYYY-MM-DD", "YYYY, YYYY-MM or YYYY-MM-DD"], de: ["JJJJ-MM-TT", "JJJJ, JJJJ-MM oder JJJJ-MM-TT"], es: ["AAAA-MM-DD", "AAAA, AAAA-MM o AAAA-MM-DD"], zh: ["YYYY-MM-DD", "YYYY、YYYY-MM 或 YYYY-MM-DD"], ja: ["YYYY-MM-DD", "YYYY、YYYY-MM または YYYY-MM-DD"] };
    for (const [l, [full, part]] of Object.entries(WANT)) {
      const p = await newPage("?nowelcome", l);
      await p.evaluate(() => { setMode("advanced"); go("identity"); const I = S.identities[S.defaultIdentity] || S.identities[newIdentity()]; I.name = "Inès Valmont"; renderIdentities(); memNew("moment"); psyNew("habit"); });
      await p.evaluate(() => { go("memories"); }); await p.waitForTimeout(300);
      const mph = await p.evaluate(() => (document.querySelector('[data-mw="date"]') || {}).placeholder || "");
      await p.evaluate(() => { go("psyche"); }); await p.waitForTimeout(300);
      const pph = await p.evaluate(() => [(document.querySelector('[data-ps="date"]') || {}).placeholder || "", (document.querySelector('[data-pu="date"]') || {}).placeholder || ""]);
      await p.evaluate(() => { go("rights"); }); await p.waitForTimeout(300);
      const rph = await p.evaluate(() => [document.getElementById("c_granted").placeholder, document.getElementById("c_expires").placeholder]);
      check(rph[0] === full && rph[1] === full && mph === part && pph[0] === part && pph[1] === part, `D4 ${l}: « Accordé le », « Expire le » show ${full}; the memory and psyche dates show ${part} ` + JSON.stringify([rph, mph, pph]));
      await p.context().close();
    }
  }

  if (want("P5")) {
    /* « Iris Vale »: « Base » typed 34 (an adult preset is written), « Jeune » and, for two, « Variante » « Mineur »; n explicit memories */
    const setupP5 = (p, nMinor, nMem) => p.evaluate(([nMinor, nMem]) => {
      setMode("advanced"); go("identity"); const I = S.identities[S.defaultIdentity] || S.identities[newIdentity()]; I.name = "Iris Vale"; renderIdentities();
      go("presets"); const P = S.presets; P.default.label = "Base"; ageTouched("default"); P.default.age_override = 34; delete P.default._ageless; P.default._ageBasis = "declared";
      memNew("moment"); const m0 = S.memories[Object.keys(S.memories).pop()]; m0.label = "Atelier"; m0.node.gist.fr = "Le premier atelier.";
      for (let i = 0; i < nMem; i++) { memNew("moment"); const m = S.memories[Object.keys(S.memories).pop()]; m.label = "Nuit " + (i + 1); m.node.gist.fr = "Une nuit."; m.node.when = { age: { value: 27 } }; m.node.who = [{ identity: "self", shown: true }]; m.age = 27; m.node.explicit = "intimate"; m.nudity = true; }
      const add = (id, label) => { P[id] = { label, slots: {}, rules: {} }; presetAgeChoose(id, "minor"); };
      add("young", "Jeune"); if (nMinor > 1) add("variant", "Variante");
      renderPresets(); }, [nMinor, nMem]);
    const W = {};
    for (const [nMinor, nMem, want_] of [[1, 1, "Preset « Jeune » (« Mineur ») : 1 souvenir ou nœud de psyché nu, intime, signalé ou à risque laissé hors de sa liste — rien de tel n'est écrit dans un preset « Mineur »."],
      [2, 1, "Presets « Jeune » et « Variante » (« Mineur ») : 1 souvenir ou nœud de psyché nu, intime, signalé ou à risque laissé hors de leur liste — rien de tel n'est écrit dans un preset « Mineur »."],
      [2, 3, "Presets « Jeune » et « Variante » (« Mineur ») : 3 souvenirs ou nœuds de psyché nus, intimes, signalés ou à risque laissés hors de leur liste — rien de tel n'est écrit dans un preset « Mineur »."]]) {
      const p = await newPage("?nowelcome"); await setupP5(p, nMinor, nMem);
      await p.evaluate(() => { go("build"); document.getElementById("btnBuild").click(); });
      const d = await waitDlg(p);
      const r = await p.evaluate(() => { const b = document.querySelector("#dlg.on .dbody"); const strip = x => x.replace(/[\u2068\u2069]/g, "");
        const lines = [...b.querySelectorAll(".bsum li")].map(li => strip(li.textContent));
        const order = [...b.querySelectorAll("[data-wdefault], .bsum li, [data-wbackstage]:not([hidden]), [data-wcontains]")].map(e => e.matches("[data-wdefault]") ? "boxes" : e.matches(".bsum li") ? (/Mineur/.test(e.textContent) ? "presets" : "other") : e.matches("[data-wbackstage]") ? "backstage" : "contains").filter(x => x !== "other");
        return { lines, order, text: strip(b.innerText) }; });
      const mine = r.lines.filter(l => /\(« Mineur »\)/.test(l));
      W[`${nMinor}-${nMem}`] = r.text;
      check(mine.length === 1 && mine[0] === want_, `P5 ${nMinor} « Mineur » preset(s), ${nMem} memory(ies): one line, number agreed — ${mine.join(" | ")}`);
      check(JSON.stringify(r.order) === JSON.stringify(["boxes", "presets", "contains"]) || JSON.stringify(r.order) === JSON.stringify(["boxes", "presets", "backstage", "contains"]), "P5: the order — boxes' sentence, presets' line, (en coulisses), « Le fichier contiendra » " + JSON.stringify(r.order));
      await p.evaluate(() => document.querySelector("#dlg.on .dx")?.click());
      await p.context().close();
    }
    if (process.env.P5_TEXT) fs.writeFileSync(process.env.P5_TEXT, JSON.stringify(W, null, 1));
    const p = await newPage("?nowelcome", "en");
    const tr = await p.evaluate(() => ["en", "de", "es", "zh", "ja"].map(l => { setLang(l); return [l, tp(YOUNG_LEFT_LINE, { p: "Kid", c: 1 }), tp(YOUNG_LEFT_LINES, { p: "« A » et « B »", c: 3 }), tp("« {p} »", { p: "A" })]; }));
    check(tr.every(([, a, b, q]) => a && b && q && !/souvenir|Mineur/.test(a + b)), "P5: the lines in five other languages " + JSON.stringify(tr));
    await p.context().close();
  }

  if (want("M7")) {
    const SETUP1 = fs.readFileSync(path.join(__dirname, "fixtures-fusion", "setup1.js"), "utf8");
    const PNG64 = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";
    const LINE4 = "Aucun preset écrit n'est « Adulte » : 4 souvenirs, images ou conversations nus, intimes ou explicites ne sont pas écrits. Pour les garder, déclarez un preset « Adulte ».";
    const zipList = f => spawnSync(process.env.PYTHON || "python3", ["-c", "import sys,zipfile;print('\\n'.join(zipfile.ZipFile(sys.argv[1]).namelist()))", f], { encoding: "utf8" }).stdout;
    const fileFacts = f => { const m = readM(f); const mv = Object.values(((m.elements || {}).memories || {}).variants || {}).map(v => v.label); const pv = ((m.elements || {}).psyche || {}).variants || {};
      const peau = Object.values(pv).find(v => v.label === "Peau"); const names = zipList(f);
      const v1 = spawnSync(process.env.PYTHON || "python3", ["-m", "cof_cli.cli", "validate", f], { encoding: "utf8", cwd: path.join(ROOT, "cli") }), v2 = REL_CLI ? spawnSync(process.env.PYTHON || "python3", ["-m", "cof_cli.cli", "validate", f], { encoding: "utf8", cwd: REL_CLI }) : { status: 0, stdout: "" };
      const out = (v1.stdout || "") + (v1.stderr || "");
      return { mem: mv, peau: peau ? { media: !!(peau.media || []).length, nudity: !!peau.nudity } : null, content: (m.tags || {}).content || [], chat: /chat-1\.md/.test(names), pics: (names.match(/\/a\.png/g) || []).length,
        ok: v1.status === 0 && v2.status === 0, minorWarn: /every preset is a minor/.test(out), backstageHidden: /(ev[0-9]+|val[0-9]+) is backstage/.test(out) ? (out.match(/elements\.\w+\.\w+ is backstage/g) || []) : [], err: out.split("\n").filter(l => /ERROR/.test(l)).slice(0, 3) }; };
    const left = F => !F.mem.some(l => /Nuit|Bain|Chat/.test(l)) && F.mem.includes("Ecole") && F.peau === null &&   /* review 6 R-B: the nude node is not written at all, text included */ !F.content.includes("nudity") && !F.content.includes("sexual") && !F.chat && F.pics === 0 && F.ok && !F.minorWarn;
    const kept = F => ["Nuit", "Bain", "Chat"].every(l => F.mem.includes(l)) && F.peau && F.peau.media && F.content.includes("nudity") && F.chat && F.ok;
    const setup = async (mode, extra) => { const p = await newPage("?nowelcome"); await p.evaluate(() => { setMode("advanced"); go("identity"); const I = S.identities[S.defaultIdentity] || S.identities[newIdentity()]; I.name = "Iris Vale"; renderIdentities(); });
      await p.evaluate(`(${SETUP1})(${JSON.stringify([PNG64, mode])})`);
      if (extra === "adult") await p.evaluate(() => { const P = S.presets; P.grown = { label: "Adulte", slots: {}, rules: {} }; ageTouched("grown"); P.grown.age_override = 34; P.grown._ageBasis = "declared"; delete P.grown._ageless; renderPresets(); });
      return p; };
    const runWin = async (p, act) => { await p.evaluate(() => { window.__dl.length = 0; }); await p.evaluate(act); let win = null; for (let i = 0; i < 4; i++) { const d = await waitDlg(p); if (!d) break;
        const r = await p.evaluate(() => { const li = document.querySelector('#dlg.on [data-witem="minoronly"]'); return { row: li ? { box: !!li.querySelector("[data-wkeep]"), hint: li.querySelector("[data-wstate]").textContent.replace(/^🔒 /, "") } : null, body: document.querySelector("#dlg.on .dbody").innerText }; });
        if (/Le fichier contiendra/.test(r.body)) win = r; await confirm(p); await p.waitForTimeout(300); if (!(await p.evaluate(() => !!document.querySelector("#dlg.on")))) break; }
      await settle(p); return win; };
    for (const mode of ["minor", "minor-noage"]) {
      for (const writer of ["cof", "part", "player", "simple"]) {
        const p = await setup(mode);
        let win = null, f = null;
        if (writer === "cof") win = await runWin(p, () => { go("build"); document.getElementById("btnBuild").click(); });
        else if (writer === "part") win = await runWin(p, () => { exportPresets(["default"], "X"); });
        else if (writer === "player") { await p.evaluate(() => { window.open = () => ({ close() {}, postMessage() {}, closed: false }); }); win = await runWin(p, () => { go("build"); document.getElementById("btnToPlayer").click(); });
          await p.evaluate(async () => { window.__dl.length = 0; try { const r = await buildBlob({ maxside: "0", fmt: "keep", loaded: "keep" }); window.__dl.push(r.blob); } catch (e) { window.__err = e.message; } }); }   /* the blob the player receives: the same buildBlob */
        else { await p.evaluate(() => { setMode("easy"); }); await p.waitForTimeout(400); win = await runWin(p, () => document.getElementById("e_build").click()); }
        f = await saveBlob(p, path.join(WORK, `m7-${mode}-${writer}.cof`)); const F = f ? fileFacts(f) : null;
        check(win && win.row && !win.row.box && win.row.hint === LINE4 && !/\(« Mineur »\) : [3-9] /.test(win.body) && !/(^|\n)[3-9] souvenirs ou nœuds de psyché gardés dans le fichier : en coulisses/.test(win.body), `M7 ${mode}, ${writer}: the window locks the row, one line « ${win && win.row ? win.row.hint : "?"} », no per-preset or backstage line for those four (« Rage » and « Trouble », dangerous and inappropriate, stay said as before)`);
        check(F && left(F) && !F.backstageHidden.some(x => /ev[234]\b|val2\b/.test(x)), `M7 ${mode}, ${writer}: nothing nude, intimate or explicit written (Nuit, Bain, Chat gone with the transcript and picture; Peau not written at all — review 6 R-B), tags.content ${F && F.content.join(",")}, both command lines validate, no « every preset is a minor » warning ` + JSON.stringify(F));
        await p.context().close();
      }
    }
    { const p = await setup("minor-noage", "adult");   /* (« minor » lists a memory lived at 10: every preset holding it reads « Mineur ») */ await runWin(p, () => { go("build"); document.getElementById("btnBuild").click(); });
      const F = fileFacts(await saveBlob(p, path.join(WORK, "m7-adult-cof.cof"))); check(kept(F), "M7: one « Adulte » preset added — everything written as before " + JSON.stringify(F));
      const w = await runWin(p, () => { exportPresets(["default"], "X"); }); const G = fileFacts(await saveBlob(p, path.join(WORK, "m7-adult-part-minor.cof")));
      check(left(G) && w && w.row && w.row.hint === LINE4, "M7: the « Mineur » preset exported alone from a character with an « Adulte » preset — left out, said " + JSON.stringify(G));
      await p.context().close(); }
    { /* a reopened file without any age and an explicit memory: built from the adult state, the preset's age removed */
      const p = await setup("minor-noage", "adult"); await p.evaluate(() => { delete S.presets.grown; presetAgeChoose("default", "adult"); renderPresets(); }); await runWin(p, () => { go("build"); document.getElementById("btnBuild").click(); });
      const src = await saveBlob(p, path.join(WORK, "m7-src.cof")); await p.context().close();
      const noage = path.join(WORK, "m7-noage.cof");
      spawnSync(process.env.PYTHON || "python3", ["-c", `import sys,zipfile,json
z=zipfile.ZipFile(sys.argv[1]);o=zipfile.ZipFile(sys.argv[2],"w",zipfile.ZIP_DEFLATED)
for n in z.namelist():
    d=z.read(n)
    if n=="manifest.json":
        m=json.loads(d)
        for p in m["presets"].values(): p.pop("age_override",None)
        d=json.dumps(m).encode()
    o.writestr(n,d)
o.close()`, src, noage]);
      const q = await newPage("?nowelcome"); await q.setInputFiles("#fileOpen", noage); await q.waitForFunction(() => S.loadedManifest, null, { timeout: 60000 }); await q.waitForTimeout(800);
      const had = await q.evaluate(() => Object.values(S.memories).map(m => m.label));
      await runWin(q, () => { setMode("advanced"); go("build"); document.getElementById("btnBuild").click(); }); const A = fileFacts(await saveBlob(q, path.join(WORK, "m7-noage-build.cof")));
      const still = await q.evaluate(() => Object.values(S.memories).map(m => m.label));
      await q.evaluate(() => { presetAgeChoose("default", "adult"); renderPresets(); }); await runWin(q, () => { go("build"); document.getElementById("btnBuild").click(); }); const B = fileFacts(await saveBlob(q, path.join(WORK, "m7-noage-adult.cof")));
      check(had.includes("Nuit") && left(A) && JSON.stringify(had) === JSON.stringify(still) && B.mem.includes("Nuit") && B.ok, "M7: a reopened file without any age — built: left out, the loaded data unchanged; « Adulte » chosen: written " + JSON.stringify({ had, A: A.mem, B: B.mem }));
      await q.context().close(); }
    /* the five other languages */
    { const p = await newPage("?nowelcome", "en"); const tr = await p.evaluate(() => ["en", "de", "es", "zh", "ja"].map(l => { setLang(l); return [l, minorOnlyLine(1), minorOnlyLine(4)]; }));
      check(tr.every(([, a, b]) => a && b && !/souvenir/.test(a + b) && /4/.test(b)), "M7: the line in five other languages " + JSON.stringify(tr)); await p.context().close(); }
  }

  if (want("F6")) {
    const PNG64 = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";
    const PRE = `const P=S.presets;go("presets");P.default.label="Base";const png=()=>new Blob([Uint8Array.from(atob(b64),c=>c.charCodeAt(0))],{type:"image/png"});
 const mem=(kind,label,age,extra,pic,nud)=>{memNew(kind);const vid=Object.keys(S.memories).pop();const m=S.memories[vid];m.label=label;m.node.gist.fr="TXT-"+label+".";if(age!=null){m.node.when={age:{value:age}};m.age=age;m.node.who=[{identity:"self",shown:true}]}Object.assign(m.node,extra||{});if(nud)m.nudity=true;if(pic){const pth="elements/memories/"+vid+"/a.png";S.memFiles.set(pth,png());m.media=[{id:"mm-"+vid,path:pth,mediaType:"image/png",age:age}]}return vid};
 const psy=(label,extra)=>{const vid=psyNew("value");const n=S.psyche[vid];n.label=label;n.node.gist={fr:"TXT-"+label+"."};Object.assign(n.node,extra||{});return vid};
 const typed=(pid,a)=>{ageTouched(pid);P[pid].age_override=a;delete P[pid]._ageless;P[pid]._ageBasis="declared"};`;
    const SC = {   /* the fifth review's scenarios (p2.js), and m-2 (b) without the reopening */
      "reverse": `presetAgeChoose("default","adult");const j=mem("moment","Journal",8,{visibility:"personal"},true);const x=mem("moment","Nuit",26,{explicit:"intimate"},false,true);psy("Calme");psy("Trouble",{risk:"inappropriate"});psy("Rage",{risk:"dangerous"});renderPresets();`,
      "reverse-own": `presetAgeChoose("default","adult");const j=mem("moment","Journal",8,{visibility:"personal"},true);const x=mem("moment","Nuit",26,{explicit:"intimate"},false,true);const c=psy("Calme"),t=psy("Trouble",{risk:"inappropriate"}),r=psy("Rage",{risk:"dangerous"});S.memPresets.default=[j,x];S.psyPresets.default=[c,t,r];renderPresets();`,
      "period": `typed("default",15);const ep=mem("period","Ete",null);S.memories[ep].node.when={start:{age:{value:10}},end:{age:{value:30}}};const a=mem("moment","Plage",12);const x=mem("moment","Nuit",26,{explicit:"intimate"},false,true);for(const v of [a,x])S.memories[v].node.links=[{type:"part-of",to:"memories/"+ep}];S.memPresets.default=[ep];P.grown={label:"Adulte",slots:{},rules:{}};typed("grown",34);renderPresets();`,
      "adult-own": `presetAgeChoose("default","adult");const e=mem("moment","Ecole",null);const x=mem("moment","Nuit",26,{explicit:"intimate"},false,true);const c=psy("Calme");psy("Trouble",{risk:"inappropriate"});psy("Rage",{risk:"dangerous"});S.memPresets.default=[e];S.psyPresets.default=[c];renderPresets();`,
    };
    const readWin = p => p.evaluate(() => { const b = document.querySelector("#dlg.on .dbody"); if (!b) return null; const strip = x => x.replace(/[⁨⁩]/g, "");
      const young = [...b.querySelectorAll("[data-wyoung]")].map(li => { const m = strip(li.textContent).match(/^Presets? (.*?) \(« Mineur »\) : (\d+) /); return m ? { names: [...m[1].matchAll(/« (.*?) »/g)].map(x => x[1]), n: +m[2] } : { bad: li.textContent }; });
      const bs = b.querySelector("[data-wbackstage]:not([hidden])"); const mo = b.querySelector('[data-witem="minoronly"]:not([hidden])');
      const avec = ((b.querySelector("[data-wcontains]") || {}).textContent || "").split("Avec :")[1] || "";
      return { young, backstage: bs ? +((bs.textContent.match(/^(\d+)/) || [])[1] || 0) : 0, minorOnly: mo ? +((mo.textContent.match(/(\d+) souvenir/) || [0, 1])[1]) : null, avecHidden: /souvenirs explicites/.test(avec),
        boxes: [...b.querySelectorAll("[data-wkeep]")].filter(c => !c.closest("[data-witem]").hidden).map(c => c.dataset.wkeep) }; });
    let nWin = 0;
    for (const [name, code] of Object.entries(SC)) for (const writer of ["cof", "part", "player"]) { if (process.env.F6_ONLY && !process.env.F6_ONLY.split(",").includes(name + ":" + writer)) continue;
      const p0 = await newPage("?nowelcome"); await p0.evaluate(() => { setMode("advanced"); go("identity"); const I = S.identities[S.defaultIdentity] || S.identities[newIdentity()]; I.name = "Iris Vale"; renderIdentities(); });
      await p0.evaluate(`((b64)=>{${PRE}${code}})(${JSON.stringify(PNG64)})`);
      const open_ = async p => { await p.evaluate(() => { window.__dl.length = 0; window.open = () => ({ close() {}, postMessage() {}, closed: false }); });
        await p.evaluate(w => { go("build"); if (w === "cof") document.getElementById("btnBuild").click(); else if (w === "player") document.getElementById("btnToPlayer").click(); else exportPresets(["default"], "X"); }, writer);
        for (let i = 0; i < 4; i++) { const d = await waitDlg(p); if (!d) return null; if (/Le fichier contiendra/.test(d.body)) return d; await confirm(p); await p.waitForTimeout(300); } return null; };
      if (!(await open_(p0))) { check(false, `F6 ${name}, ${writer}: no window`); await p0.context().close(); continue; }
      const boxes = (await readWin(p0)).boxes; await p0.evaluate(() => document.querySelector("#dlg.on .dx")?.click()); await p0.waitForTimeout(300);
      for (let mask = 0; mask < (1 << boxes.length); mask++) {
        await p0.evaluate(() => { const c = document.getElementById("b_mem_droppers"); if (c) c.checked = true; setPurge(false, false); });   /* Construire keeps the window's choices in the Build step: each combination starts from the same step */
        await open_(p0);
        await p0.evaluate(([bx, mask]) => { bx.forEach((id, i) => { const c = document.querySelector(`#dlg.on [data-wkeep="${id}"]`); const want = !!(mask & (1 << i)); if (c && c.checked !== want) { c.click(); } }); }, [boxes, mask]);
        await p0.waitForTimeout(200);
        const W = await readWin(p0); nWin++;
        if (!W) { check(false, `F6 ${name}, ${writer}, mask ${mask}: the window did not open (dialogs: ${p0.dialogs.slice(-2).join(" | ").slice(0, 300)})`); continue; }
        if (await p0.evaluate(() => { const b = document.querySelector('#dlg.on .dbtns button.primary[data-v="true"]'); return !b || b.disabled; })) {   /* refused in the window (an author's own list naming such an element): nothing written, said there */
          const said = await p0.evaluate(() => !!document.querySelector("#dlg.on [data-agegate]")); await p0.evaluate(() => document.querySelector("#dlg.on .dx")?.click()); await p0.waitForTimeout(300);
          check(said, `F6 ${name}, ${writer}, boxes ${boxes.map((b, i) => b + "=" + ((mask >> i) & 1)).join(",")}: refused in the window, said, nothing written`); continue; }
        await confirm(p0); await settle(p0);
        if (writer === "player") await p0.evaluate(async () => { window.__dl.length = 0; try { const r = await buildBlob({ maxside: "0", fmt: "keep", loaded: "keep" }); window.__dl.push(r.blob); } catch (e) { window.__err = e.message; } });
        const f = await saveBlob(p0, path.join(WORK, `f6-${name}-${writer}-${mask}.cof`));
        const F = f ? JSON.parse(spawnSync(process.env.PYTHON || "python3", [path.join(__dirname, "fixtures-fusion", "window_facts.py"), f, path.join(ROOT, "cli")], { encoding: "utf8" }).stdout || "{}") : null;
        await p0.evaluate(() => { if (typeof preWriteUndo === "function") try { preWriteUndo(S._preWrite); } catch (e) {} });
        if (!F || !F.presets) { check(false, `F6 ${name}, ${writer}, boxes ${JSON.stringify(boxes)}=${mask}: no file written`); continue; }
        const byLabel = Object.fromEntries(Object.values(F.presets).map(x => [x.label, x]));
        const said = {}; for (const y of W.young) for (const nm of y.names || []) said[nm] = y.n;
        const minors = Object.values(F.presets).filter(x => x.minor);
        const okYoung = minors.every(x => (said[x.label] || 0) === x.outside) && Object.keys(said).every(nm => byLabel[nm] && byLabel[nm].minor);
        const okMO = W.minorOnly === null ? !(minors.length === Object.keys(F.presets).length && !F.explicit && !F.intimate && W.minorOnly) : (minors.length === Object.keys(F.presets).length && !F.explicit && !F.intimate);
        const okBS = W.backstage === F.backstage, okAvec = W.avecHidden === (F.explicit || F.intimate);
        check(okYoung && okMO && okBS && okAvec && F.valid, `F6 ${name}, ${writer}, boxes ${boxes.map((b, i) => b + "=" + ((mask >> i) & 1)).join(",")}: the window's lines are the written file's ` + JSON.stringify({ W: { young: W.young, backstage: W.backstage, minorOnly: W.minorOnly, avec: W.avecHidden }, F }));
      }
      await p0.context().close();
    }
    console.log(`info F6: ${nWin} windows compared with their files`);
  }

  if (want("F4")) {
    const PNG64 = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";
    const R6 = require(path.join(__dirname, "fixtures-fusion", "review6_scenarios.js"));
    const SET = R6.H + `go("presets");P.default.label="Base";presetAgeChoose("default","adult");mem("moment","Journal",8,{visibility:"personal"},0);mem("moment","Atelier",25);mem("moment","Nuit",26,{explicit:"intimate"},false,true);mem("moment","Bain",27,{},1,true);psy("Calme");psy("Peau",{},4,true);psy("Trouble",{risk:"inappropriate"});psy("Rage",{risk:"dangerous"});renderPresets();return presetAgeState("default").cls`;
    const SEQS = { "intimate>personal": ["intimate", "personal"], "personal>intimate": ["personal", "intimate"], "intimate>personal>intimate": ["intimate", "personal", "intimate"], "personal>intimate>personal (unlocks)": ["personal", "intimate", "personal"], "intimate>personal>personal (unlocks)": ["intimate", "personal", "personal"] };
    for (const [name, seq] of Object.entries(SEQS)) for (const writer of ["cof", "part"]) {
      const p = await newPage("?nowelcome"); await p.evaluate(() => { setMode("advanced"); go("identity"); const I = S.identities[S.defaultIdentity] || S.identities[newIdentity()]; I.name = "Iris Vale"; renderIdentities(); });
      await p.evaluate(`((b64)=>{${SET}})(${JSON.stringify(PNG64)})`);
      await p.evaluate(w => { window.__dl.length = 0; go("build"); if (w === "cof") document.getElementById("btnBuild").click(); else exportPresets(["default"], "X"); }, writer);
      let d = null; for (let i = 0; i < 4; i++) { d = await waitDlg(p); if (!d || /Le fichier contiendra/.test(d.body)) break; await confirm(p); await p.waitForTimeout(300); }
      for (const id of seq) { await p.evaluate(id => { const c = document.querySelector(`#dlg.on [data-wkeep="${id}"]`); if (c) c.click(); }, id); await p.waitForTimeout(250); }
      const W = await p.evaluate(() => { const b = document.querySelector("#dlg.on .dbody"); const vis = e => !e.hidden && !e.closest("[hidden]"); const r = b.querySelector('[data-witem="minoronly"]'); const bs = b.querySelector("[data-wbackstage]");
        const avec = ((b.querySelector("[data-wcontains]") || {}).textContent || "").split("Avec :")[1] || "";
        return { row: r && vis(r) ? +((r.textContent.match(/(\d+) souvenir/) || [0, 1])[1]) : null, young: [...b.querySelectorAll("[data-wyoung]")].map(li => +((li.textContent.match(/\) : (\d+) /) || [])[1] || 0)), backstage: bs && vis(bs) ? +((bs.textContent.match(/^(\d+)/) || [])[1] || 0) : 0, avecHidden: /souvenirs explicites/.test(avec) }; });
      await confirm(p); await settle(p);
      const f = await saveBlob(p, path.join(WORK, `f4-${writer}-${Object.keys(SEQS).indexOf(name)}.cof`));
      const F = f ? JSON.parse(spawnSync(process.env.PYTHON || "python3", [path.join(__dirname, "fixtures-fusion", "window_facts.py"), f, path.join(ROOT, "cli")], { encoding: "utf8" }).stdout || "{}") : null;
      const labels = f ? (() => { const m = readM(f); return [].concat(...Object.values(m.elements || {}).map(e => Object.values(e.variants || {}).map(v => v.label))); })() : [];
      const minorP = F ? Object.values(F.presets).filter(x => x.minor) : [];
      const ok = F && F.valid && W.backstage === F.backstage && W.avecHidden === (F.explicit || F.intimate) && minorP.every(x => (W.young[0] || 0) === x.outside)
        && (W.row === null ? true : !labels.some(l => /^(Nuit|Bain|Peau)$/.test(l)) && W.row === 3);
      check(ok, `F4 ${name}, ${writer}: the window at confirmation is the file written ` + JSON.stringify({ W, F, labels }));
      await p.context().close();
    }
  }

  /* ---------- review 6: a driver for the reviewer's scenarios ---------- */
  const R6 = require(path.join(__dirname, "fixtures-fusion", "review6_scenarios.js"));
  const R6SETUP = fs.readFileSync(path.join(__dirname, "fixtures-fusion", "setup1.js"), "utf8");
  const R6PNG = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";
  const r6facts = f => JSON.parse(spawnSync(process.env.PYTHON || "python3", [path.join(__dirname, "fixtures-fusion", "file_facts.py"), f, path.join(ROOT, "cli")].concat(REL_CLI ? [REL_CLI] : []), { encoding: "utf8" }).stdout || "null");
  const r6setup = async (name, extra) => { const sc = R6[name]; const p = await newPage("?nowelcome");
    await p.evaluate(() => { setMode("advanced"); go("identity"); const I = S.identities[S.defaultIdentity] || S.identities[newIdentity()]; I.name = "Iris Vale"; renderIdentities(); });
    let ids = null; if (sc.mode) ids = await p.evaluate(`(${R6SETUP})(${JSON.stringify([R6PNG, sc.mode])})`);
    let x = null; if (sc.js) x = await p.evaluate(`(([b64,ids])=>{${sc.js}})(${JSON.stringify([R6PNG, ids])})`);
    if (extra) await p.evaluate(extra);
    await p.waitForTimeout(300); return { p, x: x || {} }; };
  /* owner's test of 23 Nov.: « shown ticked » is a chip drawn ✓ — neither red (ticked, never written) nor unticked — in the Presets step's libraries, all rows */
  const r6screen = p => p.evaluate(() => { const po = S._memPerOnly; S._memPerOnly = false; const out = Object.fromEntries(Object.keys(S.presets).map(pid => { const d = document.createElement("div");
    d.innerHTML = (memAllOf(ownerP(pid)).length ? memSubChips(pid, memRowsOffered(pid).map(r => r.key)) : "") + (psyAllOf(ownerP(pid)).length ? psySubChips(pid, psyAllOf(ownerP(pid))) : "");
    const shownM = [...d.querySelectorAll("[data-mrow]")].filter(b => b.dataset.state === "def" && !b.dataset.mslot.startsWith("~")).map(b => b.dataset.mslot).sort(), shownP = [...d.querySelectorAll("[data-prow]")].filter(b => b.dataset.state === "def").map(b => b.dataset.prow).sort();
    const E = [...new Set(memExpand(memPresetList(pid).list, lifeAge(pid), pid))].sort(), Y = [...psyPresetList(pid).list].sort();
    return [pid, { label: S.presets[pid].label || pid, memories: memPresetList(pid).list.map(v => S.memories[v].label), psyche: psyPresetList(pid).list.map(v => S.psyche[v].label), shownSame: shownM.join() === E.join() && shownP.join() === Y.join(), shown: [shownM, E, shownP, Y] }]; }));
    S._memPerOnly = po; return out; });
  const r6write = async (p, act, pids, onWin) => { await p.evaluate(() => { window.__dl.length = 0; window.open = () => ({ close() {}, postMessage() {}, closed: false }); }); p.dialogs.length = 0;
    await p.evaluate(([a, pids]) => { if (a === "simple") { setMode("easy"); document.getElementById("e_build").click(); return; } go("build"); if (a === "build") document.getElementById("btnBuild").click(); else if (a === "player") document.getElementById("btnToPlayer").click(); else if (a === "png") document.getElementById("btnExportPng").click(); else if (a === "soul") document.getElementById("btnExportSoul").click(); else { exportPresets(pids, "X"); } }, [act, pids || ["default"]]);
    const wins = []; let refused = null;
    for (let i = 0; i < 6; i++) { const d = await waitDlg(p); if (!d) break; if (onWin) await onWin(p, wins.length); await p.waitForTimeout(150);
      wins.push(await p.evaluate(() => { const b = document.querySelector("#dlg.on .dbody"); const vis = e => !e.hidden && !e.closest("[hidden]"); const r = b.querySelector('[data-witem="minoronly"]');
        return { text: b.innerText, row: r && vis(r) ? r.textContent.replace(/\s+/g, " ").trim() : null, boxes: [...b.querySelectorAll("[data-wkeep]")].filter(vis).map(c => c.dataset.wkeep), def: (() => { const x = b.querySelector("[data-wdefault]"); return x && vis(x) ? x.textContent : null; })() }; }));
      if (await p.evaluate(() => { const b = document.querySelector('#dlg.on .dbtns button.primary[data-v="true"]'); return !b || b.disabled; })) { refused = "window"; await p.evaluate(() => document.querySelector("#dlg.on .dx")?.click()); break; }
      await confirm(p); await p.waitForTimeout(300); if (!(await p.evaluate(() => !!document.querySelector("#dlg.on")))) break; }
    await settle(p);
    if (act === "player" && !refused) await p.evaluate(async () => { window.__dl.length = 0; try { const r = await buildBlob({ maxside: "0", fmt: "keep", loaded: "keep" }); window.__dl.push(r.blob); } catch (e) { window.__err = e.message; } });
    const f = refused ? null : await saveBlob(p, path.join(WORK, `r6-${Date.now()}-${Math.random().toString(36).slice(2, 6)}.cof`));
    return { wins, refused, file: f, F: f ? r6facts(f) : null, dialogs: p.dialogs.slice(), log: await p.evaluate(() => [(document.getElementById("buildLog") || {}).textContent || "", (document.getElementById("e_log") || {}).innerText || ""].join(" | ")) }; };
  const r6valid = F => F && F.val && Object.values(F.val).every(v => v.code === 0);

  if (want("RB")) {
    { const { p } = await r6setup("variant"); const r = await r6write(p, "build");
      check(r.F && !(r.F.all.appearance || []).some(l => /NuOutfit|DeriveNu|Intime/.test(l)) && !Object.keys(r.F.derives).length && r6valid(r.F), "RB variant (all « Mineur »): the nude variant, the intimate one and the variant derived from the nude one are not written; both command lines validate " + JSON.stringify(r.F && [r.F.all, r.F.derives, r.F.val]));
      await p.context().close(); }
    { const { p } = await r6setup("derivAdult"); const r = await r6write(p, "build", null, async p => { await p.evaluate(() => { const c = document.querySelector('#dlg.on [data-wkeep="intimate"]'); if (c && c.checked) c.click(); }); });
      check(r.F && !(r.F.all.appearance || []).some(l => /NuOutfit|DeriveNu/.test(l)) && r6valid(r.F), "RB derivAdult, « tout public »: the variant derived from the nude one leaves with it; both command lines validate " + JSON.stringify(r.F && [r.F.all, r.F.val]));
      await p.context().close(); }
    for (const sc of ["base", "noage"]) { const { p } = await r6setup(sc); const r = await r6write(p, "build");
      const all = r.F ? [].concat(...Object.values(r.F.all)) : [];
      check(r.F && !all.some(l => /^(Nuit|Bain|Chat|Peau)$/.test(l)) && !JSON.stringify(r.F.presets).includes("Peau") && r6valid(r.F), `RB ${sc}: Nuit, Bain, Chat and the nude node Peau are not written at all (Peau's text neither), no list holds them; both command lines validate ` + JSON.stringify(r.F && [r.F.all, r.F.presets]));
      check(r.wins[0] && /4 souvenirs, images ou conversations nus, intimes ou explicites ne sont pas écrits/.test(r.wins[0].row || ""), `RB ${sc}: the window counts the four whole elements « ${r.wins[0] && r.wins[0].row} »`);
      await p.context().close(); }
    { const { p } = await r6setup("psypicMinor"); const r = await r6write(p, "build");
      const all = r.F ? [].concat(...Object.values(r.F.all)) : [];
      check(!r.F ? true : !all.includes("Reve") && !all.includes("NuOutfit"), "RB psypicMinor: the node « Reve » carries the nude variant's picture — such content, never written for a character with no adult preset " + JSON.stringify(r.F ? r.F.all : r.dialogs));
      await p.context().close(); }
  }

  if (want("RA")) {
    const B = /^(BeaNuit|BeaBain|BeaPeau|BeaIntime)$/;
    for (const act of ["build", "player", "part"]) {
      const { p, x } = await r6setup("twochar"); const r = await r6write(p, act, act === "part" ? [x.k] : null);
      const all = r.F ? [].concat(...Object.values(r.F.all)) : [], win = r.wins.find(w => /Le fichier contiendra/.test(w.text)) || {};
      if (act === "part") check(r.F && !all.some(l => B.test(l)) && r6valid(r.F) && /🔒 Aucun preset écrit n'est « Adulte » : 4 souvenirs/.test(win.row || ""), `RA twochar, « Exporter le .cof » of B alone: none of B's such content, the row « ${win.row} », both command lines validate ` + JSON.stringify(r.F && r.F.all));
      else check(r.F && ["Nuit", "Bain", "Peau"].every(l => all.includes(l)) && !all.some(l => B.test(l)) && (r.F.content || []).includes("nudity") && r6valid(r.F) && /🔒 Bea Lund : aucun preset écrit n'est « Adulte » — 4 souvenirs, images ou conversations nus, intimes ou explicites ne sont pas écrits\./.test(win.row || "") && win.boxes.includes("intimate") && /Déclinaisons intimes ou nues, souvenirs explicites — 0 déclinaison, 2 souvenirs/.test(win.text), `RA twochar, ${act} (A's box counts A's content only): A's content written as before (Nuit, Bain, Peau; tags nudity), none of B's; the row names B « ${win.row} »; A's box still there ${JSON.stringify(win.boxes)}; both command lines validate ` + JSON.stringify(r.F && [r.F.all, r.F.content]));
      await p.context().close(); }
    const p = await newPage("?nowelcome", "en"); const tr = await p.evaluate(() => ["en", "de", "es", "zh", "ja"].map(l => { setLang(l); return [l, t(MINOR_ONLY_NAMED_1), t(MINOR_ONLY_NAMED)]; }));
    check(tr.every(([, a, b]) => a && b && !/souvenir/.test(a + b) && /\{c\}/.test(a) && /\{n\}/.test(b)), "RA: the named line in five other languages " + JSON.stringify(tr)); await p.context().close();
  }

  if (want("RC")) {
    const MSG = /^psyche\.val1 \(« ⁨?Reve⁩? »\) utilise une image qui montre de la nudité ou du contenu intime \(la même que appearance\.a1 \(« ⁨?NuOutfit⁩? »\)\) — marquez-le « nudité », ou utilisez une autre image\.$/;
    for (const [sc, extra, tag] of [["psypicMinorT", null, "images kept"], ["psypicMixT", null, "images kept"], ["psypicMixT", `$("#b_imgfmt").value="jpeg";$("#b_maxside").value="1024";`, "JPEG 1024 px"], ["psypicMix", null, "images kept"]]) {
      const { p, x } = await r6setup(sc, extra);
      await p.evaluate(() => imgProbeWait());
      const errs = await p.evaluate(() => runChecks().filter(i => i.sev === "error").map(i => i.code + " " + i.msg));
      const r = await r6write(p, "build");
      check(errs.some(e => /^pic-nude-unmarked /.test(e) && MSG.test(e.slice(18))) && !r.file && r.dialogs.some(d => /Reve/.test(d)), `RC ${sc} (${tag}): the Checks' error names the node and the variant, nothing is written ` + JSON.stringify([errs.slice(0, 3), r.dialogs.slice(0, 1).map(d => d.slice(0, 200))]));
      await p.evaluate(() => { const v = Object.keys(S.psyche).find(k => S.psyche[k].label === "Reve"); S.psyche[v].nudity = true; });
      const errs2 = await p.evaluate(() => runChecks().filter(i => i.sev === "error").map(i => i.code + " " + i.msg));
      const r2 = errs2.length ? null : await r6write(p, sc === "psypicMinorT" ? "build" : "build");
      check(!errs2.some(e => /pic-nude-unmarked/.test(e)) && (errs2.length ? true : (r2.F && r6valid(r2.F))), `RC ${sc} (${tag}): marked « nudité », the error goes; written, both command lines validate ` + JSON.stringify([errs2.slice(0, 2), r2 && r2.F && r2.F.val]));
      await p.context().close(); }
    { const { p, x } = await r6setup("twochar", `{const k=Object.keys(S.presets).find(k=>S.presets[k].label==="Bea");const iv=Object.entries(S.elements.appearance.variants).find(([v,o])=>o.label==="BeaIntime")[0];S.presets[k].slots={appearance:[iv]};renderPresets();}`);
      const errs = await p.evaluate(() => runChecks().filter(i => i.sev === "error").map(i => i.msg));
      check(errs.some(e => /^Preset preset2 : déclinaison intime appearance\.a\d+ dans un preset de moins de 18 ans \(âge 10\) — interdit\.$/.test(e)), "RC m-5: B's intimate variant listed in B's « Mineur » preset — the Checks say it first " + JSON.stringify(errs.slice(0, 3)));
      await p.context().close(); }
    const p = await newPage("?nowelcome", "en"); const tr = await p.evaluate(() => ["en", "de", "es", "zh", "ja"].map(l => { setLang(l); return [l, t("{e} utilise une image qui montre de la nudité ou du contenu intime (la même que {w}) — marquez-le « nudité », ou utilisez une autre image.")]; }));
    check(tr.every(([, a]) => a && !/utilise/.test(a) && /\{e\}/.test(a) && /\{w\}/.test(a)), "RC: the error in five other languages " + JSON.stringify(tr)); await p.context().close();
  }

  if (want("C1")) {
    for (const act of ["png", "soul"]) {
      const { p } = await r6setup("base"); const r = await r6write(p, act);
      const got = await p.evaluate(async () => { const o = []; for (const b of window.__dl) { if (/zip/.test(b.type) && b.type !== "application/zip") continue; const u = new Uint8Array(await b.arrayBuffer()); let s = ""; for (let i = 0; i < u.length; i++) s += String.fromCharCode(u[i]); let dec = s; for (const m of s.matchAll(/tEXt(?:chara|ccv3)\0([A-Za-z0-9+\/=]+)/g)) { try { dec += decodeURIComponent(escape(atob(m[1]))); } catch (e) {} } o.push({ type: b.type, size: b.size, txt: [...new Set(dec.match(/TXT-\w+/g) || [])] }); }   /* the card's text lives base64-encoded in its tEXt chunks */ return o; });
      const card = got.filter(g => act === "png" ? /image\/png/.test(g.type) && g.size > 200 : /zip|markdown|text/.test(g.type));
      const txt = [].concat(...card.map(g => g.txt));
      check(card.length && txt.includes("TXT-Calme") && !txt.some(x => /TXT-(Nuit|Bain|Chat|Peau)/.test(x)) && !r.dialogs.some(d => /Rien n'a été écrit/.test(d)), `C1 ${act}: written for a character with no adult preset, nothing intimate inside ` + JSON.stringify([got.map(g => g.type + " " + g.size + " " + g.txt.join(",")), r.dialogs.map(d => d.slice(0, 160))]));
      await p.context().close(); }
  }

  if (want("MX")) {
    { const { p, x } = await r6setup("extpart"); const r = await r6write(p, "part", [x.k]); const w = r.wins.find(w => /Le fichier contiendra/.test(w.text)) || {};
      check(w.row && !w.boxes.length && w.def === null, "MX m-1: only the locked row, no box — no sentence about boxes " + JSON.stringify([w.boxes, w.def])); await p.context().close(); }
    { const { p, x } = await r6setup("cite"); const r = await r6write(p, "part", [x.k]); const w = r.wins.find(w => /Le fichier contiendra/.test(w.text)) || {};
      check(w.row && !/cités? par un souvenir gardé/.test(w.text) && /(^|\n)1 élément gardé parce qu'un souvenir gardé le cite\.($|\n)/.test(w.text) && r.F && r6valid(r.F), "MX m-2: one fact once (no cited-element line beside the locked row), « … le cite » for one; written and valid " + JSON.stringify(w.text && w.text.slice(0, 900))); await p.context().close(); }
    { const { p } = await r6setup("base"); const r = await r6write(p, "build"); const w = r.wins.find(w => /Le fichier contiendra/.test(w.text)) || {};
      check(/Preset « ⁨?Base⁩? » \(« Mineur »\) : 2 nœuds de psyché à risque laissés hors de sa liste — rien de tel n'est écrit dans un preset « Mineur »\./.test(w.text || ""), "MX m-3: two nodes only « à risque » — the line names that kind " + JSON.stringify((w.text || "").match(/Preset[^\n]*/))); await p.context().close(); }
    const p = await newPage("?nowelcome", "en"); const tr = await p.evaluate(() => ["en", "de", "es", "zh", "ja"].map(l => { setLang(l); return [l, t(PART_KEPT_LINE_1), tp(YOUNG_RISK_LINE, { p: "A", c: 2 }), tp(YOUNG_RISK_LINES, { p: "A, B", c: 1 })]; }));
    check(tr.every(([, a, b, c]) => a && b && c && !/élément|nœud/.test(a + b + c)), "MX: the new lines in five other languages " + JSON.stringify(tr)); await p.context().close();
  }

  if (want("NW")) {
    const lead = p => p.evaluate(() => (document.querySelector("#dlg.on [data-nudlead]") || {}).textContent || "");
    { const { p } = await r6setup("psypicAdult"); await p.evaluate(() => { memNew("moment"); const v = Object.keys(S.memories).pop(); S.memories[v].label = "Nage"; S.memories[v].node.gist = { fr: "Un bain de mer." }; go("memories"); });
      await p.waitForTimeout(500);
      await p.evaluate(() => { const r = [...document.querySelectorAll('input[type=radio][data-mk="explicit"]')].find(x => x.value); if (r) { r.checked = true; r.dispatchEvent(new Event("change", { bubbles: true })); } });
      await waitDlg(p); const m = await lead(p); await p.evaluate(() => document.querySelector("#dlg.on .dx")?.click()); await p.waitForTimeout(300);
      await p.evaluate(() => { go("psyche"); }); await p.waitForTimeout(500);
      await p.evaluate(() => { const c = document.querySelector('[data-pim="nudity"]'); if (c) { c.checked = true; c.dispatchEvent(new Event("change", { bubbles: true })); } });
      await waitDlg(p); const y = await lead(p); await p.evaluate(() => document.querySelector("#dlg.on .dx")?.click()); await p.waitForTimeout(300);
      const after = await p.evaluate(() => { const v = Object.keys(S.psyche).find(k => S.psyche[k].label === "Reve"); return S.psyche[v].nudity === true; });
      check(/^Ce souvenir montre de la nudité sans parties génitales visibles/.test(m) && /^L'image de ce nœud de psyché montre de la nudité sans parties génitales visibles/.test(y) && !after, "NW: the window names the memory and the node's picture; cancelled, nothing marked " + JSON.stringify([m.slice(0, 60), y.slice(0, 70), after]));
      await p.context().close(); }
    const p = await newPage("?nowelcome", "en"); const tr = await p.evaluate(() => ["en", "de", "es", "zh", "ja"].map(l => { setLang(l); return [l, t("Ce souvenir montre de la nudité sans parties génitales visibles (poitrine, fesses…). Ce qui compte comme nudité varie selon les pays : vous en êtes responsable."), t("L'image de ce nœud de psyché montre de la nudité sans parties génitales visibles (poitrine, fesses…). Ce qui compte comme nudité varie selon les pays : vous en êtes responsable.")]; }));
    check(tr.every(([, a, b]) => a && b && !/souvenir|nœud/.test(a + b)), "NW: five other languages " + JSON.stringify(tr)); await p.context().close();
  }

  if (want("EX")) {
    const files = fs.readdirSync(path.join(ROOT, "spec", "examples")).filter(d => /^\d\d-/.test(d)).map(d => ["ex " + d, pack(d, path.join(WORK, "ex-" + d + ".cof"))])
      .concat(fs.readdirSync(path.join(ROOT, "viewer", "samples")).filter(f => f.endsWith(".cof")).map(f => ["sample " + f, path.join(ROOT, "viewer", "samples", f)]));
    const els = f => { const m = readM(f); return Object.entries(m.elements || {}).flatMap(([c, e]) => Object.keys(e.variants || {}).map(v => c + "." + v)).sort(); };
    for (const [name, file] of files) {
      const p = await newPage("?nowelcome"); await p.setInputFiles("#fileOpen", file); await p.waitForFunction(() => S.loadedManifest, null, { timeout: 90000 }); await p.waitForTimeout(800);
      const r = await r6write(p, "build"); const a = els(file), b = r.file ? els(r.file) : [];
      const lost = a.filter(x => !b.includes(x));
      check(r.file && !lost.length, `EX ${name}: rebuilt by Construire, no element lost (${a.length} elements)` + (lost.length ? " — lost " + lost.join(", ") : "") + (r.file ? "" : " — not written " + JSON.stringify(r.dialogs.slice(0, 1))));
      await p.context().close(); }
  }

  if (want("L6")) {
    for (const [sc, act, pids] of [["base", "build"], ["noage", "build"], ["mixall", "build"], ["extpart", "build"], ["twochar", "build"], ["adultA", "build"], ["mixpart", "part"], ["extpart", "part"]]) {
      const { p, x } = await r6setup(sc); const scr = await r6screen(p); const r = await r6write(p, act, act === "part" ? (x.pids || ["default"]) : null);
      const bad = []; if (r.F) for (const [pid, w] of Object.entries(r.F.presets)) { const s_ = scr[pid]; if (!s_) continue; for (const c of ["memories", "psyche"]) { const a = JSON.stringify([...(s_[c] || [])].sort()), b = JSON.stringify([...((w.slots || {})[c] || [])].sort()); if (a !== b && !(b === "[]" && !(w.slots || {})[c] && a === "[]")) bad.push([pid, c, s_[c], (w.slots || {})[c]]); } }
      const notShown = Object.entries(scr).filter(([, x]) => !x.shownSame).map(([pid, x]) => [pid, x.shown]);
      check(r.F && !bad.length && !notShown.length, `L6 ${sc}, ${act}: every written preset lists what the Presets step shows ticked (✓, neither red nor unticked) ` + JSON.stringify(r.F ? (bad.length ? bad : notShown) : r.dialogs));
      await p.context().close(); }
  }

  check(!errors.length, "no page error " + errors.slice(0, 3).join(" | "));
  await browser.close(); server.close();
  console.log(`${nOk} ok, ${nFail} failed`); process.exit(ok ? 0 : 1);
})().catch(e => { console.error(e); process.exit(1); });
