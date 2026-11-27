#!/usr/bin/env node
/* Owner's test of 23 Nov. 2026 (cards B5 and B6), Presets step: a ticked memory or psyche node that a « Mineur » preset never writes is
   no longer shown unticked without a word. It keeps a red state (🚫, tooltip « Coché, mais jamais écrit dans un preset « Mineur ». »),
   one generic red line with a count says it under the « Adulte | Mineur » control, with a button « Les décocher »; a click on a red item
   unticks it; another click elsewhere keeps it; back to « Adulte » it is an ordinary ticked one. A period shows how many of its moments
   are red. What is written does not change. The case of card B5 (« Mineur » without an age, ticked memories that carry an adult age): the
   memories are orange with a sign, one orange line with a count (the single case keeps its named line), the same button, and the Checks
   name at most three then « et {n} autres ». The lines that ask the author to do something are in the page's warning colour.
     A one red memory (singular line, the window before writing says the same count, kept by another click, Adulte again, click unticks)
     B 40 memories: 12 red (2 inside a period), 5 orange — the two lines, the period's count, the Checks' three names, « Les décocher »
     C card B5: one memory with an adult age — the named line, orange, its button
     D one red psyche node
     L the new strings in en, de, es, zh, ja
   Usage: node tests/builder/presets_colors_test.js [repo-root]. Exit code 1 on any failure. */
const fs = require("fs"), path = require("path"), http = require("http");
const { chromium } = require("playwright");
const ROOT = path.resolve(process.argv[2] || path.join(__dirname, "..", ".."));
let ok = true, nOk = 0, nFail = 0;
const check = (cond, msg) => { console.log((cond ? "ok   " : "FAIL ") + msg); if (cond) nOk++; else nFail++; ok = ok && !!cond; };
const mime = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".json": "application/json", ".svg": "image/svg+xml", ".png": "image/png" };
const server = http.createServer((q, s) => { let f = path.join(ROOT, decodeURIComponent(q.url.split("?")[0])); if (!f.startsWith(ROOT)) { s.writeHead(403); return s.end(); } try { if (fs.statSync(f).isDirectory()) f = path.join(f, "index.html"); const b = fs.readFileSync(f); s.writeHead(200, { "content-type": mime[path.extname(f)] || "application/octet-stream" }); s.end(b); } catch (e) { s.writeHead(404); s.end(); } });

const RED1 = "1 souvenir coché nu, intime, explicite ou signalé ne peut pas être rattaché à un preset « Mineur » : affiché en rouge, il n'y est pas écrit.";
const RED12 = "12 souvenirs cochés nus, intimes, explicites ou signalés ne peuvent pas être rattachés à un preset « Mineur » : affichés en rouge, ils n'y sont pas écrits.";
const REDPSY1 = "1 nœud de psyché coché nu ou à risque ne peut pas être rattaché à un preset « Mineur » : affiché en rouge, il n'y est pas écrit.";
const OR5 = "5 souvenirs cochés portent un âge supérieur à celui du preset : affichés en orange. Choisissez « Adulte » si c'est le cas, saisissez l'âge du preset, ou décochez-les.";
const TIP = "Coché, mais jamais écrit dans un preset « Mineur ».";
const WARN1 = "Preset « ⁨Base⁩ » (« Mineur ») : 1 souvenir ou nœud de psyché coché n'est pas écrit dans ce preset (nu, intime, explicite, signalé ou à risque). Décochez-le à l'étape Presets (« Les décocher ») pour ne plus voir cet avertissement.";
const { spawnSync } = require("child_process"); const os = require("os");
const VAL = (f, dir) => { const r = spawnSync(process.env.PYTHON || "python3", ["-m", "cof_cli.cli", "validate", f], { encoding: "utf8", cwd: dir }); return (r.stdout || "") + (r.stderr || ""); };
const MAN = f => JSON.parse(spawnSync("python3", ["-c", "import sys,zipfile;sys.stdout.write(zipfile.ZipFile(sys.argv[1]).read('manifest.json').decode())", f], { encoding: "utf8" }).stdout);
const WORK = fs.mkdtempSync(path.join(os.tmpdir(), "cof-pc-")), REL_CLI = process.env.COF_REL_CLI || "";
/* page helpers: H is evaluated before each scenario */
const H = `const mem=(label,o)=>{memNew(o&&o.period?"period":"moment");const vid=Object.keys(S.memories).pop();const m=S.memories[vid];m.label=label;m.node.gist.fr="TXT-"+label+".";o=o||{};if(o.age){m.node.when={age:{value:o.age}};m.age=o.age}if(o.nude)m.nudity=true;if(o.in)m.node.links=[{type:"part-of",to:"memories/"+o.in}];return vid};
  const base=async()=>{setMode("advanced");S.identities[S.defaultIdentity].name="Inès Morel";S.presets.default.label="Base";await presetAgeChoose("default","adult")};`;

