#!/usr/bin/env node
/* COF 1.2.3 builder — a sentence that quotes a checkbox quotes its REAL label, in the six languages (r32 C, readers' review).
 * The import warning « Elles restent dans le fichier… » (cai-core block, also copied into import/index.html) sends to the Build
 * step's checkbox of psyOptsHtml: the quoted words must be that checkbox's label (before « — », without its parenthesis) in the
 * same language. No browser: the dictionaries are read from builder/index.html.
 *   node tests/builder/quoted_labels_test.js [repo-root] [work-dir] */
"use strict";
const fs = require("fs"), path = require("path");
const ROOT = path.resolve(process.argv[2] || path.join(__dirname, "..", ".."));
let good = true; const check = (c, m) => { console.log((c ? "ok   " : "FAIL ") + m); good = good && !!c; };
const html = fs.readFileSync(path.join(ROOT, "builder/index.html"), "utf8");
const L5 = ["en", "de", "es", "zh", "ja"];
const LBL = "Retirer les souvenirs et les nœuds de psyché personnels (données d'un utilisateur) — décoché quand le fichier ouvert en contient";
const lab = { fr: LBL }; const reL = new RegExp(JSON.stringify(LBL).replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + '\\s*:\\s*("(?:[^"\\\\]|\\\\.)*")', "g"); let m;
while ((m = reL.exec(html))) { const b = html.lastIndexOf("Object.assign(I18N.", m.index); lab[html.slice(b + 19, b + 21)] = JSON.parse(m[1]); }
const core = v => String(v).split(/ — |——/)[0].replace(/\s*[（(][^)）]*[)）]\s*/g, "").trim();
const quoted = s => { const x = String(s).match(/«\s?([^»]*?)\s?»|“([^”]*)”|„([^“]*)“|「([^」]*)」/); return x ? (x[1] || x[2] || x[3] || x[4]) : null; };
const keys = [...html.matchAll(/"(Elles restent dans le fichier : avant de le partager, cochez [^"]*)":(\[[^\]]*\])/g)];
check(keys.length === 1, "the warning is found once in the cai-core dictionary");
if (keys.length === 1) {
  const tr = { fr: keys[0][1] }; JSON.parse(keys[0][2]).forEach((v, i) => tr[L5[i]] = v);
  check(html.includes('t(' + JSON.stringify(keys[0][1]) + ')'), "the page shows it with that French key");
  for (const l of ["fr", ...L5]) { const want = core(lab[l]), q = quoted(tr[l]); check(!!lab[l] && q === want, `${l}: quotes the checkbox « ${want} » (quoted: « ${q} »)`); }
}
/* r32 G: EVERY sentence that quotes this checkbox, in every source and page that may show it, quotes the same quotable part,
 * with the language's quotation marks (fr « », en “ ”, de „ “, es «» without inner spaces, zh “ ”, ja 「」). A quote is said to
 * name the checkbox when its words look like the label in that language (signatures below, loose on purpose so that a
 * shortened form is caught). The four sentences known on 19 nov. must each be found in the six languages. */
const MARK = { fr: ["« ", " »"], en: ["“", "”"], de: ["„", "“"], es: ["«", "»"], zh: ["“", "”"], ja: ["「", "」"] };
const SIG = { fr: /^Retirer (les )?souvenirs/, en: /^Drop (the )?personal memor/, de: /^Persönliche Erinnerungen( und [\w-]*Knoten)? entfernen$/,
  es: /^(Quitar|Retirar) (los )?recuerdos/, zh: /^移除个人记忆/, ja: /^個人の記憶.*(取り除く|除外)/ };
const QALL = /«\s?([^»]*?)\s?»|“([^”]*)”|„([^“]*)“|「([^」]*)」/g;
const SRC = ["builder/index.html", "import/index.html", "tools/import-page/template.html", "builder/i18n_src.py", "builder/guide_src.py",
  "tools/player/player.js", "viewer/index.html", ...fs.readdirSync(path.join(ROOT, "tools/shared")).filter(f => f.endsWith(".js")).map(f => "tools/shared/" + f)];
const seen = new Map();                          // literal -> [lang, quoted words, opening mark, closing mark]
for (const f of SRC) {
  if (!fs.existsSync(path.join(ROOT, f))) continue;
  const txt = fs.readFileSync(path.join(ROOT, f), "utf8");
  for (const lm of txt.matchAll(/"(?:[^"\\\n]|\\.)*"/g)) {
    const lit = lm[0]; if (seen.has(lit)) continue;
    for (const q of lit.matchAll(QALL)) {
      const words = q[1] ?? q[2] ?? q[3] ?? q[4], lang = Object.keys(SIG).find(l => SIG[l].test(words));
      if (!lang || (lang === "fr" && /^Retirer les souvenirs personnels \(|décoché quand/.test(words))) continue;
      const open = q[0].slice(0, q[0].length - q[0].slice(q[0].indexOf(words)).length), close = q[0].slice(q[0].indexOf(words) + words.length);
      seen.set(lit, [lang, words, open, close, f]);
    }
  }
}
const byLang = {}; for (const l of ["fr", ...L5]) byLang[l] = 0;
for (const [lit, [l, w, o, c, f]] of seen) {
  byLang[l]++;
  check(w === core(lab[l]) && o === MARK[l][0] && c === MARK[l][1], `${l} (${f}): ${o}${w}${c} — in ${lit.slice(0, 90)}…`);
}
const FOUR = ["{m} souvenir(s) et {p} nœud(s) de psyché personnels seront inclus (données d'un utilisateur) — la case « ",
  "souvenir(s) personnel(s) (données d'un utilisateur) : inclus à la construction — la case « ",
  "nœud personnel (données d'un utilisateur) : inclus à la construction — la case « ",
  "Elles restent dans le fichier : avant de le partager, cochez « "];
for (const head of FOUR) {
  const k = [...seen.keys()].find(s => s.startsWith('"' + head) && /: *$|^"/.test(s) && html.includes(s + ":")) || null;
  const m = k && html.match(new RegExp(k.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + ':\\s*(\\[[^\\]]*\\])'));
  let vals = m ? JSON.parse(m[1]) : L5.map(l => { const b = html.indexOf("Object.assign(I18N." + l + ","); const r = new RegExp(String(k).replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + ':\\s*("(?:[^"\\\\]|\\\\.)*")', "g"); let x, v = null;
    while ((x = r.exec(html))) { const bb = html.lastIndexOf("Object.assign(I18N.", x.index); if (html.slice(bb + 19, bb + 21) === l) v = JSON.parse(x[1]); } return v; });
  check(!!k && vals.every(v => typeof v === "string" && seen.has(JSON.stringify(v))), `the sentence « ${head}… » is found and quotes the checkbox in the six languages`);
}
console.log(good ? "ALL OK" : "SOME CHECKS FAILED"); process.exit(good ? 0 : 1);
