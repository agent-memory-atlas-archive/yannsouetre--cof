#!/usr/bin/env node
/* D63 (lot 1 of 1.2.4, reported by the first user): « Import conversations » (Memories step) with several characters in the
   file. Each conversation goes to the character of the same name (compared without case, accents or repeated spaces), not
   to the current one; its moment, its platform period, its transcript (the character's lines) and its title follow that
   character. A conversation whose name matches no character goes to the current character, and both windows say so
   (before: « These conversations also name … — they will be attached to the current character. (name) »; after: how many
   went where). A near name (« Wren » for « Wren Calloway ») is not matched. One character: everything goes to it (as
   before; tests/builder/cai_import_test.js). The page is asked for in English (?lang=en).
   Usage: node tests/builder/cai_multi_test.js [repo-root]. Exit code 1 on any failure. */
const fs = require("fs"), path = require("path"), http = require("http");
const { chromium } = require("playwright");
const ROOT = path.resolve(process.argv[2] || path.join(__dirname, "..", ".."));
let ok = true;
const check = (cond, msg) => { console.log((cond ? "ok   " : "FAIL ") + msg); ok = ok && !!cond; };
const mime = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".json": "application/json", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png" };
const server = http.createServer((q, s) => { let f = path.join(ROOT, decodeURIComponent(q.url.split("?")[0])); if (!f.startsWith(ROOT)) { s.writeHead(403); return s.end(); } try { if (fs.statSync(f).isDirectory()) f = path.join(f, "index.html"); const b = fs.readFileSync(f); s.writeHead(200, { "content-type": mime[path.extname(f)] || "application/octet-stream" }); s.end(b); } catch (e) { s.writeHead(404); s.end(); } });
// a SillyTavern chat (.jsonl) between « Sam » and an invented adult character, nothing intimate
const stChat = (who, lines, day) => [JSON.stringify({ chat_metadata: { integrity: "00000000-0000-4000-8000-000000000000" }, user_name: "unused", character_name: "unused" })]
  .concat(lines.map((t, i) => JSON.stringify({ name: i % 2 ? "Sam" : who, is_user: !!(i % 2), is_system: false, send_date: `2026-11-${day}T18:0${i}:00.000Z`, mes: t, extra: {} }))).join("\n") + "\n";