(async () => {
  await new Promise(r => server.listen(0, r)); const BASE = `http://localhost:${server.address().port}/`;
  const browser = await chromium.launch(); const errors = [];
  const page = async () => { const ctx = await browser.newContext({ viewport: { width: 1400, height: 900 }, colorScheme: "dark" }); await ctx.route(/^https?:\/\/(?!localhost)/, rt => rt.abort());
    const p = await ctx.newPage(); p.on("pageerror", e => errors.push(e.message)); p.on("dialog", d => d.accept().catch(() => {}));
    await p.addInitScript(() => { window.__dl = []; const oc = URL.createObjectURL.bind(URL); URL.createObjectURL = b => { window.__dl.push(b); return oc(b); }; HTMLAnchorElement.prototype.click = function () {}; });
    await p.goto(BASE + "builder/?lang=fr&nowelcome"); await p.waitForFunction(() => typeof presetAgeChoose === "function" && S.presets && S.presets.default); await p.waitForTimeout(400); return p; };
  const show = p => p.evaluate(() => { go("presets"); S._fold = S._fold || {}; S._fold["pf:default:memories"] = false; S._fold["pf:default:psyche"] = false; S._memPerOnly = false; renderPresets(); });
  /* every row of the two libraries, all pages (the page shows them by pages of a few dozen): the same chips the card draws */
  const chips = p => p.evaluate(() => { const d = document.createElement("div"); d.innerHTML = memSubChips("default", memRowsOffered("default").map(r => r.key)) + psySubChips("default", Object.keys(S.psyche)); document.querySelector("#presetList .variant[data-pid=default]").appendChild(d); d.hidden = false;
    const out = Object.fromEntries([...d.querySelectorAll("[data-mrow], [data-prow]")].map(b => {
    const v = b.dataset.prow || b.dataset.mslot; const lab = (S.memories[v] || S.psyche[v] || {}).label || v;
    return [lab, { state: b.dataset.state, dis: b.disabled, title: b.title, st: b.querySelector(".st").textContent, warn: b.hasAttribute("data-agewarn"), redn: +(b.querySelector("[data-redn]") || { dataset: {} }).dataset.redn || 0, orn: +(b.querySelector("[data-orn]") || { dataset: {} }).dataset.orn || 0, color: getComputedStyle(b).color, deco: getComputedStyle(b).textDecorationLine, key: b.dataset.mslot || b.dataset.prow }]; })); d.remove(); return out; });
  const lines = p => p.evaluate(() => { const box = document.querySelector('#presetList .variant[data-pid="default"] [data-agelines]'); const css = n => getComputedStyle(document.body).getPropertyValue(n).trim();
    const rgb = c => { const d = document.createElement("i"); d.style.color = c; document.body.appendChild(d); const r = getComputedStyle(d).color; d.remove(); return r; };
    return { lines: [...box.querySelectorAll("p")].map(x => ({ k: [...x.attributes].map(a => a.name).find(n => n.startsWith("data-age") || n === "data-nhyoung"), text: x.textContent, color: getComputedStyle(x).color, before: getComputedStyle(x, "::before").content })),
      btns: [...box.querySelectorAll("[data-ageuntick]")].map(b => ({ kind: b.dataset.ageuntick, text: b.textContent })), warn: rgb(css("--warn")), err: rgb(css("--err")) }; });
  const click = async (p, sel) => { await p.click(sel); await p.waitForTimeout(150); };
  const chipSel = (lab) => `#presetList .variant[data-pid="default"] button.tri[title]:has-text("${lab}")`;

  /* ---- A: one red memory ---- */
  {
    const p = await page();
    await p.evaluate(async H => { await eval(`(async()=>{${H};await base();mem("Café du port");mem("Plage",{nude:true});mem("Gare de nuit")})()`); }, H);
    await p.evaluate(() => presetAgeChoose("default", "minor")); await show(p);
    let c = await chips(p), L = await lines(p);
    check(c["Plage"] && c["Plage"].state === "red" && !c["Plage"].dis && c["Plage"].title === TIP && c["Plage"].st === "🚫" && c["Plage"].color === L.err && c["Plage"].deco === "none", "A « Mineur »: the nude memory ticked by the author is red (🚫, its tooltip, clickable), its title not struck through (owner, 24 Nov.), not shown unticked " + JSON.stringify(c["Plage"]));
    const red = L.lines.find(l => l.k === "data-agered");
    check(red && red.text === RED1 && red.color === L.err && /🚫/.test(red.before) && L.btns.some(b => b.kind === "red" && b.text === "Les décocher"), "A one red line under the control, singular, red with its sign, and « Les décocher » " + JSON.stringify(L));
    const w = await p.evaluate(() => ({ written: memPresetList("default").list.map(v => S.memories[v].label), raw: memPresetList("default", true).list.map(v => S.memories[v].label) }));
    check(!w.written.includes("Plage") && w.raw.includes("Plage"), "A what is written does not change: never listed in this preset (the author's tick is kept) " + JSON.stringify(w));
    /* the window before writing says the same count */
    await p.evaluate(() => { go("build"); document.getElementById("btnBuild").click(); }); await p.waitForSelector("#dlg.on", { timeout: 15000 }); await p.waitForTimeout(300);
    const win = await p.evaluate(() => document.querySelector("#dlg.on").innerText);
    const m = /Preset « .Base. » \(« Mineur »\) : (\d+) souvenir|Aucun preset écrit n'est « Adulte » : (\d+) souvenir/.exec(win);   /* one character: the window says it once (review 6 m-2) */
    check(m && (m[1] || m[2]) === "1", "A the window before writing counts the same: 1 (« " + (m ? m[0] : win.slice(0, 300)) + " »)");
    await p.evaluate(() => { const b = document.querySelector("#dlg.on .dbtns button"); b && b.click(); }); await p.waitForTimeout(200);
    await show(p);
    await click(p, chipSel("Gare de nuit")); c = await chips(p);
    const yl = await p.evaluate(() => { const C = runChecks(); return { err: C.filter(i => i.sev === "error").map(i => i.msg), warn: C.filter(i => i.code === "young-left-out").map(i => i.sev + " " + i.msg) }; });
    check(c["Gare de nuit"].state === "none" && c["Plage"].state === "red" && !yl.err.length && yl.warn.length === 1 && yl.warn[0] === "major " + WARN1, "A a click on another memory keeps the red one (it was dropped silently); its own list now names it: one grouped warning, no error (review 7 F-A) " + JSON.stringify(yl));
    await p.evaluate(() => presetAgeChoose("default", "adult")); await show(p); c = await chips(p); L = await lines(p);
    check(c["Plage"].state === "def" && !L.lines.some(l => l.k === "data-agered"), "A back to « Adulte »: an ordinary ticked memory, no red line " + JSON.stringify(c["Plage"]));
    await p.evaluate(() => presetAgeChoose("default", "minor")); await show(p);
    await click(p, chipSel("Plage")); c = await chips(p); L = await lines(p);
    check(c["Plage"].state === "none" && c["Plage"].dis && !L.lines.some(l => l.k === "data-agered") && !L.btns.length, "A a click on the red memory unticks it: neutral look, the line goes " + JSON.stringify([c["Plage"], L.lines.map(l => l.k)]));
    await p.context().close();
  }

  /* ---- FA (review 7 F-A): the author's own list names red ones — « Construire » writes, the « Mineur » preset lists none of them, both
     command lines say OK; the same file reopened from disk with its « Mineur » preset naming one: the same warning, the same file ---- */
  {
    const grab = async (p, out) => { await p.evaluate(() => { window.__dl.length = 0; go("build"); document.getElementById("btnBuild").click(); });
      for (let k = 0; k < 5; k++) { const ok_ = await p.waitForSelector('#dlg.on .dbtns button.primary', { timeout: 8000 }).then(() => true, () => false); if (!ok_) break; await p.click('#dlg.on .dbtns button.primary'); await p.waitForTimeout(500); }
      const b64 = await p.waitForFunction(() => window.__dl.some(b => /zip/.test(b.type)), null, { timeout: 30000 }).then(() => p.evaluate(async () => { const b = window.__dl.find(x => /zip/.test(x.type)); const u = new Uint8Array(await b.arrayBuffer()); let s = ""; for (let i = 0; i < u.length; i += 32768) s += String.fromCharCode.apply(null, u.subarray(i, i + 32768)); return btoa(s); }), () => null);
      if (!b64) return null; fs.writeFileSync(out, Buffer.from(b64, "base64")); return out; };
    const verdict = f => [["this CLI", path.join(ROOT, "cli")]].concat(REL_CLI ? [["1.2.2", REL_CLI]] : []).map(([nm, dir]) => nm + ":" + (/^OK/m.test(VAL(f, dir)) && !/ERROR/.test(VAL(f, dir)) ? "OK" : "KO"));
    const p = await page();
    await p.evaluate(async H => { await eval(`(async()=>{${H};await base();mem("Café du port");mem("Nuit",{nude:true});mem("Plage",{nude:true});S.memPresets.default=Object.keys(S.memories)})()`); }, H);
    await p.evaluate(() => presetAgeChoose("default", "minor")); await show(p);
    const C = await p.evaluate(() => runChecks().map(i => [i.sev, i.code, i.msg]));
    const W = C.filter(c => c[1] === "young-left-out");
    check(!C.some(c => c[0] === "error") && W.length === 1 && W[0][2] === "Preset « ⁨Base⁩ » (« Mineur ») : 2 souvenirs ou nœuds de psyché cochés ne sont pas écrits dans ce preset (nus, intimes, explicites, signalés ou à risque). Décochez-les à l'étape Presets (« Les décocher ») pour ne plus voir cet avertissement.", "FA its own list names 2 red memories: one grouped warning with its count, no error " + JSON.stringify(W.length ? W : C.filter(c => c[0] === "error")));
    const f1 = await grab(p, path.join(WORK, "fa.cof")); const m1 = f1 ? MAN(f1) : null;
    const lab = (m, v) => ((m.elements.memories || {}).variants || {})[v]?.label || v;
    const l1 = m1 ? ((m1.presets.default.slots || {}).memories || []).map(v => lab(m1, v)) : null; const v1 = f1 ? verdict(f1) : [];
    check(m1 && l1.join() === "Café du port" && v1.every(x => /OK$/.test(x)), "FA « Construire » writes; the « Mineur » preset lists none of the red ones; both command lines OK " + JSON.stringify({ l1, v1 }));
    await p.context().close();
    /* a file from disk whose « Mineur » preset names such a memory (made from an adult build, then the preset typed 15) */
    const q = await page();
    await q.evaluate(async H => { await eval(`(async()=>{${H};await base();mem("Café du port");mem("Nuit",{nude:true})})()`); }, H);
    const f2 = await grab(q, path.join(WORK, "adult.cof")); await q.context().close();
    const f3 = path.join(WORK, "disk.cof"); spawnSync("python3", ["-c", `import sys,zipfile,json
src,dst=sys.argv[1],sys.argv[2];z=zipfile.ZipFile(src);m=json.loads(z.read('manifest.json'))
for p in m['presets'].values():
    p['age_override']={'value':15,'unit':'years','basis':'declared'}
    p.setdefault('slots',{})['memories']=list(m['elements']['memories']['variants'].keys())
o=zipfile.ZipFile(dst,'w',zipfile.ZIP_DEFLATED)
for i in z.infolist():
    d=z.read(i.filename)
    if i.filename=='manifest.json': d=json.dumps(m).encode()
    o.writestr(i,d)
o.close()`, f2, f3]);
    const r = await page(); await r.setInputFiles("#fileOpen", f3); await r.waitForFunction(() => S.loadedManifest, null, { timeout: 60000 }); await r.waitForTimeout(800);
    await r.evaluate(() => { for (const d of document.querySelectorAll("#dlg.on .dbtns button.primary")) d.click(); });
    const C2 = await r.evaluate(() => runChecks().map(i => [i.sev, i.code, i.msg]));
    const f4 = await grab(r, path.join(WORK, "disk-rebuilt.cof")); const m4 = f4 ? MAN(f4) : null; const l4 = m4 ? Object.values(m4.presets).map(p_ => ((p_.slots || {}).memories || []).map(v => lab(m4, v))) : null; const v4 = f4 ? verdict(f4) : [];
    check(!C2.some(c => c[0] === "error") && C2.filter(c => c[1] === "young-left-out").length === 1 && m4 && JSON.stringify(l4) === JSON.stringify([["Café du port"]]) && v4.every(x => /OK$/.test(x)), "FA a file from disk whose « Mineur » preset names a nude memory: the same warning, no error; rebuilt, the preset lists only « Café du port »; both command lines OK " + JSON.stringify({ err: C2.filter(c => c[0] === "error"), l4, v4 }));
    await r.context().close();
  }

  /* ---- FB (review 7 F-B): with a typed age, everything the red line counts is in the library, red — even lived after that age ---- */
  for (const typedAge of [15, 12]) {
    const p = await page();
    await p.evaluate(async H => { await eval(`(async()=>{${H};await base();mem("Café",{age:25});mem("Plage",{age:27,nude:true});mem("Gare",{age:26});mem("Nuit",{age:26,nude:true});mem("Chat",{age:28,nude:true})})()`); }, H);
    await p.evaluate(a => { presetAgeChoose("default", "minor"); ageTouched("default"); S.presets.default.age_override = a; delete S.presets.default._ageless; S.presets.default._ageBasis = "declared"; }, typedAge); await show(p);
    const v = await p.evaluate(() => { const card = document.querySelector('#presetList .variant[data-pid="default"]'); const vis = [...card.querySelectorAll("[data-mslot]")].filter(b => b.getClientRects().length).map(b => [(S.memories[b.dataset.mslot] || {}).label || b.dataset.mslot, b.dataset.state, b.disabled]);
      const line = (card.querySelector("[data-agered]") || {}).textContent || ""; return { vis, line, n: +((/^(\d+) souvenir/.exec(line) || [])[1] || 0) }; });
    const reds = v.vis.filter(x => x[1] === "red");
    check(v.n === 3 && reds.length === 3 && reds.every(x => !x[2]) && ["Plage", "Nuit", "Chat"].every(l => reds.some(x => x[0] === l)), `FB typed ${typedAge}: the red line counts 3 and the 3 are in the library, red and clickable (lived at 26 to 28) ` + JSON.stringify(v));
    await click(p, chipSel("Plage")); const after = await p.evaluate(() => { const card = document.querySelector('#presetList .variant[data-pid="default"]'); return { line: (card.querySelector("[data-agered]") || {}).textContent || "", plage: [...card.querySelectorAll("[data-mslot]")].filter(b => (S.memories[b.dataset.mslot] || {}).label === "Plage").map(b => b.dataset.state + (b.getClientRects().length ? "" : "(hidden)")) }; });
    check(/^2 souvenirs/.test(after.line) && !after.plage.some(x => x === "red"), `FB typed ${typedAge}: a click on one unticks it, the count follows (2) ` + JSON.stringify(after));
    await p.context().close();
  }

  /* ---- RC (review 7, item 3): the R-C line of the Checks carries « Marquer « nudité » » — one click (and the author's declaration in the
     window) marks the element, the error goes ---- */
  {
    const mk = require("./fixtures-fusion/png.js"); const px = mk(200, 10, 10);
    const p = await page();
    await p.evaluate(async ([H, px]) => { await eval(`(async()=>{${H};await base();const png=()=>new Blob([Uint8Array.from(atob("${px}"),c=>c.charCodeAt(0))],{type:"image/png"});
      const v=mem("Plage",{nude:true,age:30});const m=S.memories[v];m.node.who=[{identity:"self",shown:true}];const pth="elements/memories/"+v+"/a.png";S.memFiles.set(pth,png());m.media=[{id:"mm-"+v,path:pth,mediaType:"image/png",age:30}];
      const n=psyNew("value");const N=S.psyche[n];N.label="Rêve";N.node.gist={fr:"TXT-Rêve."};N.node.when={age:{value:30}};N.age=30;N.node.who=[{identity:"self",shown:true}];const q="elements/psyche/"+n+"/a.png";S.memFiles.set(q,png());N.media=[{id:"pm-"+n,path:q,mediaType:"image/png",age:30}]})()`); }, [H, px]);
    await p.evaluate(async () => { await picHashWait(); go("checks"); document.getElementById("btnRunChecks").click(); }); await p.waitForTimeout(900);
    const line = await p.evaluate(() => { const li = [...document.querySelectorAll("#issueList li.err")].find(x => /utilise une image qui montre de la nudité/.test(x.textContent) && x.querySelector("[data-nudefix]")); return li ? { txt: li.textContent, btn: li.querySelector("[data-nudefix]").textContent } : null; });
    check(line && line.btn === "Marquer « nudité »" && /^✖ psyche\.val1 \(« .Rêve. »\) utilise une image/.test(line.txt), "RC the Checks' line carries « Marquer « nudité » » " + JSON.stringify(line));
    await p.click("#issueList [data-nudefix]"); await p.waitForSelector("#dlg.on .dbtns .primary", { timeout: 10000 });
    const win = await p.evaluate(() => document.querySelector("#dlg.on").innerText); await p.click("#dlg.on .dbtns .primary"); await p.waitForTimeout(500);
    const after = await p.evaluate(() => ({ nud: S.psyche.val1.nudity, err: runChecks().filter(i => i.code === "pic-nude-unmarked").length, shown: [...document.querySelectorAll("#issueList [data-nudefix]")].length }));
    check(/L'image de ce nœud de psyché montre de la nudité/.test(win) && after.nud === true && after.err === 0 && after.shown === 0, "RC one click and the author's declaration in the window: the node is marked, the error is gone " + JSON.stringify(after));
    await p.context().close();
  }

  /* ---- M4 (review 7, item 4): small truths ---- */
  {
    const mk = require("./fixtures-fusion/png.js"); const PX = [mk(200, 10, 10), mk(10, 200, 10), mk(10, 10, 200)];
    const V = `const PX=${JSON.stringify(PX)};const png=i=>new Blob([Uint8Array.from(atob(PX[i]),c=>c.charCodeAt(0))],{type:"image/png"});
      const vari=(init,i,age)=>{const vid=addVariant("appearance",init);const v=variants("appearance")[vid];if(i!=null){const id="a-"+vid,pth="elements/appearance/"+vid+"/v.png";S.files.set(pth,png(i));S.assets.push({id,path:pth,role:"view",mediaType:"image/png",bytes:100,sha256:""});v.images=[id];v.age=age||30}return vid};`;
    /* m-1: two characters — the adult's nude memory is written, the « Mineur » one's explicit memory is not: tags.content « nudity » only */
    let p = await page();
    await p.evaluate(async ([H, V]) => { await eval(`(async()=>{${H};${V};await base();mem("Plage",{nude:true});
      const b=newIdentity({name:"Bea Lund"});S.curId=b;go("presets");document.getElementById("btnAddPreset").click();const k=Object.keys(S.presets).pop();S.presets[k].label="Bea";await presetAgeChoose(k,"minor");
      const n=mem("Nuit",{nude:true,age:30});S.memories[n].node.explicit="intimate";S.memories[n].node.who=[{identity:"self",shown:true}];S.curId=S.defaultIdentity;renderPresets()})()`); }, [H, V]);
    const f1 = path.join(WORK, "m1.cof"); const g1 = await (async () => { await p.evaluate(() => { window.__dl.length = 0; go("build"); document.getElementById("btnBuild").click(); });
      for (let k = 0; k < 5; k++) { const ok_ = await p.waitForSelector('#dlg.on .dbtns button.primary', { timeout: 8000 }).then(() => true, () => false); if (!ok_) break; await p.click('#dlg.on .dbtns button.primary'); await p.waitForTimeout(500); }
      const b64 = await p.waitForFunction(() => window.__dl.some(b => /zip/.test(b.type)), null, { timeout: 30000 }).then(() => p.evaluate(async () => { const b = window.__dl.find(x => /zip/.test(x.type)); const u = new Uint8Array(await b.arrayBuffer()); let s = ""; for (let i = 0; i < u.length; i += 32768) s += String.fromCharCode.apply(null, u.subarray(i, i + 32768)); return btoa(s); }), () => null);
      if (b64) fs.writeFileSync(f1, Buffer.from(b64, "base64")); return !!b64; })();
    const m1 = g1 ? MAN(f1) : null;
    check(m1 && JSON.stringify(m1.tags.content) === JSON.stringify(["nudity"]) && Object.values(m1.elements.memories.variants).map(x => x.label).join() === "Plage", "M4 m-1 several characters: tags.content declares only what is written (« nudity », no « sexual » from the unwritten explicit memory) " + JSON.stringify(m1 && m1.tags.content));
    await p.context().close();
    /* m-2: a nude variant and its derived variant — the purge counts 2 */
    p = await page();
    const c2 = await p.evaluate(async ([H, V]) => { return await eval(`(async()=>{${H};${V};await base();const a=vari({kind:"clothing",label:"NuOutfit",nudity:true},0);const d=vari({kind:"clothing",label:"Dérivée"},1);variants("appearance")[d].derives_from=a;S.presets.default.slots={appearance:[a,d]};
      const P=await writePlan("cof");const it=P.items.find(i=>i.id==="intimate");return {count:it.count,note:it.note}})()`); }, [H, V]);
    check(/^2 déclinaisons, 0 souvenir$/.test(c2.count) && /Purge « tout public » : 2 déclinaisons intimes ou nues retirées/.test(c2.note), "M4 m-2 a nude variant and its derived one: the purge counts 2 " + JSON.stringify(c2));
    await p.context().close();
    /* note: « {n} images à réencoder » counts the pictures of written elements only (a « Mineur »-only character: its nude variant is not written) */
    p = await page();
    const c3 = await p.evaluate(async ([H, V]) => { return await eval(`(async()=>{${H};${V};await base();await presetAgeChoose("default","minor");const a=vari({kind:"clothing",label:"NuOutfit",nudity:true},0);const b=vari({kind:"clothing",label:"Manteau"},1);S.presets.default.slots={appearance:[b]};
      document.getElementById("b_maxside").value="1024";const P=await writePlan("cof");return P.lines.filter(l=>/image/.test(l))})()`); }, [H, V]);
    check(c3.length === 1 && /^1 image à réencoder|^1 image à réduire/.test(c3[0]), "M4 the images line counts only pictures of written elements (1, not 2) " + JSON.stringify(c3));
    await p.context().close();
    /* note: the Checks' refusal comes before the « Éléments en coulisses » window */
    p = await page(); const alerts = []; p.on("dialog", d => alerts.push(d.message()));
    await p.evaluate(async ([H, V]) => { await eval(`(async()=>{${H};${V};await base();const a=vari({kind:"clothing",label:"Coulisse"},0);S.presets.default.slots={};
      const n=psyNew("value");S.psyche[n].label="Rêve";const q="elements/psyche/"+n+"/a.png";S.memFiles.set(q,png(0));S.psyche[n].media=[{id:"pm-"+n,path:q,mediaType:"image/png",age:30}];S.psyche[n].age=30;
      const v=mem("Plage",{nude:true,age:30});const pth="elements/memories/"+v+"/a.png";S.memFiles.set(pth,png(0));S.memories[v].media=[{id:"mm-"+v,path:pth,mediaType:"image/png",age:30}];await picHashWait()})()`); }, [H, V]);
    await p.evaluate(() => { go("build"); document.getElementById("btnBuild").click(); }); await p.waitForTimeout(1500);
    const bs = await p.evaluate(() => { const d = document.querySelector("#dlg.on"); return d ? (d.querySelector("h3") || {}).textContent : null; });
    check(alerts.some(a => /Corrigez d'abord les erreurs/.test(a)) && bs !== "Éléments en coulisses", "M4 the Checks' refusal comes first, not after « Éléments en coulisses » " + JSON.stringify({ alerts: alerts.map(a => a.slice(0, 80)), bs }));
    await p.context().close();
  }

  /* ---- FC: the age typed and the step drawn in one go (one task): the step reads the new age, not a cached one ---- */
  {
    const p = await page();
    await p.evaluate(async H => { await eval(`(async()=>{${H};await base();mem("Café",{age:25});mem("Plage",{age:27,nude:true})})()`); }, H);
    const r = await p.evaluate(() => { presetAgeChoose("default", "minor"); ageTouched("default"); S.presets.default.age_override = 15; delete S.presets.default._ageless; S.presets.default._ageBasis = "declared"; go("presets"); S._fold = S._fold || {}; S._fold["pf:default:memories"] = false; S._memPerOnly = false; renderPresets();
      const card = document.querySelector('#presetList .variant[data-pid="default"]'); return { red: [...card.querySelectorAll('[data-mslot][data-state="red"]')].map(b => S.memories[b.dataset.mslot].label), line: !!card.querySelector("[data-agered]") }; });
    check(r.red.join() === "Plage" && r.line, "FC the age typed and the step drawn in the same task: « Plage » red, the red line shown " + JSON.stringify(r));
    await p.context().close();
  }

  /* ---- B: 40 memories, 12 red (2 in a period), 5 orange ---- */
  {
    const p = await page();
    await p.evaluate(async H => { await eval(`(async()=>{${H};await base();const ep=mem("Été à Marseille",{period:true});mem("Calanque",{nude:true,in:ep});mem("Crique",{nude:true,in:ep});mem("Vieux-Port",{in:ep});
      for(let i=1;i<=10;i++)mem("Nu "+i,{nude:true});for(let i=1;i<=5;i++)mem("Bureau "+i,{age:30+i});for(let i=1;i<=21;i++)mem("Moment "+i)})()`); }, H);
    await p.evaluate(() => presetAgeChoose("default", "minor")); await show(p);
    const L = await lines(p), c = await chips(p);
    const nRed = Object.values(c).filter(x => x.state === "red").length, nOr = Object.values(c).filter(x => x.warn).length;
    check(Object.keys(await p.evaluate(() => S.memories)).length === 40 && nRed === 12 && nOr === 5, `B 40 memories: 12 shown red, 5 shown orange (${nRed}, ${nOr})`);
    const red = L.lines.find(l => l.k === "data-agered"), or = L.lines.find(l => l.k === "data-agereads");
    check(red && red.text === RED12 && or && or.text === OR5 && or.color === L.warn && /⚠/.test(or.before), "B one red line and one orange line, each with its count, never a list of names " + JSON.stringify(L.lines));
    check(L.btns.filter(b => b.text === "Les décocher").map(b => b.kind).join() === "orange,red", "B « Les décocher » under each line " + JSON.stringify(L.btns));
    check(c["Été à Marseille"] && c["Été à Marseille"].redn === 2 && c["Été à Marseille"].state === "def", "B the period ticked with all its moments shows that 2 of them are red " + JSON.stringify(c["Été à Marseille"]));
    check(c["Bureau 1"].warn && c["Bureau 1"].state === "def" && /Porte l'âge 31 : ce preset « Mineur » sans âge serait lu « Adulte »\./.test(c["Bureau 1"].title), "B an orange memory: ticked, its sign and tooltip " + JSON.stringify(c["Bureau 1"]));
    const ck = await p.evaluate(() => runChecks().filter(i => i.code === "age-minor-reads-adult").map(i => i.msg));
    check(ck.length === 1 && /mais 5 éléments cochés portent un âge adulte \(« .Bureau 1. » \(31\), « .Bureau 2. » \(32\), « .Bureau 3. » \(33\) et 2 autres\)/.test(ck[0]), "B the Checks name at most three, then « et 2 autres » " + JSON.stringify(ck));
    const before = await p.evaluate(() => memPresetList("default").list.join());
    await click(p, '#presetList .variant[data-pid="default"] [data-ageuntick="red"]');
    let c2 = await chips(p), L2 = await lines(p);
    check(!Object.values(c2).some(x => x.state === "red") && c2["Nu 1"].state === "none" && c2["Calanque"].state === "none" && !L2.lines.some(l => l.k === "data-agered") && L2.lines.some(l => l.k === "data-agereads"), "B « Les décocher » (red): all 12 unticked in one step, the red line goes, the orange one stays " + JSON.stringify([c2["Nu 1"], c2["Calanque"], L2.lines.map(l => l.k)]));
    const after = await p.evaluate(() => { const E = new Set(memExpand(memPresetList("default").list, lifeAge("default"), "default")); return [...E].map(v => S.memories[v].label); });
    check(after.length === 27 && !after.some(l => /^Nu |Calanque|Crique/.test(l)) && after.includes("Vieux-Port") && before.length > 0 && c2["Été à Marseille"].state === "part", "B what is written stays: the 27 other memories; the period that carried 2 red moments gives way (◐), its other moment stays ticked — as when one moment of a period is unticked by hand (" + after.length + ")");
    await click(p, '#presetList .variant[data-pid="default"] [data-ageuntick="orange"]'); c2 = await chips(p); L2 = await lines(p);
    const ck2 = await p.evaluate(() => runChecks().filter(i => i.code === "age-minor-reads-adult").length);
    check(!Object.values(c2).some(x => x.warn) && c2["Bureau 1"].state === "none" && !L2.lines.some(l => l.k === "data-agereads") && ck2 === 0, "B « Les décocher » (orange): the 5 unticked, the orange line and the Checks error go");
    /* review 6 (F-6), adapted: the list written equals the items shown ticked, neither red nor orange */
    await p.evaluate(() => presetAgeChoose("default", "adult")); await p.evaluate(() => { S.memPresets.default = Object.keys(S.memories); presetAgeChoose("default", "minor"); }); await show(p);
    const all = await chips(p);
    const eq = await p.evaluate(shownL => { const shown = shownL.sort();
      const E = [...new Set(memExpand(memPresetList("default").list, lifeAge("default"), "default"))].sort(); return { shown: shown.join(), E: E.join(), same: shown.join() === E.join() }; }, Object.values(all).filter(x => x.state === "def" && !String(x.key).startsWith("~") && !/^(val|bel|want)/.test(x.key)).map(x => x.key));
    check(eq.same, "B the list written equals the items shown ticked (neither red nor orange-blocked) " + JSON.stringify(eq).slice(0, 300));
    await p.context().close();
  }

  /* ---- C: card B5, one memory with an adult age ---- */
  {
    const p = await page();
    await p.evaluate(async H => { await eval(`(async()=>{${H};await base();mem("Un matin à Lyon",{age:30});mem("Café du port")})()`); }, H);
    await p.evaluate(() => presetAgeChoose("default", "minor")); await show(p);
    const L = await lines(p), c = await chips(p); const or = L.lines.find(l => l.k === "data-agereads");
    check(or && or.text === "« ⁨Un matin à Lyon⁩ » porte l'âge 30 : choisissez « Adulte » si c'est le cas, ou saisissez l'âge du preset." && or.color === L.warn && /⚠/.test(or.before), "C card B5: the line keeps naming the one memory, in the warning colour with its sign (it was grey) " + JSON.stringify(or));
    check(c["Un matin à Lyon"].warn && L.btns.some(b => b.kind === "orange"), "C the memory is orange, « Les décocher » under the line");
    const ns = L.lines.filter(l => l.k === "data-agenoage" || l.k === "data-ageinh");
    check(ns.every(l => l.color !== L.warn), "C informative lines stay as they are " + JSON.stringify(ns));
    await p.context().close();
  }

  /* ---- D: one red psyche node ---- */
  {
    const p = await page();
    await p.evaluate(async H => { await eval(`(async()=>{${H};await base();for(const [l,nu] of [["Franchise",false],["Corps libre",true],["Curiosité",false]]){const v=psyNew("value");S.psyche[v].label=l;S.psyche[v].node.gist={fr:"TXT-"+l+"."};if(nu)S.psyche[v].nudity=true}})()`); }, H);
    await p.evaluate(() => presetAgeChoose("default", "minor")); await show(p);
    let c = await chips(p), L = await lines(p);
    check(c["Corps libre"] && c["Corps libre"].state === "red" && !c["Corps libre"].dis && c["Corps libre"].title === TIP && c["Corps libre"].st === "🚫" && c["Corps libre"].deco === "none", "D a nude psyche node ticked: red, clickable, its tooltip, 🚫, not struck through (owner, 24 Nov.) " + JSON.stringify(c["Corps libre"]));
    check((L.lines.find(l => l.k === "data-agered") || {}).text === REDPSY1, "D the line names a node " + JSON.stringify(L.lines));
    await click(p, chipSel("Franchise")); c = await chips(p);
    check(c["Franchise"].state === "none" && c["Corps libre"].state === "red", "D another click keeps the red node");
    await click(p, chipSel("Corps libre")); c = await chips(p);
    check(c["Corps libre"].state === "none" && c["Corps libre"].dis, "D a click on the red node unticks it (then it cannot be ticked in this preset)");
    await p.context().close();
  }

  /* ---- SEG: the « Adulte | Mineur » control, two symmetric segments, the selected one in a calm green, bold (owner, 23 Nov., corrected) ---- */
  for (const scheme of ["dark", "light"]) {
    const p = await page(); await p.emulateMedia({ colorScheme: scheme });
    const seg = sel => p.evaluate(sel => { const g = document.querySelector(sel); if (!g || !g.getClientRects().length) return null; const B = [...g.querySelectorAll("[data-agecls]")], on = B.find(b => b.getAttribute("aria-checked") === "true"), cs = e => getComputedStyle(e), r = e => e.getBoundingClientRect();
      const lum = c => { const m = c.match(/[\d.]+/g).slice(0, 3).map(Number).map(v => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }); return 0.2126 * m[0] + 0.7152 * m[1] + 0.0722 * m[2]; };
      const x = lum(cs(on).backgroundColor), y = lum(cs(on).color);
      return { w: B.map(b => Math.round(r(b).width)), pad: B.map(b => cs(b).paddingLeft), rad: [cs(B[0]).borderTopLeftRadius, cs(B[1]).borderTopRightRadius], bg: cs(on).backgroundColor, ink: cs(on).color, w8: [cs(on).fontWeight, cs(B.find(b => b !== on)).fontWeight], contrast: (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05) }; }, sel);
    const good = g => g && g.w[0] === g.w[1] && g.pad[0] === g.pad[1] && g.rad[0] === g.rad[1] && parseFloat(g.rad[0]) > 100 && g.bg === (scheme === "dark" ? "rgb(22, 48, 43)" : "rgb(191, 238, 226)") && g.ink === (scheme === "dark" ? "rgb(185, 217, 208)" : "rgb(15, 79, 68)") && g.w8[0] === "600" && g.w8[1] === "400" && g.contrast >= 4.5;
    await p.evaluate(async () => { setMode("advanced"); await presetAgeChoose("default", "adult"); go("presets"); renderPresets(); });
    let g = await seg('#presetList .variant[data-pid="default"] [data-ageseg]');
    check(good(g), `SEG ${scheme}, Presets step, « Adulte » selected: symmetric segments, the calmer green, readable ` + JSON.stringify(g));
    await p.evaluate(() => presetAgeChoose("default", "minor")); await p.evaluate(() => renderPresets()); g = await seg('#presetList .variant[data-pid="default"] [data-ageseg]');
    check(good(g), `SEG ${scheme}, Presets step, « Mineur » selected ` + JSON.stringify(g));
    await p.evaluate(() => { setMode("easy"); renderEasy(); }); await p.waitForTimeout(200); g = await seg("#e_agelessSlot [data-ageseg]");
    check(good(g), `SEG ${scheme}, Mode simple: the same control ` + JSON.stringify(g));
    await p.context().close();
  }

  /* ---- L: six languages ---- */
  {
    const p = await page();
    const miss = await p.evaluate(() => [AGE_RED_MEM_1, AGE_RED_MEM_N, AGE_RED_PSY_1, AGE_RED_ANY_N, AGE_ORANGE_MEM, AGE_ORANGE_ANY, AGE_RED_TIP, AGE_ORANGE_TIP, "Les décocher", "« {e} » ({a})", "{l} et {n} autres",
      "Aucun âge n'est déclaré pour ce preset, mais {n} éléments cochés portent un âge adulte ({e}) : le fichier serait lu « Adulte ». Choisissez « Adulte » si c'est le cas, saisissez l'âge du preset, ou décochez-les.",
      "{n} moment(s) coché(s) jamais écrit(s) dans un preset « Mineur »", "{n} moment(s) coché(s) avec un âge adulte : ce preset serait lu « Adulte »", "Nœud nu ou à risque : jamais rangé dans un preset « Mineur »."].flatMap(k => ["en", "de", "es", "zh", "ja"].filter(l => !(I18N[l] && I18N[l][k])).map(l => l + ":" + k.slice(0, 30))));
    check(!miss.length, "L the new strings in en, de, es, zh, ja " + miss.join(", "));
    const en = await p.evaluate(() => { setLang("en"); return [t(AGE_RED_MEM_N), t("Les décocher")]; });
    check(en[0] === "{n} ticked nude, intimate, explicit or flagged memories cannot be attached to a “Minor” preset: shown in red, they are not written in that preset." && en[1] === "Untick them", "L English " + JSON.stringify(en));
    await p.context().close();
  }

  check(!errors.length, "no page error " + errors.slice(0, 3).join(" | "));
  await browser.close(); server.close();
  console.log(`${nOk} ok, ${nFail} failed`); process.exit(ok ? 0 : 1);
})().catch(e => { console.error(e); process.exit(1); });
