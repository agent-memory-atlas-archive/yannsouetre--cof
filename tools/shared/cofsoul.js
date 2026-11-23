/* COFSOUL — the card / PNG psyche and the SOUL.md + IDENTITY.md export, from a manifest and its JSON members (COF 1.2.3).
   A port of cof-cli's export_soul (convert.py), soul_section / select_nodes / drop_inappropriate (psyche.py), identity_lines /
   psyche_lines (cast.py) and the psyche part of card_for_preset, so that the builder writes what `cof export --format soul|png`
   writes (owner's reviewer, 13 Nov.: « the builder's PNG card carries the psyche exactly as cof export does »). Needs COFSELECT
   (tools/shared/cofselect.js) for the resolution helpers. Tested equal to the CLI on example 10 (tests/shared/cofsoul_parity.js).
   read(path) returns the parsed JSON member or null. */
const COFSOUL = (() => {
  const SEL = typeof COFSELECT !== "undefined" ? COFSELECT : (typeof require === "function" ? require("./cofselect.js") : null);
  const SI = SEL._internal;
  const W = {"PSY": {"en": {"title": "Who {pron} is", "pron": {"female": "she", "male": "he"}, "pron_default": "they", "intro": "Rendered from the psyche nodes (RFC 0004) in a fixed order: wound, values, beliefs, wants and needs, fears, stances, tastes, habits, contradictions, rules. A whole sentence weighs most (strength {full} or more); a short clause weighs less. Markers: `lie` — a belief {pron} holds that is false; `guarded` — not opened with, only when it matters; `lived` — came from use, not from the author.", "kinds": {"wound": "Wound", "value": "Values", "belief": "Beliefs", "want": "Wants", "need": "Needs", "fear": "Fears", "stance": "Stances", "taste": "Tastes", "habit": "Habits", "contradiction": "Contradictions", "rule": "Rules"}, "secret": "There are things {pron} does not tell.", "secret_mark": "secret", "secrets_line": "These are secrets {pron} never reveals: they shape what {pron} says; {pron} never tells them, hints at them or confirms them.", "secret_title": "What {pron} never tells", "user": "the user", "private": "a private matter", "lie": "lie", "guarded": "guarded", "lived": "lived", "about": "about", "partly": "half aware", "unaware": "acts on it without knowing it — never says it", "warmth": "warmth", "likes": "Likes:", "dislikes": "Dislikes:"}, "fr": {"title": "Qui {pron} est", "pron": {"female": "elle", "male": "il"}, "pron_default": "iel", "intro": "Rendu depuis les nœuds de la psyché (RFC 0004) dans un ordre fixe : blessure, valeurs, croyances, désirs et besoins, peurs, positions, goûts, habitudes, contradictions, règles. Une phrase entière pèse le plus (force {full} ou plus) ; une courte proposition pèse moins. Marqueurs : `mensonge` — une croyance qu'{pron} tient pour vraie et qui est fausse ; `réservé` — jamais d'emblée, seulement quand cela compte ; `vécu` — venu de l'usage, pas de l'auteur.", "kinds": {"wound": "Blessure", "value": "Valeurs", "belief": "Croyances", "want": "Désirs", "need": "Besoins", "fear": "Peurs", "stance": "Positions", "taste": "Goûts", "habit": "Habitudes", "contradiction": "Contradictions", "rule": "Règles"}, "secret": "Il y a des choses qu'{pron} ne dit pas.", "secret_mark": "secret", "secrets_line": "Ce sont des secrets qu'{pron} ne révèle jamais : ils orientent ce qu'{pron} dit ; {pron} ne les dit pas, n'y fait pas allusion, ne les confirme pas.", "secret_title": "Ce qu'{pron} ne dit jamais", "user": "l'utilisateur", "private": "une affaire privée", "lie": "mensonge", "guarded": "réservé", "lived": "vécu", "about": "envers", "partly": "en partie à son insu", "unaware": "agit ainsi à son insu — ne le dit jamais", "warmth": "chaleur", "likes": "Aime :", "dislikes": "N'aime pas :"}, "de": {"title": "Wer {pron} ist", "pron": {"female": "sie", "male": "er"}, "pron_default": "die Figur", "intro": "Aus den Psyche-Knoten (RFC 0004) in fester Reihenfolge erzeugt: Wunde, Werte, Überzeugungen, Wünsche und Bedürfnisse, Ängste, Haltungen, Vorlieben, Gewohnheiten, Widersprüche, Regeln. Ein ganzer Satz wiegt am meisten (Stärke {full} oder mehr); ein kurzer Satzteil wiegt weniger. Markierungen: `Lüge` — eine Überzeugung, die {pron} für wahr hält und die falsch ist; `zurückhaltend` — nie von sich aus, nur wenn es darauf ankommt; `erlebt` — aus der Nutzung, nicht vom Autor.", "kinds": {"wound": "Wunde", "value": "Werte", "belief": "Überzeugungen", "want": "Wünsche", "need": "Bedürfnisse", "fear": "Ängste", "stance": "Haltungen", "taste": "Vorlieben", "habit": "Gewohnheiten", "contradiction": "Widersprüche", "rule": "Regeln"}, "secret": "Es gibt Dinge, die {pron} nicht erzählt.", "secret_mark": "geheim", "secrets_line": "Das sind Geheimnisse, die {pron} nie preisgibt: sie prägen, was {pron} sagt; {pron} erzählt sie nie, deutet sie nicht an und bestätigt sie nicht.", "secret_title": "Was {pron} nie erzählt", "user": "der Nutzer", "private": "eine private Angelegenheit", "lie": "Lüge", "guarded": "zurückhaltend", "lived": "erlebt", "about": "gegenüber", "partly": "halb bewusst", "unaware": "handelt danach, ohne es zu wissen — sagt es nie", "warmth": "Wärme", "likes": "Mag:", "dislikes": "Mag nicht:"}, "es": {"title": "Quién es {pron}", "pron": {"female": "ella", "male": "él"}, "pron_default": "elle", "intro": "Generado a partir de los nodos de la psique (RFC 0004) en un orden fijo: herida, valores, creencias, deseos y necesidades, miedos, posturas, gustos, hábitos, contradicciones, reglas. Una frase entera pesa más (fuerza {full} o más); una oración corta pesa menos. Marcas: `mentira` — una creencia que {pron} tiene por cierta y que es falsa; `reservado` — nunca de entrada, solo cuando importa; `vivido` — viene del uso, no del autor.", "kinds": {"wound": "Herida", "value": "Valores", "belief": "Creencias", "want": "Deseos", "need": "Necesidades", "fear": "Miedos", "stance": "Posturas", "taste": "Gustos", "habit": "Hábitos", "contradiction": "Contradicciones", "rule": "Reglas"}, "secret": "Hay cosas que {pron} no cuenta.", "secret_mark": "secreto", "secrets_line": "Son secretos que {pron} nunca revela: orientan lo que dice; nunca los cuenta, no los insinúa ni los confirma.", "secret_title": "Lo que {pron} nunca cuenta", "user": "el usuario", "private": "un asunto privado", "lie": "mentira", "guarded": "reservado", "lived": "vivido", "about": "hacia", "partly": "a medias consciente", "unaware": "actúa así sin saberlo — nunca lo dice", "warmth": "calidez", "likes": "Le gusta:", "dislikes": "No le gusta:"}, "zh": {"title": "{pron}是谁", "pron": {"female": "她", "male": "他"}, "pron_default": "TA", "intro": "由心理节点（RFC 0004）按固定顺序生成：创伤、价值观、信念、想要与需要、恐惧、立场、喜好、习惯、矛盾、原则。完整的句子分量最重（强度 {full} 或以上）；短句分量较轻。标记：`谎言` —— {pron}信以为真、实则错误的信念；`保留` —— 不会主动提起，只在要紧时才说；`经历` —— 来自使用过程，而非作者。", "kinds": {"wound": "创伤", "value": "价值观", "belief": "信念", "want": "想要", "need": "需要", "fear": "恐惧", "stance": "立场", "taste": "喜好", "habit": "习惯", "contradiction": "矛盾", "rule": "原则"}, "secret": "有些事{pron}不会说。", "secret_mark": "秘密", "secrets_line": "这些是{pron}从不透露的秘密：它们影响{pron}说的话；{pron}从不讲出、暗示或证实它们。", "secret_title": "{pron}从不说的事", "user": "用户", "private": "私事", "lie": "谎言", "guarded": "保留", "lived": "经历", "about": "对象", "partly": "半自知", "unaware": "不自知地这样做——从不说出口", "warmth": "亲近度", "likes": "喜欢：", "dislikes": "不喜欢："}, "ja": {"title": "{pron}という人", "pron": {"female": "彼女", "male": "彼"}, "pron_default": "この人物", "intro": "心理ノード（RFC 0004）から固定の順序で生成：傷、価値観、信念、望みと欲求、恐れ、態度、好み、習慣、矛盾、ルール。完全な文がいちばん重く（強さ {full} 以上）、短い句は軽くなります。マーカー：`嘘` —— {pron}が本当だと信じているが誤っている信念；`控えめ` —— 自分からは言わず、大事なときだけ；`体験` —— 作者ではなく、使われる中で生まれたもの。", "kinds": {"wound": "傷", "value": "価値観", "belief": "信念", "want": "望み", "need": "欲求", "fear": "恐れ", "stance": "態度", "taste": "好み", "habit": "習慣", "contradiction": "矛盾", "rule": "ルール"}, "secret": "{pron}が話さないこともあります。", "secret_mark": "秘密", "secrets_line": "これは{pron}が決して明かさない秘密です。{pron}の言葉に影響しますが、{pron}は決して話さず、ほのめかさず、認めもしません。", "secret_title": "{pron}が決して話さないこと", "user": "ユーザー", "private": "私的なこと", "lie": "嘘", "guarded": "控えめ", "lived": "体験", "about": "対象", "partly": "半ば自覚", "unaware": "自覚なくそう振る舞う —— 決して口にしない", "warmth": "親しみ", "likes": "好き：", "dislikes": "嫌い："}}, "GENDER": {"en": {"female": "female", "male": "male", "non-binary": "non-binary", "none": "no gender (entity)", "other": "other"}, "fr": {"female": "féminin", "male": "masculin", "non-binary": "non binaire", "none": "sans genre (entité)", "other": "autre"}}, "ARCH": {"en": {"innocent": "the Innocent", "everyman": "the Everyman", "hero": "the Hero", "caregiver": "the Caregiver", "explorer": "the Explorer", "rebel": "the Rebel", "lover": "the Lover", "creator": "the Creator", "jester": "the Jester", "sage": "the Sage", "magician": "the Magician", "ruler": "the Ruler"}, "fr": {"innocent": "l'Innocent", "everyman": "le Citoyen ordinaire", "hero": "le Héros", "caregiver": "le Protecteur", "explorer": "l'Explorateur", "rebel": "le Rebelle", "lover": "l'Amoureux", "creator": "le Créateur", "jester": "le Bouffon", "sage": "le Sage", "magician": "le Magicien", "ruler": "le Souverain"}}, "REL": {"en": {"parent": "parent", "child": "child", "sibling": "sibling", "partner": "partner", "ex-partner": "ex partner", "spouse": "spouse", "friend": "friend", "colleague": "colleague", "mentor": "mentor", "student": "student", "rival": "rival", "enemy": "enemy", "acquaintance": "acquaintance", "creator": "creator", "creation": "creation", "owner": "owner", "pet": "pet", "other": "other"}, "fr": {"parent": "parent", "child": "enfant", "sibling": "frère / sœur", "partner": "partenaire", "ex-partner": "ex-partenaire", "spouse": "époux / épouse", "friend": "ami(e)", "colleague": "collègue", "mentor": "mentor", "student": "élève", "rival": "rival(e)", "enemy": "ennemi(e)", "acquaintance": "connaissance", "creator": "créateur", "creation": "création", "owner": "maître", "pet": "animal", "other": "autre"}}, "ROLE": {"en": {"protagonist": "protagonist", "antagonist": "antagonist", "mentor": "mentor", "ally": "ally", "sidekick": "sidekick", "foil": "foil", "love-interest": "love interest", "narrator": "narrator", "ensemble": "ensemble", "other": "other"}, "fr": {"protagonist": "protagoniste", "antagonist": "antagoniste", "mentor": "mentor", "ally": "allié(e)", "sidekick": "acolyte", "foil": "faire-valoir", "love-interest": "intérêt amoureux", "narrator": "narrateur", "ensemble": "ensemble", "other": "autre"}}};
  const KIND_ORDER = ["wound", "value", "belief", "want", "need", "fear", "stance", "taste", "habit", "contradiction", "rule"], FULL = 70;
  const SYMMETRIC = new Set(["sibling", "partner", "ex-partner", "spouse", "friend", "colleague", "rival", "enemy", "acquaintance"]);
  const INVERSE = { parent: "child", child: "parent", mentor: "student", student: "mentor", creator: "creation", creation: "creator", owner: "pet", pet: "owner" };
  const OVERRIDABLE = ["name", "given_name", "family_name", "nicknames", "gender", "gender_label", "summary"];
  const isObj = x => x !== null && typeof x === "object" && !Array.isArray(x);
  const fmt = (s, o) => String(s).replace(/\{(\w+)\}/g, (m, k) => (o && o[k] !== undefined ? String(o[k]) : m));
  function textIn(m, lang) {
    if (typeof m === "string") return m;
    if (!isObj(m) || !Object.keys(m).length) return "";
    if (lang) { if (lang in m) return m[lang]; const base = String(lang).toLowerCase().split("-")[0]; for (const [k, v] of Object.entries(m)) if (k.toLowerCase().split("-")[0] === base) return v; }
    return Object.values(m)[0];
  }
  function resolved(m, pid) {
    const out = {};
    for (const [cat, vids] of Object.entries(SI.resolvePresetSlots(m, pid))) { const l = vids.map(v => SI.resolveVariant(m, cat, v)).filter(Boolean); if (l.length) out[cat] = l; }
    return out;
  }
  const first = (r, cat, kind) => (r[cat] || []).filter(v => !kind || v.kind === kind)[0] || null;
  function identityOverride(m, pid) {
    const P = m.presets || {}, out = {}, seen = new Set(); let q = pid;
    while (q && P[q] && !seen.has(q)) { seen.add(q); for (const [k, v] of Object.entries(P[q].identity_override || {})) if (OVERRIDABLE.includes(k) && !(k in out) && v !== null && v !== undefined) out[k] = v; q = P[q].extends; }
    return out;
  }
  function identityView(m, pid, iid) {
    const P = m.presets || {};
    if ((iid === undefined || iid === null) && pid && P[pid]) iid = P[pid].identity || m.default_identity;
    let base = Object.assign({}, (m.identities || {})[iid || ""] || {});
    if (!Object.keys(base).length) for (const k of ["name", "nickname", "summary", "fictional", "public_figure", "morphology", "language", "rights"]) if (k in m) base[k] = m[k];
    return Object.assign(base, identityOverride(m, pid));
  }
  function presetPrompts(m, pid) { const p = (m.presets || {})[pid || ""] || {}; const out = {}; for (const [k, v] of Object.entries(p.prompts || {})) if ((k === "scene" || k === "greeting") && v && (typeof v !== "object" || Object.keys(v).length)) out[k] = v; return out; }
  function nicknames(i) { let out = [...(i.nicknames || [])]; if (!out.length && i.nickname) out = String(i.nickname).split(";").map(x => x.trim()).filter(Boolean); return out; }
  function relationsOf(m, iid) {
    const ids = m.identities || {};
    const out = ((ids[iid] || {}).relations || []).filter(r => r.to in ids && r.to !== iid).map(r => Object.assign({}, r, { _stored: true }));
    const seen = new Set(out.map(r => r.to + "|" + r.type));
    for (const [oid, o] of Object.entries(ids)) { if (oid === iid) continue;
      for (const r of (o || {}).relations || []) { if (r.to !== iid || r.mutual === false) continue; const ty = r.type; const inv = SYMMETRIC.has(ty) ? ty : INVERSE[ty];
        if (inv && inv !== "other" && !seen.has(oid + "|" + inv)) { out.push({ to: oid, type: inv, _stored: false, _declared_by: oid }); seen.add(oid + "|" + inv); } } }
    return out;
  }
  function identityLines(m, iid, pid, lang) {
    const L = String(lang).toLowerCase().startsWith("fr") ? "fr" : "en";
    const i = identityView(m, pid, iid), base = (m.identities || {})[iid] || {}, out = [];
    const nk = nicknames(i); if (nk.length) out.push((L === "fr" ? "Surnoms" : "Nicknames") + ": " + nk.join(", "));
    const g = identityView(m, pid, iid).gender;
    if (g) { let word = W.GENDER[L][g] || g; const lab = textIn(i.gender_label, lang);
      if (g === "other" && lab) word = lab; else if (lab) word += ` (${lab})`;
      if (base.gender && g !== base.gender) word += " — " + (L === "fr" ? "dans ce preset" : "in this preset") + ` (${W.GENDER[L][base.gender] || base.gender} ` + (L === "fr" ? "au canon" : "in canon") + ")";
      out.push((L === "fr" ? "Genre" : "Gender") + ": " + word); }
    const rels = relationsOf(m, iid);
    if (rels.length) { const ids = m.identities || {}; out.push("Relations: " + rels.map(r => { const name = (ids[r.to] || {}).name || r.to; const word = W.REL[L][r.type] || r.type; const lab = textIn(r.label, lang);
      return `${name} — ${word}` + (lab ? ` (${lab})` : "") + (r._declared_by ? " (" + (L === "fr" ? "déclaré par " : "declared by ") + name + ")" : ""); }).join(" · ")); }
    return out;
  }
  function psycheLines(ps, lang) {
    if (!isObj(ps) || !Object.keys(ps).length) return [];
    const L = String(lang).toLowerCase().startsWith("fr") ? "fr" : "en", out = [];
    const a = ps.archetype;
    if (isObj(a) && a.value) { const word = textIn(a.label, lang) || (a.model === "pearson-12" ? (W.ARCH[L][a.value] || a.value) : a.value);
      const sec = (a.secondary || []).map(x => W.ARCH[L][x] || x); let line = (L === "fr" ? "Archétype" : "Archetype") + ": " + word;
      if (sec.length) line += " (" + (L === "fr" ? "secondaire" : "secondary") + ": " + sec.join(", ") + ")";
      if (a.model === "pearson-12") line += L === "en" ? " — Mark & Pearson" : " — modèle Mark & Pearson";
      out.push(line); }
    if (ps.role) out.push((L === "fr" ? "Rôle narratif" : "Narrative role") + ": " + (W.ROLE[L][ps.role] || ps.role));
    return out;
  }
  // ---- psyche.py
  const presetNodes = (m, pid) => [...((pid ? SI.resolvePresetSlots(m, pid) : {}).psyche || [])];
  const nodeKind = (m, v) => (SI.resolveVariant(m, "psyche", v) || {}).kind;
  const conflictsOf = n => (n.links || []).filter(l => l.type === "conflicts" && String(l.to || "").startsWith("psyche/")).map(l => String(l.to).slice(7));
  function prune(m, nodes, kept) { let keep = [...kept]; for (;;) { const gone = keep.filter(v => nodeKind(m, v) === "contradiction" && conflictsOf(nodes[v] || {}).filter(t => keep.includes(t)).length < 2); if (!gone.length) return keep; keep = keep.filter(v => !gone.includes(v)); } }
  function selectNodes(m, nodes, pid, kp, kd) {
    const vids = presetNodes(m, pid).filter(v => v in nodes), st = { personal_dropped: 0, dangerous_dropped: 0 }, keep = [];
    for (const v of vids) { const n = nodes[v]; if (n.visibility === "personal" && !kp) { st.personal_dropped++; continue; } if (n.risk === "dangerous" && !kd) { st.dangerous_dropped++; continue; } keep.push(v); }
    const pr = prune(m, nodes, keep); st.contradictions_dropped = keep.length - pr.length; return [pr, st];
  }
  function dropInappropriate(m, nodes, pid) {
    const age = SI.presetAge(m, pid); if (age !== null && age >= 18) return [nodes, 0];
    const bad = new Set(presetNodes(m, pid).filter(v => (nodes[v] || {}).risk === "inappropriate")); if (!bad.size) return [nodes, 0];
    const out = {}; for (const [k, n] of Object.entries(nodes)) if (!bad.has(k)) out[k] = n; return [out, bad.size];
  }
  function shortClause(text, limit) {
    limit = limit || 100; let t = String(text).split(/\s+/).filter(Boolean).join(" ");
    for (const sep of [" — ", " – "]) { const i = t.indexOf(sep); if (i > 0) t = t.slice(0, i); }
    const mm = /[.!?](\s|$)/.exec(t); if (mm && mm.index > 0) t = t.slice(0, mm.index);
    t = t.replace(/[ ,;:]+$/, "");
    if (t.length > limit) { const cut = t.lastIndexOf(" ", limit - 1); t = (cut > 0 ? t.slice(0, cut) : t.slice(0, limit)).replace(/[ ,;:]+$/, "") + "…"; }
    return t;
  }
  function subject(m, about, lang, w, hidden) {
    if (!isObj(about)) return ""; if (about.user) return w.user;
    if (about.identity) return ((m.identities || {})[about.identity] || {}).name || about.identity;
    if (about.node) { const s = String(about.node), i = s.indexOf("/"), cat = i < 0 ? s : s.slice(0, i), vid = i < 0 ? "" : s.slice(i + 1); if (hidden && hidden.has(s)) return w.private || ""; return (SI.resolveVariant(m, cat, vid) || {}).label || vid; }
    return textIn(about.label, lang);
  }
  const hasValence = n => Number.isInteger(n.valence) && typeof n.valence === "number";
  const valenceText = v => (Math.trunc(v) ? (Math.trunc(v) > 0 ? "+" : "") + Math.trunc(v) : "0");
  function soulSection(m, nodes, pid, kp, kd, memNodes, ks) {
    const [vids, st] = selectNodes(m, nodes, pid, kp, kd); st.rendered = 0; st.secret = 0;
    const hidden = new Set();
    if (!kp) { for (const [v, n] of Object.entries(nodes)) if (n.visibility === "personal") hidden.add("psyche/" + v); for (const [v, n] of Object.entries(memNodes || {})) if (n.visibility === "personal") hidden.add("memories/" + v); }
    if (!ks) for (const [v, n] of Object.entries(memNodes || {})) if (n.disclosure === "secret") hidden.add("memories/" + v);
    if (!vids.length) return ["", st];
    const me = SI.presetOwner(m, pid);
    const lang = String(SI.presetLanguage(m, pid) || (((m.identities || {})[me || ""] || {}).language) || (m.languages || ["en"])[0] || "en").toLowerCase();
    const L = W.PSY[lang.slice(0, 2)] ? lang.slice(0, 2) : "en"; let w = W.PSY[L];
    const pron = w.pron[identityView(m, pid).gender || ""] || w.pron_default;
    if (L === "en" && pron === "they") w = Object.assign({}, w, { title: "Who they are", secret: "There are things they do not tell.", intro: w.intro.replace("{pron} holds", "{pron} hold"),
      secrets_line: "These are secrets they never reveal: they shape what they say; they never tell them, hint at them or confirm them.", secret_title: "What they never tell" });
    const lines = ["## " + fmt(w.title, { pron }), "", fmt(w.intro, { full: FULL, pron }), ""];
    const by = {}; for (const v of vids) (by[nodeKind(m, v) || ""] = by[nodeKind(m, v) || ""] || []).push(v);
    let secret = 0, secretKept = 0; const secretRows = [];
    for (const kind of KIND_ORDER) {
      let rows = [];
      for (const v of by[kind] || []) {
        const n = nodes[v];
        if (n.disclosure === "secret" && !ks) { secret++; continue; }
        let text = String(SI.gistText(m, v, n, pid, "psyche")[1]).trim();
        if (SI.clamp100(n.strength, 50) < FULL) text = shortClause(text);
        const marks = [];
        if (kind === "belief" && n.false_but_held) marks.push(w.lie);
        if (kind === "stance") { const sj = subject(m, n.about, lang, w, hidden); if (sj) marks.push(w.about + ": " + sj); if (hasValence(n)) marks.push(w.warmth + " " + valenceText(n.valence)); }
        if (n.aware === "partly") marks.push(w.partly); else if (n.aware === "no") marks.push(w.unaware);
        if (n.disclosure === "guarded") marks.push(w.guarded);
        if (n.origin === "lived") marks.push(w.lived);
        if (n.disclosure === "secret") { secretRows.push(`- ${text}  ·  ${[kind !== "contradiction" ? w.kinds[kind].replace(/s+$/, "") : w.kinds[kind], ...marks, w.secret_mark].join(" · ")}`); secretKept++; continue; }
        rows.push([n, `- ${text}` + (marks.length ? `  ·  ${marks.join(" · ")}` : "")]);
      }
      let out;
      if (kind === "taste" && rows.some(([n]) => hasValence(n))) {
        const likes = rows.filter(([n]) => hasValence(n) && n.valence > 0).map(r => r[1]), dis = rows.filter(([n]) => hasValence(n) && n.valence < 0).map(r => r[1]), plain = rows.filter(([n]) => !(hasValence(n) && n.valence)).map(r => r[1]);
        out = [...(likes.length ? ["- " + w.likes, ...likes.map(r => "  " + r)] : []), ...(dis.length ? ["- " + w.dislikes, ...dis.map(r => "  " + r)] : []), ...plain];
      } else out = rows.map(r => r[1]);
      if (out.length) lines.push("### " + w.kinds[kind], ...out, "");
    }
    if (secret) lines.push(fmt(w.secret, { pron }), "");
    if (secretKept) lines.push("### " + fmt(w.secret_title, { pron }), fmt(w.secrets_line, { pron }), "", ...secretRows, "");
    st.rendered = vids.length - secret; st.secret = secret; st.secret_kept = secretKept;
    return [lines.join("\n").replace(/\s+$/, "") + "\n", st];
  }
  function loadNodes(m, cat, key, read) {
    const out = {};
    for (const vid of Object.keys(((m.elements || {})[cat] || {}).variants || {})) { const rel = (SI.resolveVariant(m, cat, vid) || {})[key]; if (!rel) continue; const n = read(rel); if (isObj(n)) out[vid] = n; }
    return out;
  }
  const defaultPreset = m => SI.defaultPresetId(m);
  /* SOUL.md and IDENTITY.md (convert.export_soul): opts {keepPersonal, keepDangerous, keepSecrets} */
  function exportSoul(m, read, pid, opts) {
    opts = opts || {}; pid = pid || defaultPreset(m);
    const r = resolved(m, pid), ident = identityView(m, pid), name = ident.name || m.name;
    const p = first(r, "personality") || {};
    const data = p.card ? ((read(p.card) || {}).data || {}) : {};
    const psyche = p.psyche ? (read(p.psyche) || {}) : {};
    const [psyAll, nInap] = dropInappropriate(m, loadNodes(m, "psyche", "node", read), pid);
    const [who, wst] = soulSection(m, psyAll, pid, !!opts.keepPersonal, !!opts.keepDangerous, loadNodes(m, "memories", "memory", read), !!opts.keepSecrets);
    wst.inappropriate_dropped = nInap;
    let lines = ["# SOUL.md — " + name, ""];
    if (p.kind === "description" && String(p.text || "").trim()) lines.push("## Persona", p.text.trim(), "");
    if (data.personality) lines.push("## Voice & stance", data.personality.trim(), "");
    const beh = ((data.extensions || {}).cof || {}).behavior;
    if (beh && beh.length && !who) lines.push("## Habits", ...beh.map(b => "- " + b), "");
    if (psyche.values && psyche.values.length && !who) lines.push("## Values", ...psyche.values.map(v => "- " + v), "");
    if (psyche.goals && psyche.goals.length && !who) lines.push("## Goals", ...psyche.goals.map(g => "- " + (g.text === undefined ? "None" : g.text)), "");
    if (psyche.fears && psyche.fears.length && !who) lines.push("## Fears", ...psyche.fears.map(f => "- " + (f.text === undefined ? "None" : f.text)), "");
    const lang = (m.languages || ["en"])[0];
    const pl = psycheLines(psyche, p.language || lang); if (pl.length) lines.push("## Archetype & role", ...pl.map(x => "- " + x), "");
    const iid = SI.presetOwner(m, pid) || m.default_identity || Object.keys(m.identities || {})[0] || null;
    const il = identityLines(m, iid, pid, p.language || lang);
    const rel = il.filter(x => x.startsWith("Relations"));
    if (rel.length) lines.push("## Relations", ...rel[0].split(": ").slice(1).join(": ").split(" · ").map(x => "- " + x), "");
    if (who) lines.push(who.replace(/\s+$/, ""), "");
    const pr = presetPrompts(m, pid);
    if (pr.greeting) lines.push("## Opening line", String(textIn(pr.greeting, p.language || lang)).trim(), "");
    if (pr.scene) lines.push("## Default scene (for image and video generators)", String(textIn(pr.scene, p.language || lang)).trim(), "");
    if (data.system_prompt) lines.push("## Boundaries", data.system_prompt.trim(), "");
    const perms = SI.effectivePermissions(m, pid);
    if (perms.aiDisclosure !== false) lines.push("## Disclosure", "I am a synthetic character. I say so when asked.", "");
    const soul = lines.join("\n").slice(0, 20000);
    const A = {}; for (const a of m.assets || []) A[a.id] = a;
    const pim = A[primaryImage(m, pid, r, A) || ""] || {};
    const face = first(r, "appearance", "face") || {};
    const avatar = pim.path || m.thumbnail || ((face.images || []).filter(i => A[i] && A[i].subject === "head").map(i => A[i].path)[0]) || "";
    const identity = ["- Name: " + name, ...il.filter(x => !x.startsWith("Relations")).map(x => "- " + x),
      "- Creature: " + (((ident.morphology || m.morphology || {}).species) || "human"), "- Vibe: " + String(ident.summary || m.summary || "").trim(),
      "- Emoji: " + ((m.extensions || {}).emoji || "🙂"), "- Avatar: " + avatar, ""].join("\n");
    return { soul, identity, stats: wst };
  }
  function primaryImage(m, pid, r, A) {
    const P = m.presets || {}, seen = new Set(); let q = pid;
    while (q && P[q] && !seen.has(q)) { seen.add(q); if (P[q].primary_image) return P[q].primary_image; q = P[q].extends; }
    for (const k of ["face", "reference-set", "character-sheet", "body"]) for (const v of (r.appearance || []).filter(x => x.kind === k)) for (const i of v.images || []) if (A[i] && String(A[i].mediaType || "").startsWith("image/")) return i;
    return null;
  }
  /* the psyche part of card_for_preset: « Who she is » after the card's own personality, extensions.cof (psyche_rendered, psyche_nodes,
     psyche_left_out, preset, rights); mutates card, returns info {psyche_nodes, psyche_left_out, psyche_secret_kept, psyche_kept_on_request} */
  function cardPsyche(m, read, pid, card, opts) {
    opts = opts || {}; pid = pid || defaultPreset(m);
    const info = { psyche_nodes: [], psyche_left_out: {} };
    let [nodes, nInap] = dropInappropriate(m, loadNodes(m, "psyche", "node", read), pid);
    if (nInap) info.psyche_left_out.inappropriate = nInap;
    const [who, st] = soulSection(m, nodes, pid, !!opts.keepPersonal, !!opts.keepDangerous, loadNodes(m, "memories", "memory", read), !!opts.keepSecrets);
    const data = card.data; const ext = isObj(data.extensions) ? data.extensions : {}; data.extensions = ext; const cof = isObj(ext.cof) ? ext.cof : {};
    if (who) {
      const [vids] = selectNodes(m, nodes, pid, !!opts.keepPersonal, !!opts.keepDangerous);
      const ids = vids.filter(v => opts.keepSecrets || (nodes[v] || {}).disclosure !== "secret");
      const author = String(data.personality || "").trim();
      if (!author.includes(who.trim())) data.personality = (author + "\n\n" + who.trim()).trim() + "\n";
      cof.psyche_rendered = true; cof.psyche_nodes = ids; info.psyche_nodes = ids; info.psyche_text = who.trim();
      if (st.secret_kept) info.psyche_secret_kept = st.secret_kept;
      const forced = { personal: ids.filter(v => (nodes[v] || {}).visibility === "personal").length, dangerous: ids.filter(v => (nodes[v] || {}).risk === "dangerous").length, secret: st.secret_kept || 0 };
      info.psyche_kept_on_request = {}; for (const [k, n] of Object.entries(forced)) if (n) info.psyche_kept_on_request[k] = n;
    }
    for (const [k, n] of [["personal", st.personal_dropped || 0], ["dangerous", st.dangerous_dropped || 0], ["secret", st.secret || 0], ["contradictions", st.contradictions_dropped || 0]]) if (n) info.psyche_left_out[k] = n;
    if (who && Object.keys(info.psyche_left_out).length) cof.psyche_left_out = Object.assign({}, info.psyche_left_out);
    cof.preset = pid;
    const ident = identityView(m, pid), ip = (m.tags || {}).ip || {};
    cof.rights = Object.assign({ permissions: SI.effectivePermissions(m, pid), fictional: !ownerReal(m, pid) }   /* review 6 F-5: the one reading of `fictional` */, ip.original === false ? { ip: (m.tags || {}).ip } : {});
    ext.cof = cof;
    return info;
  }
  const pyStr = x => (x === undefined || x === null ? "None" : x === true ? "True" : x === false ? "False" : String(x));
  /* review 6 F-5 (hard rule 2): a character is read as a real person through cofselect's ownerRecord — a « fictif » record that carries a
     real person's consent too (= convert._owner_real) */
  function ownerReal(m, pid) { const rec = SI.ownerRecord(m, SI.presetOwner(m, pid)); return !!rec && typeof rec === "object" && rec.fictional === false; }
  function presetIdentity(m, pid) { const iid = SI.presetOwner(m, pid), ids = m.identities || {}; if (iid && ids[iid]) return ids[iid]; const o = {}; for (const k of ["name", "nickname", "summary", "fictional", "public_figure", "morphology"]) o[k] = m[k]; return o; }
  function rightsLine(m, pid) {                                                    // convert._rights_line
    const ident = presetIdentity(m, pid) || {}, ip = (m.tags || {}).ip || {};
    const real = ownerReal(m, pid), licensed = ip.original === false || !!ip.franchise || !!ip.based_on;
    if (!(real || licensed)) return "";
    const p = SI.effectivePermissions(m, pid);
    const bits = ["commercial use: " + pyStr(p.commercialUsage), "redistribution: " + (p.allowRedistribution ? "yes" : "no"), "modification: " + pyStr(p.modification), "credit: " + pyStr(p.creditNotation), "AI training: " + pyStr(p.allowTraining)];
    const who = [];
    if (real) who.push((SI.personLine(SI.personStatus(m, SI.presetOwner(m, pid), true, SI.presetAge(m, pid))) || "Real person") + ": impersonation " + (p.allowImpersonationOfRealPerson ? "allowed by consent" : "not allowed") + ", voice cloning " + (p.allowVoiceCloning ? "allowed" : "not allowed"));
    if (licensed && (ip.franchise || ip.based_on)) who.push("licensed or derived character" + (ip.franchise ? ` (${ip.franchise})` : "") + (ip.based_on ? `, based on ${ip.based_on}` : "") + ": the rights holder's terms apply");
    else if (licensed) who.push("character of unknown origin (not declared original): check who holds the rights");
    return "Rights (COF): " + who.concat(bits).join("; ") + ".";
  }
  /* the whole Character Card V3 of a preset, as `cof export --format card / png` write it (convert.preset_card): the personality's card.json
     without its payloads (chat_history, avatar_data_url), or a skeleton; « Who she is »; extensions.cof; the rights line in creator_notes.
     Returns {card, info} or throws when the preset has nothing to make a card from. */
  function presetCard(m, read, pid, opts) {
    opts = opts || {}; pid = pid || defaultPreset(m);
    const p = first(resolved(m, pid), "personality") || {};
    const ident = identityView(m, pid), lang = p.language || ident.language || (m.languages || ["en"])[0] || "en";
    const [nodes0] = dropInappropriate(m, loadNodes(m, "psyche", "node", read), pid);
    const [who] = soulSection(m, nodes0, pid, !!opts.keepPersonal, !!opts.keepDangerous, loadNodes(m, "memories", "memory", read), !!opts.keepSecrets);
    let card, removed = [], skeleton = false;
    const cj = p.card ? read(p.card) : null;
    if (p.card && cj !== null) {
      if (!isObj(cj) || !isObj(cj.data)) throw new Error(p.card + ": not a character card");
      card = JSON.parse(JSON.stringify(cj));
      const ext0 = card.data.extensions; if (isObj(ext0)) for (const k of ["chat_history", "avatar_data_url"]) if (k in ext0) { delete ext0[k]; removed.push(k); }
    } else {
      skeleton = (p.kind === "description" && String(p.text || "").trim()) || who ? true : "identity";
      const greeting = String(textIn(presetPrompts(m, pid).greeting, lang)).trim();
      const creator = ((m.metadata || {})["dc:creator"] || [""]);
      card = { spec: "chara_card_v3", spec_version: "3.0", data: {
        name: ident.name || m.name || "Unnamed",
        description: skeleton === true && p.kind === "description" ? String(p.text || "").trim() : String(ident.summary || m.summary || "").trim(),
        personality: "", scenario: "", first_mes: greeting, mes_example: "", creator_notes: "", system_prompt: "", post_history_instructions: "", alternate_greetings: [],
        tags: (((m.tags || {}).manual) || []).filter(t => typeof t === "string"),
        creator: Array.isArray(creator) && creator.length && typeof creator[0] === "string" ? creator[0] : "",
        character_version: "", extensions: {}, group_only_greetings: [] } };
      const nick = skeleton === true ? (ident.nickname || (ident.nicknames || [])[0] || "") : "";
      if (nick) card.data.nickname = nick;
    }
    card.spec = "chara_card_v3"; card.spec_version = "3.0";
    const data = card.data, g = data.group_only_greetings;
    data.group_only_greetings = Array.isArray(g) ? g.filter(x => typeof x === "string") : [];
    const info = cardPsyche(m, read, pid, card, opts);
    info.payloads_removed = removed; info.skeleton = skeleton;
    const line = rightsLine(m, pid);
    if (line && !String(data.creator_notes || "").includes(line)) data.creator_notes = (String(data.creator_notes || "").replace(/\s+$/, "") + "\n\n" + line).trim();
    const age = SI.presetAge(m, pid); info.minor = age !== null && age < 18;
    return { card, info };
  }
  /* what an export would drop or could keep, for the confirmation (counts only) */
  function psycheCounts(m, read, pid) {
    pid = pid || defaultPreset(m);
    const [nodes, nInap] = dropInappropriate(m, loadNodes(m, "psyche", "node", read), pid);
    const list = presetNodes(m, pid).filter(v => v in nodes);
    return { nodes: list.length, personal: list.filter(v => nodes[v].visibility === "personal").length, dangerous: list.filter(v => nodes[v].risk === "dangerous").length,
      secret: list.filter(v => nodes[v].disclosure === "secret").length, inappropriate: nInap };
  }
  return { W, textIn, identityView, identityLines, psycheLines, soulSection, selectNodes, dropInappropriate, shortClause, exportSoul, cardPsyche, presetCard, rightsLine, psycheCounts, resolved };
})();
if (typeof module !== "undefined" && module.exports) module.exports = COFSOUL;
