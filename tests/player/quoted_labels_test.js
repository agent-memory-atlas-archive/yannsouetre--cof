#!/usr/bin/env node
/* COF 1.2.3 player — a sentence that quotes a setting quotes its REAL label, in the six languages (r32 C, readers' review).
 * illuHintOn / illuHintNo send to ⚙ Settings → the explicit-content toggle: the quoted words must be togExplicit's label
 * (before its parenthesis) in the same language. No browser: the dictionaries are read from tools/player/player.js.
 *   node tests/player/quoted_labels_test.js [repo-root] [work-dir] */
"use strict";
const fs = require("fs"), path = require("path");
const ROOT = path.resolve(process.argv[2] || path.join(__dirname, "..", ".."));
let good = true; const check = (c, m) => { console.log((c ? "ok   " : "FAIL ") + m); good = good && !!c; };
const src = fs.readFileSync(path.join(ROOT, "tools/player/player.js"), "utf8");
const val = (key, lang) => {             /* the value in the base block of `lang` (the blocks before the first Object.assign) */
  const out = []; let cur = null;
  for (const line of src.split("\n")) {
    if (line.startsWith("Object.assign(")) break;
    const m = line.trim().match(/^(?:const I18N = \{ |\}, )?(en|fr|de|es|zh|ja): \{/); if (m) cur = m[1];
    const re = new RegExp('(?:^|[\\s,{])"?' + key + '"?: ("(?:[^"\\\\]|\\\\.)*")', "g"); let x;
    while ((x = re.exec(line))) out.push([cur, JSON.parse(x[1])]);
  }
  const v = out.filter(([l]) => l === lang); return v.length === 1 ? v[0][1] : null;
};
const core = v => String(v).split(/ — |——/)[0].replace(/\s*[（(][^)）]*[)）]\s*/g, "").trim();
const quoted = s => { const m = String(s).match(/«\s?([^»]*?)\s?»|“([^”]*)”|„([^“]*)“|「([^」]*)」/); return m ? (m[1] || m[2] || m[3] || m[4]) : null; };
for (const l of ["en", "fr", "de", "es", "zh", "ja"]) {
  const lab = core(val("togExplicit", l));
  for (const k of ["illuHintOn", "illuHintNo"]) {
    const q = quoted(val(k, l));
    check(!!lab && q === lab, `${l} ${k} quotes the toggle's label « ${lab} » (quoted: « ${q} »)`);
  }
}
console.log(good ? "ALL OK" : "SOME CHECKS FAILED"); process.exit(good ? 0 : 1);