(async () => {
  await new Promise(r => server.listen(0, r)); const URL = `http://localhost:${server.address().port}/builder/?lang=en&nowelcome`;
  const browser = await chromium.launch(); const errors = [];
  const ctx = await browser.newContext({ viewport: { width: 1400, height: 900 } }); await ctx.route(/^https?:\/\/(?!localhost)/, rt => rt.abort());
  const page = await ctx.newPage(); page.on("pageerror", e => errors.push(e.message)); page.on("dialog", d => d.accept().catch(() => {}));
  await page.goto(URL); await page.waitForTimeout(800);
  const primary = async () => { await page.waitForSelector("#dlg.on .dbtns .primary", { timeout: 15000 }); const r = await page.evaluate(() => ({ text: document.querySelector("#dlg .dbody").innerText, html: document.querySelector("#dlg .dbody").innerHTML })); await page.click("#dlg.on .dbtns .primary"); await page.waitForTimeout(200); return r; };
  const importChats = async files => { const p = page.evaluate(f => caiImportChats(f.map(([n, t]) => new File([t], n, { type: "application/jsonl" }))), files); const a = await primary(), b = await primary(); const made = await p; return { before: a, after: b, made }; };
  const memOf = () => page.evaluate(() => Object.fromEntries(Object.entries(S.memories).map(([k, m]) => [k, { kind: m.kind, label: m.label, identity: m.identity, gist: JSON.stringify(m.node.gist), links: m.node.links || [], media: m.media.map(a => a.path) }])));
  const text = p => page.evaluate(async p => await S.memFiles.get(p).text(), p);

  const wren = stChat("Wren Calloway", ["Ah, a visitor. Mind the wet ink.", "I lost the teapot island.", "Then we draw it again, from memory."], "02");
  const elo = stChat("Élodie  Durand", ["The orchard needs pruning before the frost.", "Can I help?", "Bring the ladder, then."], "03");
  const nobody = stChat("Nobody Known", ["Who are you looking for?", "A cartographer.", "Wrong door, I am afraid."], "04");
  const near = stChat("Wren", ["Just Wren, please.", "All right, Wren.", "Good."], "05");

  /* two characters: Wren Calloway (first) and Elodie DURAND (last created, so the current one) */
  const ids = await page.evaluate(() => { const a = S.defaultIdentity; S.identities[a].name = "Wren Calloway"; const b = newIdentity({ name: "Elodie DURAND" }); renderIdentities(); go("memories"); return [a, b, curId()]; });
  check(ids[2] === ids[1], "two characters, the current one is the last created (" + ids.join(", ") + ")");
  await page.waitForTimeout(300);

  /* 1. two conversations, one per character: each lands on its own character */
  let r = await importChats([["wren.jsonl", wren], ["elodie.jsonl", elo]]);
  check(/each becomes a personal memory of the character with the same name/.test(r.before.text), "before: the summary says each goes to the character of the same name");
  check(/Wren Calloway : 1 conversation\b/.test(r.before.text) && /Elodie DURAND : 1 conversation\b/.test(r.before.text), "before: one line per character with its count — " + r.before.text.split("\n").slice(0, 3).join(" / "));
  check(!/also name/.test(r.before.text), "before: no « also name » warning (both names match a character)");
  check(r.made === 2 && /Wren Calloway : 1 conversation — ep\d+, ev\d+/.test(r.after.text) && /Elodie DURAND : 1 conversation — ep\d+, ev\d+/.test(r.after.text) && !/no character of the same name/.test(r.after.text), "after: the report says how many went where — " + r.after.text.split("\n").slice(0, 3).join(" / "));
  let mem = await memOf();
  const mom = id => Object.entries(mem).filter(([, m]) => m.kind === "moment" && m.identity === id), per = id => Object.entries(mem).filter(([, m]) => m.kind === "period" && m.identity === id);
  check(mom(ids[0]).length === 1 && mom(ids[1]).length === 1 && per(ids[0]).length === 1 && per(ids[1]).length === 1, "each character has its own moment and its own SillyTavern period");
  check(/Wren Calloway/.test(mom(ids[0])[0][1].gist) && /Elodie DURAND/.test(mom(ids[1])[0][1].gist) && !/Elodie/.test(mom(ids[0])[0][1].gist), "each moment's summary names its own character");
  check(mom(ids[0])[0][1].links.some(l => l.type === "part-of" && l.to === "memories/" + per(ids[0])[0][0]) && mom(ids[1])[0][1].links.some(l => l.type === "part-of" && l.to === "memories/" + per(ids[1])[0][0]), "each moment is part-of its own character's period");
  const tw = await text(mom(ids[0])[0][1].media[0]), te = await text(mom(ids[1])[0][1].media[0]);
  check(/Wren Calloway/.test(tw) && /teapot island/.test(tw) && /orchard/.test(te) && !/teapot/.test(te), "each transcript holds its own conversation");
  const tags = await page.evaluate(ids => ids.map(i => S.identities[i].tags), ids);
  check(tags.every(x => /imported-sillytavern/.test(x)), "both characters are tagged imported-… (" + tags.join(" | ") + ")");

  /* 2. a name that matches no character: to the current character, and the page says so */
  r = await importChats([["nobody.jsonl", nobody]]);
  check(/These conversations also name : Nobody Known — they will be attached to the current character\. \(Elodie DURAND\)/.test(r.before.text), "unknown name, before: the warning names it and the current character — " + (r.before.text.match(/⚠[^\n]*/) || [""])[0]);
  check(/1 conversation with no character of the same name in the file \(Nobody Known\) — attached to the current character Elodie DURAND\./.test(r.after.text), "unknown name, after: the report says it went to the current character — " + (r.after.text.match(/⚠[^\n]*/) || [""])[0]);
  mem = await memOf();
  check(mom(ids[1]).length === 2 && mom(ids[0]).length === 1 && per(ids[1]).length === 1, "unknown name: the moment is the current character's, in its existing period");

  /* 3. a near name is not matched (« Wren » ≠ « Wren Calloway »): current character, said */
  r = await importChats([["near.jsonl", near], ["wren2.jsonl", wren]]);
  mem = await memOf();
  check(mom(ids[0]).length === 2 && mom(ids[1]).length === 3, "a near name (« Wren ») goes to the current character; the exact one to Wren Calloway");
  check(/1 conversation with no character of the same name in the file \(Wren\)/.test(r.after.text) && /Wren Calloway : 1 conversation/.test(r.after.text) && /Elodie DURAND : 1 conversation/.test(r.after.text), "near name: the report lists both, and the unmatched one");

  /* 4. the current character changed: an unknown name follows it */
  await page.evaluate(id => { S.curId = id; }, ids[0]);
  r = await importChats([["nobody2.jsonl", nobody]]);
  mem = await memOf();
  check(mom(ids[0]).length === 3 && /attached to the current character Wren Calloway/.test(r.after.text), "the current character is now Wren Calloway: the unknown name goes to it");

  /* 5. the build keeps each memory with its character (memories identity), valid */
  const owners = await page.evaluate(() => { const m = {}; for (const [k, v] of Object.entries(S.memories)) m[k] = v.identity; return m; });
  check(Object.values(owners).every(x => x === ids[0] || x === ids[1]), "every imported memory belongs to one of the two characters");

  /* 6. translations of the new sentences */
  const miss = await page.evaluate(() => ["chacune devient un souvenir personnel du personnage du même nom", "conversation(s) sans personnage du même nom dans le fichier", "rattachée(s) au personnage en cours"].flatMap(k => ["en", "de", "es", "zh", "ja"].filter(l => !(I18N[l] && I18N[l][k])).map(l => l + ":" + k)));
  check(miss.length === 0, "the new sentences exist in en, de, es, zh, ja " + miss.join(", "));
  check(errors.length === 0, "no page error " + errors.join(" | "));
  await browser.close(); server.close(); process.exit(ok ? 0 : 1);
})().catch(e => { console.error(e); process.exit(1); });
