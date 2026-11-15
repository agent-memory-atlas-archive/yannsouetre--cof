# Implementing COF — Character Open File

**Implementer's guide · format 1.0 · October 2026**
Audience: developers of companion and chat apps, image/video generators, TTS and voice-cloning services, game engines and VTubing tools, real-time avatar platforms, and agent runtimes. The normative text is `spec/SPEC.md` (English; French version `spec/SPEC.fr.md`, kept aligned section by section); this guide is the practical, English entry point.

The key words MUST, MUST NOT, SHOULD, SHOULD NOT and MAY are to be read as in RFC 2119 / RFC 8174.

---

## 1. What a `.cof` is, in one paragraph

A `.cof` is a ZIP container holding **one or more characters**: identity, personality (Character Card V3 or free text), appearance (photos, character sheets, LoRA references), voice (samples, described voice), 3D (VRM/GLB), poses and motion clips, agent files (skills, memories), and a **rights** block (VRM-style permissions + consent for real people). Content is organised as **elements → variants → presets**: a preset is one ready-to-use combination ("Clara, casual, photo-realistic, voice A"). Nothing is encrypted; protection is done by validation rules and by obligations on readers (§ 6).

You do not need to support everything. A chat app can ignore 3D; a TTS service can ignore images. The format is designed so that **partial readers are conformant**.

---

## 2. Identification

| Property | Value |
|---|---|
| File extension | `.cof` |
| Media type | `application/vnd.cof.character+zip` (vendor tree, registration planned — template in § 11) |
| Magic | bytes 0–3 = `PK\x03\x04`; bytes 30–37 = `mimetype`; bytes 38–70 = `application/vnd.cof.character+zip` (first entry, stored, uncompressed — same technique as EPUB and ODF) |
| Second entry | `manifest.json` (UTF-8 JSON, JSON Schema 2020-12 in `spec/schemas/manifest.schema.json`) |
| Version field | `manifest.cof` = `"1.0"` (major.minor) |

Sniffing rule: a reader MAY identify a file as COF from the magic alone, without unzipping.

---

## 3. Conformance classes

| Class | Must do | Typical product |
|---|---|---|
| **Core reader** | § 4 steps 1–7 and all of § 6 | any app that "opens a character" |
| **Profile reader** | Core + the profile's elements (table in § 5) | chat app (*chat*), image generator (*visual*), TTS (*voice*), engine (*3d*), agent runtime (*agent*) |
| **Writer** | § 7 | builders, exporters, platforms offering "Download as .cof" |
| **Validator** | everything in the schemas + rules of the spec; `cof validate` is the reference | CI, marketplaces, moderation |

A product MAY claim several classes. A claim SHOULD be stated as e.g. *"COF 1.0 Core reader, chat + voice profiles"*.

---

## 4. Minimal reader algorithm

```
1. Open the ZIP defensively (§ 9): reject absolute paths, "..", symlinks; cap entries, total size and ratio.
2. Check entry 0 == "mimetype" with the exact media type. Otherwise: not a COF file.
3. Parse manifest.json. If manifest.cof major > supported major: refuse politely. Unknown fields: IGNORE (never fail).
4. Several characters (manifest.identities)? Choose one first (default_identity by default): each character is a
   logical container — its elements (variant.identity), its presets (preset.identity), its default preset
   (identities.<id>.default_preset) and its rights (identities.<id>.rights replaces the root rights).
   Choose a preset of that character: the one the user picks, else its default preset, else the first one.
   (Optional `preset_tags` at container level let a picker filter presets: same-facet tags are alternatives, different facets intersect. Pure organisation — ignore them if you show no picker.
    Facet navigation: to switch language (or age, look…), go to the preset carrying the same tags in every
    other facet — en-12 → fr-12 — so text and voice change together; list the candidates if 0 or several.
    model.facet_switch() is the reference.)
5. Resolve it:
     slots  = preset.slots, merged over the presets it `extends` (child replaces a whole category list);
     each variant id → elements[category].variants[id], merged over its `derives_from` parent.
   Categories posture, motion, files are LIBRARIES (pick what you need, none is mandatory);
   the others are COMBINATIONS (at most one variant per kind, except clothing/accessory/pilosity/feature/environment).
   slots = what the preset APPLIES by default. If it applies no clothing (or no hair), the outfit (or hair)
   visible on preset.primary_image (default: first image of the first face/reference-set/character-sheet/body
   applied) is the default look.
   SIMPLE reader: stop here. ADVANCED reader: preset.alternatives (same inheritance as slots) lists what is
   OFFERED with this preset only — other outfits, hairstyles, accessories (accessory_use: worn / not-worn /
   companion / other); swap them in on request, re-checking age, regions (worn items only) and style.
   Never take an element from another preset without switching to it.
   Variants referenced by no preset are BACKSTAGE (model.backstage()): keep them, never apply or offer them;
   an explorer may list them apart.
6. Compute effective rights: the character's permissions (identities.<id>.rights, else rights) merged with
   preset.permissions_override.
   Apply § 6 before using anything.
7. Load only what your profile needs, lazily: assets[] gives path, mediaType, bytes, sha256.
   Verifying sha256 is RECOMMENDED for anything you store or redistribute.
```

A reference implementation of steps 3–5 is ~60 lines (`cli/cof_cli/model.py`: `resolve_preset_slots`, `resolve_variant`, `resolved`). Stdlib-only Python:

```python
import json, zipfile
MIME = b"application/vnd.cof.character+zip"

def open_cof(path):
    z = zipfile.ZipFile(path)
    names = z.namelist()
    if not names or names[0] != "mimetype" or z.read("mimetype").strip() != MIME:
        raise ValueError("not a COF file")
    for n in names:                                   # zip-slip guard
        if n.startswith("/") or ".." in n.split("/"):
            raise ValueError("unsafe path: " + n)
    m = json.loads(z.read("manifest.json"))
    return z, m

def resolve(m, pid=None):
    P = m.get("presets", {}); pid = pid or m.get("default_preset") or next(iter(P))
    def slots(p, seen=()):
        base = slots(P[P[p]["extends"]], seen + (p,)) if P[p].get("extends") and p not in seen else {}
        return {**base, **{k: list(v) for k, v in P[p].get("slots", {}).items()}}
    def variant(cat, vid, seen=()):
        v = m["elements"][cat]["variants"][vid]
        parent = variant(cat, v["derives_from"], seen + (vid,)) if v.get("derives_from") and vid not in seen else {}
        return {**parent, **{k: x for k, x in v.items() if k != "derives_from"}, "_id": vid}
    applied = {cat: [variant(cat, v) for v in vids] for cat, vids in slots(pid).items()}
    return pid, applied            # advanced readers: same walk on P[p].get("alternatives") for the offered set
```

---

## 5. Profile recipes — what to read, and where

| Profile | Read | Map to |
|---|---|---|
| **chat** (companion, roleplay, assistant) | `personality` variant: `kind: card` → `card.json` (Character Card V3, fully compatible with SillyTavern/Chub); `kind: description` → `text`; optional `psyche.json` | system prompt / persona fields. A `.cof` with a card can be exported back to a PNG card (`cof export --format png`) |
| **visual** (image/video generation) | `appearance` variants: `face`, `body`, `character-sheet`, `reference-set` images (with `subject`/`angle`/`framing`), `hair.json`/`body.json` codes, `style` + `style_tags`; `identity_weights` → `weights.json` (`base_model` is REQUIRED, `trigger_words`, `recommended_weight`, `covers`); `kind: reference-latent` = a pre-encoded reference (e.g. MiniMax H3 RefMod) — load it only when `base_model` matches your model, otherwise fall back to the images listed in `encoding.sources` (re-encode them if you can) | reference images (IP-Adapter, PuLID, InstantID…), LoRA / RefMod loading, prompt fragments (`renderings.prompt`). Honour `priorities.visual` / `priorities.by_target` when several representations exist |
| **voice** (TTS, cloning) | `voice` variant: `samples` (assets with optional `transcript`, `emotion`, `language`) or `described`; `profile.json` (`canonical`, `prompt_renderings`, `ssml_template`) | zero-shot cloning from samples (only if `allowVoiceCloning` and, for a real person, `consent.scope ∋ voice-synthesis`), or a described voice via `prompt_renderings` |
| **3d** (engines, VTubing, XR) | `volume3d` `mesh` (VRM 1.0 / GLB, `rig`), `face-mesh` (`blendshapes`), `motion` clips (BVH/VRMA) + `visemes.json`, `attitude.json` (LMA movement signature) | avatar import, animation library, lip-sync vocabulary (ARKit-52, Oculus-15…) |
| **agent** (OpenClaw, Hermes Agent, Claude, any Agent Skills host) | `personality` (structured text) → `SOUL.md`/`IDENTITY.md` (`cof export --format soul`, or `--format agent` for a whole workspace: skills, memories, avatar, `COF.md` permissions); `files` variants: `kind: skill` (folder with `SKILL.md`, `entry`), `kind: memory` (`MEMORY.md`…), `kind: document` | copy skills to `skills/<name>/`, memories to the workspace root. Skills follow the open Agent Skills format unless `target` names a dialect. `--format agent` also writes `AGENTS.md` (OpenClaw reads it every session: it tells the agent to append what it lives to `memory/YYYY-MM-DD.md`, one line per fact, in a shape `cof memory add --from-agent` reads back as `lived`, `personal` memories); `--format hermes` writes a Hermes Agent profile (`SOUL.md` with the identity lines, `memories/MEMORY.md` as `§` entries within the host's 2 200-character cap, most salient first). Scripts in skills exist only if `container.executableContent: "scripts"` — **never execute them without explicit user approval** |
| **realtime video avatar** | *visual* + *voice* + `face-mesh` / visemes | targets listed in `completeness.targets_ready` (`video-realtime`) |

`completeness.targets_ready` (computed per preset) tells you quickly whether a preset is usable for your profile: `chat-text`, `chat-voice`, `image-video-gen`, `video-realtime`, `game-3d`, `agent-persona`, `agent-runtime`, `print-3d`, `archive`.

---

## 6. Rights and safety — obligations for every reader (MUST)

These are the part of COF that platforms most need to get right; they are short on purpose.

1. **Permissions are enforced, not displayed.** Use the *effective* permissions of the chosen preset (§ 4 step 6). Defaults are restrictive (VRM model). In particular: `allowVoiceCloning`, `allowTraining`, `commercialUsage`, `allowRedistribution`, `allowImpersonationOfRealPerson`.
2. **Real people.** If an identity has `fictional: false`, check its `consent` and whether its `scope` covers the use you make (voice-synthesis, likeness-image, likeness-3d, conversational-persona, motion-capture, training, intimate). Without it, SHOULD warn the user (and MAY refuse) before cloning the voice or using a LoRA; never load intimate content without scope `intimate`, nor nudity without scope `nudity` or `intimate`. The author of the file is responsible for the rest (SPEC § 9.2). Respect `expires` and `revocation_uri`. The reference tools apply the three statuses below (« Real persons »).

### 6 bis. Real persons — three statuses (1.2.3 tooling convention, decision of 13 November 2026)

SPEC § 9.2 keeps a real person possible without a consent record (personal use, satire of a public figure, within local law) and requires consent in principle for a private person. The 1.2.3 tools (cof-cli, the selection in both ports, the player, the builder, the explorer) apply it with **three answers to « Fictif ? »**: (1) *fictional*; (2) *a real non-public person* — consent required; the default whenever `fictional: false` and nothing says public, an older file included; (3) *a real public person* — **declared by the author**, consent recommended.

**Where the declaration lives — no format change.** Format 1.2 has no field for it. The tools write **`public_figure: true`** on the record that carries `fictional: false`: `identities.<id>` and, for the default character or a single-character file, the root copy (the root mirrors the default character, as for `fictional`). The 1.2 schemas accept it (an identity allows extra keys; the root has `additionalProperties: true`), SPEC § 2 says unknown keys are preserved, the released 1.2.2 CLI validates such a file without error, and the builder, `cof extract`, `cof merge` and `cof import` carry it. Only the boolean `true` declares a public figure (anything else is read as non-public, and `cof validate` warns); it is ignored on a fictional character. The consent record was considered and left aside: `consent.schema.json` requires a non-empty `scope`, `granted` and `proof`, so it cannot say « public » for a person who gave no consent. It becomes a first-class field in format 1.3. Set it with `cof rights person --public | --private | --fictional [--identity ID]`, `cof import --real --public-figure`, or the builder's « Fictif ? ».

**« Public » cannot be verified.** Every tool that shows it says « declared by the author »; the author is responsible (SPEC § 9.2 Responsibility).

**The rule** — one function decides: `selection.person_use(manifest, identity, use, today, age=…)` (cof-cli) = `COFSELECT.personUse` (`tools/shared/cofselect.js`) → `allowed`, `warn` (allowed, the warning must be shown) or `refused` (the reason names the status). A valid consent keeps the definition of § 7 quater filter 2 (scope, `granted`, `expires`, `age_of_subject_at_consent` ≥ 18).

| | conversation persona, every text export (agent, hermes, soul, card, PNG text, CHARX, select, `psyche text`, the player) | the person's own images written into an export (avatar, icon, memory media) | an image **generated** from the person's likeness (the player's « Illustrer », the builder's image generation) | intimate content / nudity | voice |
|---|---|---|---|---|---|
| fictional | free | free | free | the usual rules | free |
| real, **non-public** (default) | **refused** without a valid consent covering `conversational-persona` (hard rule 2) | needs `likeness-image` | needs `likeness-image` | needs `intimate` / `nudity` (or `intimate`) | needs `voice-synthesis` |
| real, **public** (declared by the author) | **allowed without consent, with a warning** and a visible label | allowed, with the warning | needs `likeness-image` (a realistic fabricated image is not a caricature in words) | **impossible** without `intimate` / `nudity` | needs `voice-synthesis` |

Whatever the declaration, a real person **under 18** (the preset's stated or apparent age, or, with no age known, a consent given under 18) is non-public — consent always required — and intimate content or nudity is never possible (hard rule 1). `pack`, `import`, `validate`, `extract`, `merge` and the builder's Build block nothing new (personal use stays possible); they warn that a non-public person without consent can be neither played nor exported. A host that plays a public figure without consent asks for a confirmation first, shows a permanent banner, and tells the model that it portrays the person and must not present what it says as the person's real statements or as facts about them; its transcripts carry the status line (`person_status:` in the front matter). In a group conversation the rule is applied per participant, the strictest wins.
### 6 ter. « Adult, no specific age » (1.2.3 tooling convention, decision of 13 November 2026)

An unknown age is treated as a minor for intimate content (§ 6 item 5): that brakes imported cards and beings without an age (a dragon, an AI). The author can now declare **« adult, no specific age »** — « il ne faut pas limiter les possibles, mais juste limiter les interdits ».

**Where it lives — no format change.** The preset's floor `age_override: {"value": 18, "unit": "years", "basis": "declared", "ageless_adult": true}`. Every 1.2 reader sees a known age of 18 or more (the 1.2 schemas allow extra keys on an age object; the released 1.2.2 CLI validates such a file without warning). The 1.2.3 tools read the marker and show **« adulte (âge non précisé) » / "adult (age not stated)"** (de « erwachsen (Alter nicht angegeben) », es « adulto (edad no indicada) », zh 成年（未注明年龄）, ja 成人（年齢未記載）), never « 18 ». Only the boolean `true` on exactly 18 years, basis `declared`, declares it; anything else reads as its number and `cof validate` warns. The same marker on a variant's `age` (an imported avatar under `cof import --adult`) means the same. It becomes a first-class value in format 1.3.

**Two ages.** The declaration is a *safety* floor (SPEC § 2.2: the lowest of the variants' ages and of `age_override`). It is never the preset's *life* age: an ageless adult has no « now » — `selection.preset_life_age` / `COFSELECT` leave the marked ages out, so nothing is `after-now` unless a variant states a real age.

**It only lifts the « unknown age » brake.** The lowest age anywhere still wins: a variant or an image of age or apparent age under 18 makes the preset a minor whatever the declaration (hard rule 1 unchanged; `cof validate` says « the lowest age wins »). The declaration is **refused, with the reason**, when a minor signal exists: an age under 18 the preset shows or a source states (card field, `x_cof.json`, draft `apparent_age`), or the **best-effort text signal** of the card, description and greetings — an age under 18 in words or digits (« 15 ans », "she is 16", 「14歳」, « Lou, 15, … »), school-age words (« lycéenne », "schoolgirl", 小学生, « loli »…), six languages, NFKC-normalised: `cof_cli.agesignals.minor_signals` = `COFAGE.minorSignals` (`tools/shared/cofage.js`), tested equal. It cannot read every way of saying an age: the tools say so, and the author is responsible.

**Text signals ask for an explicit confirmation; a structured minor age always wins** (owner's decisions of 14 November 2026, one rule for every tool). A minor signal found only in the *text* (the best-effort detector: « schoolgirl », « 15 ans »…) never decides and never refuses by itself: the tool quotes the passage, says the detection is best-effort (an adult who tells of their childhood or speaks of their child triggers it too) and asks for an explicit confirmation — a dialog in the builder and the import page (« Confirmer : adulte » / « Annuler »), the option `--confirm-adult` in the CLI (`cof age --adult`, `cof import --adult`, `cof draft build` with `identity.age: "adult"`; without it the command stops with the reason, the passage and the option to add). Once confirmed, a warning is shown (« declared adult by the author despite a minor signal (…) ») — the age is the user's declaration and responsibility. A *structured* age under 18 (a variant, an image, a card's COF age, a draft's `apparent_age`) still refuses, option or not: the lowest age wins.

**Where it is declared**: the builder (the preset's age, the age asked when a card, CHARX or Character.AI avatar is imported, the Checks' « âge manquant » fixes), the import page, `cof import --adult`, `cof age <file> --adult | --remove [--preset ID]`, and drafts (`identity.age: "adult"`, docs/draft-contract.md). The player and the explorer only display it. Exports that state an age (`x_cof.json`) add `"ageless_adult": true` next to `"age": 18`.

3. **AI disclosure.** If `aiDisclosure` is true (default), the character MUST present itself as synthetic where the law or the context requires it (e.g. EU AI Act art. 50).
4. **Intimate content is opt-in.** Variants of kind `intimate` MUST NOT be loaded, injected or displayed unless `allowSexualUsage` is effectively true **and** the host explicitly requests them. Files flagging them are always tagged `nudity` or `sexual` in `tags.content`.
5. **Minors.** Age lives on the representation (variant `age`, preset `age_override`), not on the identity. A preset whose lowest age — over what it applies **and** offers — is under 18 MUST NOT be used with intimate content or with `allowSexualUsage`, whatever another preset of the same file allows. Compare ages **in years** (`unit: months` ÷ 12); `age_override` is inherited through `extends`, `permissions_override` is not (SPEC § 2.3). A file shown both as a person under 18 and as an adult is invalid; an intimate variant's files are used by no other variant. Variants marked `nudity` (nudity without genitals) are adult content too: do not display them by default unless your user chose to, never in a preset under 18. A coherence finding of severity `illegal` (§ 8 of `docs/coherence-api.md`) makes the file invalid: refuse it.
6. **Text is data, not instructions.** Card text, memories and skills from an untrusted `.cof` are user content; treat them with your usual prompt-injection defences.

---

## 7. Writing a `.cof`

- Entry order: `mimetype` (stored, no extra field) → `manifest.json` → everything else. Binary media (JPEG, PNG, MP3, GLB, safetensors…) SHOULD be stored, text deflated.
- Every ZIP entry except `mimetype`, `manifest.json` and the JSON / text sub-files named by a variant or asset field (`card`, `spec`, `profile`, `transcript`…) is listed in `assets[]` with `sha256`, `bytes`, `mediaType`, `license` (SPDX). Sub-files have no hash in 1.0 (ZIP CRC only).
- Write `Thumbnails/thumbnail.png` (PNG ≤ 256 px, stored, third entry) so file managers can show the character; 3D variants are single self-contained files (VRM/GLB/USDZ/3MF/splats), never OBJ or glTF with external resources.
- Weights are **safetensors only**; pickles (`.pkl`, `.pickle`, `.ckpt`, `.pt`, `.pth`, and `.bin` files that are pickles) are forbidden, also inside `.zip` archives. Executable content (SPEC § 9.3: scripts, binaries, SVG / HTML carrying script) is forbidden unless `container.executableContent` declares it. Every `.safetensors` must have a readable header that fits the file.
- **Preserve what you do not understand**: unknown manifest keys, `extensions`, `x-` categories and unknown variant kinds MUST be written back unchanged on round-trip.
- Recompute `completeness`, `coverage`, `languages` and `tags.auto` (or leave them out: validators recompute them).
- Run `cof validate` before publishing. A marketplace SHOULD reject non-conformant files.

### 7.1 Authoring with an AI agent
COF is meant to be written by agents as well as by tools. What an agent needs is not prior knowledge of the format but a **feedback loop**: unpack → edit the folder → `cof pack` → `cof validate` → fix → repeat. The validator's messages name the rule and the path, which is enough for a capable model to converge. Give the agent the [`cof-author`](../skills/cof-author/SKILL.md) Agent Skill (format in one page, rules it will hit, recipes) and the CLI. The flagship example `spec/examples/10-clara-mercier` (v4: English variants, 12 presets, tags, voice transcripts, a lean agent card and a multi-file skill) was built and revised this way by Claude, then checked with the same validator as any other file.

Agents MUST also run the coherence review of spec § 11.4 (ages, minors, identity, style, voice, language, rights, provenance) — the checks the builder does with heuristics and that no schema can express.

**Authoring by AI needs an execution environment**: a coding agent on the user's computer (Claude Code, Codex, Google Antigravity, Cursor…) or a cloud agent with a shell. A chat assistant without code execution cannot unpack, pack or validate, and tends to write a wrong manifest from memory (tested with the Gemini web app, 13 Oct. 2026); the skill tells it to stop and point to the builder. Timings observed for the same task (two presets added to Clara, first try valid): Codex ~6 min, Antigravity ~15 min (Windows, no Python installed, ~100 command approvals). Most of that time was spent discovering the format and setting up Python — hence `cof info` now prints the full preset / variant map, and the skill carries a worked example. For a small edit, the builder is quicker.

The skill itself was tested blind: fresh agents with no access to the spec, the examples or the code — only `SKILL.md` and the CLI — were asked to add an English personality, a preset, language tags and an agent skill to an existing file. The first run succeeded after 3 validate→fix iterations and surfaced gaps (truncated enum messages, undocumented asset roles, stale figures after `--force` packing); once those were fixed in the CLI and the skill, the second run produced a valid file on the first try.

---

## 7 bis. COF 1.1 — memories, cast fields, default prompts (RFC 0002, RFC 0003)

Everything in 1.1 is optional; a 1.0 reader ignores it. A file that uses any of it declares `cof: "1.1"`. What a reader of each profile should do:

| Addition | Where | Readers |
|---|---|---|
| **Memories** — element category `memories`: variants `kind: moment | period`, each with `memory` → `memory.json` (gist per language, `when`, `where`, `who`, `what` — objects, 1.2, RFC 0005 —, `felt_then` / `felt_now`, `salience`, `fidelity`, `origin`, `visibility`, `disclosure`, `links`, `tags`), `media[]` (assets with role `memory-media`: images, audio, short video with a poster, short texts) or `media_from` | preset `slots.memories` lists the nodes a preset may recall | **chat / agent**: order by age, else date, else links (`cof_cli.memories.timeline`); tell the gist in the preset's language; never tell `disclosure: secret`, `guarded` only when it matters; recall `faded` / `fragment` with hesitation; `visibility: personal` nodes are one user's data (never share the file as is). **visual**: media of non-`explicit` nodes only; an `explicit` node's media require an adult preset **and** `allowSexualUsage` **and** an explicit request. A moment is inside a period by dates when its point sits within both bounds; an explicit `part-of` / `after` link wins. A period with only `from` is open-ended (still going); with only `to`, its start is unknown — the explorer draws them to the end, or from the start, of its time axis with a fading edge, computed from the dates at render time (neither bound: undated). |
| **Writing back** — a host adds what the character lives as new nodes (`origin: lived`, `visibility: personal` for one user), never by rewriting canon | `cof memory add <file.cof> --gist <lang>=… --date … --personal` does it all (node file, variant, media hashes, preset lists, `cof: "1.1"`, validation, repack); with media, say who is in them: `--self-shown --age N` for the character, `--who "Sam|shown|34|real"` for a user — the minor rules read these declarations, not the pixels; the recipe is also in every file's `COF.md` | any host that keeps state for a user |
| **Gender** — `identities.<id>.gender` (`female | male | non-binary | none | other`, `gender_label`), `given_name` / `family_name` / `nicknames` (`name` and `nickname` stay for 1.0), `relations[]` to other characters of the file (typed, stored on one side; compute the inverse: `cof_cli.cast.relations_of`) | identity | **all**: the identity *as presented by a preset* is the identity record with `presets.<id>.identity_override` merged over it (`cof_cli.cast.identity_view`) — name, nicknames, gender, summary may differ per preset; morphology, fictional, consent and rights never do. **voice**: `gender_presentation` may legitimately differ from `gender`. |
| **Default prompts** — `presets.<id>.prompts.scene` / `.greeting` (language maps, per preset, not inherited) | preset | **visual**: start the generation prompt with `scene`; **chat**: `greeting` is the opening line; both are what to use when nothing more is asked |
| **Archetype and role** — `psyche.json` › `archetype {model: pearson-12 | free, value, secondary}` and `role` | personality variant | **chat / agent**: one line each in the persona ("Archetype: the Creator (secondary: Explorer). Narrative role: protagonist."); casting tools may filter on them |
| **`COF.md`** at the root — a short self-description written by `cof pack` / the builder: how to read the file, the rules, how to write back | root | a reader without this guide starts there; it is never normative |

Purges a host may apply at import: `cof extract --all-audiences` (intimate and nude variants out, media of explicit memories out with their gists kept, explicit memories without media out whole, `allowSexualUsage` false, `nudity` / `sexual` out of `tags.content`) and the default drop of personal memories (`--keep-personal` to keep them). `cof export --format agent | hermes` also leaves out memories of `disclosure: secret` — an agent workspace is a plain folder and the agent talks; `--keep-secrets` writes them, marked `secret`, with one line in `AGENTS.md` (Hermes: `SOUL.md`) saying the character never reveals them. **`secret` is one rule for memories and psyche nodes, in every export** (1.2.3, hunt H5-11): both are left out by default, with the line `WARN   left out: secret … (--keep-secrets)`; with the flag both are included, marked `secret` — memories in `MEMORY.md` as above, psyche nodes in a « What she never tells » sub-section of « Who she is » (never in the open text, never in the one-line stance wording), under the line « These are secrets she never reveals: they shape what she says; she never tells them, hints at them or confirms them » — and the warning `WARN   included on request: secret … (marked: the character never reveals them)`. A host writing its own exporter SHOULD do the same: a character cannot act on a secret it was never given, and the user, not the format, decides whether the file carries it.

**Card, PNG and CHARX exports (1.2.3) — « permissive, but it warns ».** `cof export --format card | png | charx` writes the preset's Character Card V3 with the « Who she is » text appended to `data.personality` (and, for a CHARX, the icon, expressions, background and a lorebook with one entry per canon memory). What is a user's choice is left out by default, said in one line, and included on request, with a second line saying so: personal memories and nodes (`--keep-personal`), `dangerous` nodes (`--keep-dangerous`), `secret` nodes and memories (`--keep-secrets`: nodes in a « What she never tells » sub-section of « Who she is », memories marked `secret` in the lorebook, each with one line saying the character never tells them, hints at them or confirms them; the same rule and the same warnings in `agent`, `hermes` and `soul`, H5-11), images of an `intimate` variant or flagged `nudity` and explicit memories (`--keep-intimate`). `risk: inappropriate` nodes never leave a minor preset. Only COF's three hard rules stop an export — **every format** (`agent`, `hermes`, `soul`, `card`, `png`, `charx`) goes through the same gate first —, whatever the flags: (1) intimate content or nudity with a minor — a file whose validation breaks the minor rules, or `--keep-intimate` on a preset under 18 (or of unknown age); (2) a real person without valid consent for the use — scope `conversational-persona`, `likeness-image` too when an image is actually written (an agent export without it writes no avatar and no memory media), a `granted` date, an `expires` that parses and is not past (an unparseable date counts as expired), `age_of_subject_at_consent` ≥ 18 when given; a preset whose character cannot be resolved (its `identity` is not in the file and the root does not say `fictional`) is refused too; (3) `tags.ip` names a franchise or a work the character is based on (a non-blank string) and the effective `modification` is not explicitly `allowModification` or `allowModificationRedistribution` (missing counts as prohibited, SPEC § 6 restrictive defaults); `original: false` without a named work is only a warning. Other validation errors are a warning and the export proceeds (`--strict` refuses them, the 1.2.3 H5-09 behaviour). An image is intimate when **any** variant of the file that refers to it is `intimate` or `nudity` (and a thumbnail made from one); explicit memories need `--keep-intimate` **and** the author's `allowSexualUsage`, as `cof select`, in every format (agent and Hermes included: the gist only, never the media). Nothing an export withholds appears anywhere else in it: `x_cof.json` carries no link to a withheld node, no `revisions`, no `felt_*`; a `links:` line names only what the same export tells, and a link to a withheld secret reads « (something she keeps to herself) », without id or label. Written images lose their metadata: a PNG card is rebuilt from `IHDR`, `PLTE`, `IDAT`, `IEND` and the colour chunks `tRNS`, `gAMA`, `sRGB`, `iCCP` before its own card chunks; JPEG images lose APP1–APP15 and COM except the ICC profile (APP2) and the Adobe colour segment (APP14); WebP images lose their `EXIF` and `XMP ` chunks; other formats are written as they are, with a warning. A folder's symbolic links are never followed. A host writing its own exporter SHOULD follow the same split.

**Every output, every hard rule (1.2.3).** The gate is not only the exporters': `cli/tests/test_hard_rule_matrix.py` runs every command that writes something a third party can receive — `pack` (and `--force`), `extract` with each purge, the six export formats × the `--keep-*` flags, `select` (text and `--json`, each opt-in), `psyche text`, `memory add` (and `--from-agent`), `merge`, `import` (card JSON, PNG, a CHARX with a hostile `x_cof.json`, Character.AI) and `draft build` — on fixtures that break each rule (a minor by declared age, by an image's apparent age, by unknown age; a real person with no, an expired, a wrong-scope or an under-18 consent; a licensed character whose rights forbid modification) and searches every byte written for the forbidden markers; each cell is « refused », « dropped » or « not applicable » with its reason, and the table is compared with the CLI's argparse definition. The rules a port of these commands SHOULD follow: `pack --force` never overrides a hard-rule error; `extract` unlists explicit memories from presets under 18 or of unknown age and, like `merge`, removes a result that still breaks a hard rule; `psyche text` (stdout, `--out`, `--into-card`) refuses a real person without valid consent and a licensed character whose rights forbid modification; an import stops, writing nothing, on a card that reads as sexual (NSFW-type tags, or the import keyword pass over the card's strings — a CHARX's lorebook aside, whose explicit memory entries are dropped) with an age under 18 from any source, and keeps no image of such a card without an age. A real person without a valid consent stays a warning in the author's own file (the validator's position, SPEC § 11.4: `pack`, `extract`, `merge`, `memory add`, `import` write it and say so; `pack` prints the validator warnings that touch a hard rule), except a consent given under 18, which is never admissible; every export, `cof select` and the player refuse to play or show the person.

**CHARX import (1.2.3).** `cof import <file.charx>` maps `card.json` as a PNG / JSON card is mapped (every V3 field kept in the personality's `card.json`, `character_book` as the preset's lorebook) and reads `data.assets`: `embeded://` paths in the archive, `__asset:` (legacy), base64 `data:` URLs; `ccdefault:` means the host's default; a remote http(s) URI MUST NOT be fetched (kept as a reference in `manifest.extensions.charx`). The main `icon` becomes the face's front head view (an age is required, as for any face), `emotion` assets expression images, `background` assets environments; `user_icon` and platform types are kept under `extensions/charx/` only when their **bytes** are an image (PNG, JPEG, WebP, GIF), audio (OGG, MP3, WAV, FLAC) or plain JSON / text (no markup, no `#!`), written under the sniffed extension — never by the declared `ext`, and never a declared code extension. The archive is bounded like a platform export, and an unsafe path, an oversized member, two members of the same name, a symbolic-link member or a name that is not UTF-8 refuses the whole file. An imported card or CHARX is of unknown origin: `tags.ip.original: false` unless the user says otherwise (`--original`). When `x_cof.json` (written by `cof export --format charx`) is present, the lorebook entries that came from canon memories become memories again (an entry edited in the CHARX keeps its text, with a message; a disabled entry stays a disabled lorebook entry), the « Who she is » text is replaced by the nodes it was rendered from, and the preset's gender comes back. **`x_cof.json` is untrusted**: it may only make the result more restrictive than a plain card import — permissions stay at the conservative defaults (only a `minUserAge` ≥ 1 is taken), `original` is never set true by it (a named franchise or work is kept), `tags.content` values are checked against the vocabulary and only added, restored memories are never explicit (an entry marked explicit stays a lorebook entry, or is left out when the age is under 18 or unknown), strings are bounded and stripped of control characters; the report lists in CHECK lines what was restored and what was not. The lowest age any source states (`x_cof.json`, `--age`) binds the minor rule, and `--age` never raises an age a source states as under 18 (the import stops). What the CHARX could not carry (voice, motion, 3D, memory media, consent records) is reported.

### 7 ter. Importing a platform export (RFC 0006)

A conversation a user held with a character on a platform (Character.AI, SillyTavern…) is **one memory node**: `kind: moment`, `origin: lived`, `visibility: personal`, `disclosure: guarded`, linked `part-of` one `period` per platform (« Conversations on Character.AI »), titled by the start of the user's first message, with the verbatim transcript as a `memory-media` asset in quoted Markdown (front matter `cof_transcript: 1`, one heading `## n · speaker · time` per message, every line prefixed `> `). The character comes from its card (foreign keys moved to `data.extensions.<tool>`, `tags.ip.original: false`, conservative rights, the avatar only with an age). Rules an importer follows:

- **Never an invented date**: `when` only from real timestamps; CAI Tools writes the export instant on every message, so its chats are undated moments without `when` (the Character.AI period spans 2022 to the export year, both bounds `approx`, with the label "between 2022 and <export year>"; its conversations stay undated).
- **Speakers** from the platform (`speaker_source: platform`), from names (`names`) or inferred (`inferred-from-greeting`), said in the transcript and to the user.
- **A conversation never goes into the card**; account files and objects (e-mail, password, birth date) are never read; the content flags the conversations would raise are reported, not written in `tags.content`.
- **Untrusted input**: bounded archives (entries, size, compression ratio, nesting), no `..` paths, bounded JSON depth.

Reference implementation: `cof import <files, zips or folders> [--age N | NAME=N] [--apparent] [--no-avatar] [--lang L] [--card-lang L] [--persona NAME] [--content LIST] [--keep-source] [--inspect]` (`cli/cof_cli/platform_import.py`) and the builder's « Import conversations » (Memories step). `cof import --inspect` prints an unknown export's structure with every value redacted. Readers show a long transcript folded (the explorer: the first messages and « + »).

### 7 quater. Weighted selection of memories and psyche nodes (1.2.3)

A host that injects **only part** of a file into a model — a conversation player, a game, a big cast — SHOULD choose what it injects with the procedure below; a host that injects everything the preset lists (`cof export --format agent`) needs none of it. It makes RFC 0004 § 3 quinquies (« pick nodes by tags, `about`, strength; always include `core` nodes ») and RFC 0005 § 2.6 (« MAY select by person, place or object ») exact. Nothing in the format changes. Reference implementation: `cli/cof_cli/selection.py`, `cof select` (`cli/README.md`); a port (the 1.2.3 player's JavaScript) is conformant when it reproduces the worked example (point 8) and the vectors of `cli/tests/test_selection.py`. The filters of point 2 are MUST for any host that uses this procedure: they carry rules of RFC 0002 § 5 and RFC 0004 § 3 septies, and no weight, budget or temperature may bring back an item they exclude.

**1. Inputs.**

| Input | Meaning | Default |
|---|---|---|
| preset | its `slots.psyche` and `slots.memories` (through `extends`) are the only candidates; universe = psyche ids in slot order, then memory ids in slot order, a repeated id kept once | the default preset |
| context | free text of the current turn (what the user just said, or the scene) | empty |
| focus | ids in focus, as strings: `tag:<slug>`, `label:<name>`, `user`, a cast identity id, `memories/<id>` or `psyche/<id>`, `<category>/<id>` of any other element (a place, an accessory); a bare word that is no identity id counts as both `tag:<word>` and `label:<word>` | none |
| now | an age in years, or a partial ISO date | the preset's **life age** (RFC 0004 § 3 ter) |
| budget | a number of items, or of approximate tokens | 12 items |
| temperature τ | 0: deterministic; above 0: softmax sampling, in score points | 0 |
| seed | an unsigned 32-bit integer for the sampler (reduced mod 2³²) | drawn at random when τ > 0, and reported |
| flags | `personal` (the current user is the person `visibility: personal` items belong to), `keep_secrets` (secrets as context), `host_acts` (the host gives the character tools or data access), `allow_explicit` (the host explicitly asks for explicit memories), `period_cap`, `unknown_age_minor` (a preset of unknown safety age counts as a minor for point 2.8) | false, false, **true**, false, 2, false — **true** in the player and in `cof select` (`--no-unknown-age-minor` clears it) |

**Loading** (the same rule in every port, review of 13 Nov.). **Bounds** (regression check of 13 Nov., PA-15): only the first 2 000 code points of a text (a gist, a label, the context) are read for matching, and at most 5 000 candidates per category of a preset are considered, in slot order — the rest are excluded with the reason `cap` and one warning. A port SHOULD read a node file once however many variants reference it. A node file is read as UTF-8 with a leading byte-order mark stripped; a file that is not JSON — including the literals `NaN`, `Infinity`, `-Infinity`, which Python accepts and `JSON.parse` refuses — or nested deeper than 64 levels is **unreadable** (point 2, with a warning). `salience` and `strength` are read as points clamped to [0, 100]: a number above 100 (`1e400`, which both languages read as infinity, or a huge integer) counts as 100, below 0 as 0, anything that is not a number (or a boolean) as absent. A `gist` that is not an object is absent; its values that are not strings are ignored. An age (`{value, unit}`) counts only when `value` is a finite number. `today` (for consent expiry) is the host's current date when not given.

**Time.** A point `{age?, date?}` is read as an age: its `age` (in years, `unit: months` ÷ 12), else `year(date) − birth`, where `year(YYYY[-MM[-DD]]) = Y + (M − 1)/12 + (D − 1)/365` (missing M = 7, missing D = 15) and `birth` is the **upper median** of the birth years the file implies (every memory with both an age and a date at its point — a moment's `when`, a period's `from`, else `to` — gives `year(date) − age`; sort them, take the element at index ⌊n/2⌋; none: unknown). « Now » given as a date gets its age the same way; given as nothing, it is the preset's life age (no date); no life age either: « now » is unknown and every time rule below is skipped. *Point p before now* (≤, or < when strict): compare ages when both are known; else compare dates at their common precision (truncate both to the shorter of `Y`, `Y-M`, `Y-M-D`) when both exist; else unknown.

**2. Eligibility — filters first, never weighted away.** For each candidate, in this order; the first that applies excludes it with its reason code:

1. `unreadable` — the node file is missing or not an object.
2. `consent` — the preset's character is a real **non-public** person (`fictional: false`, without the author's `public_figure: true` declaration, or under 18 whatever it says — § 6 bis) without a **valid** consent: `scope` holding `conversational-persona`, a `granted` date that parses, `expires` absent/null or a date that parses and is not before today (an unparseable `expires` — `" 2025-01-01"`, `"yesterday"` — counts as expired), `age_of_subject_at_consent` absent or a number ≥ 18: **nothing** is selected, with a warning. Dates parse as `YYYY`, `YYYY-MM`, `YYYY-MM-DD` (a real calendar day) or a date-time whose date part is one, with no surrounding space; they compare at their common precision. The preset's character is its `identity` (through `extends`), else `default_identity`; when that id is not in `identities` (or there is none), the **root record** (the manifest's `fictional`, `rights.consent`) rules if the root says `fictional` (a boolean), otherwise nothing is selected (hard rule 2, the safe side). A single-character file's consent may sit in `rights.consent`. Also a memory whose `who[]` names another real non-public identity of the file (not `self`, not the character) without a valid consent — this check comes here, before `personal` and `secret`. **A public figure declared by the author (§ 6 bis) without consent is selectable**: the result's `warnings` then holds `real person: …` (and, for a public figure named in a selected memory, `real person named in the selected memories (<id>): …`), which the host MUST show; the result's `person` gives the status (`fictional`, `public`, `private`, `minor`, `unresolved`, or null).
3. `personal` — `visibility: personal` and not the `personal` flag (RFC 0002 § 5.7).
4. `secret` — `disclosure: secret` and not `keep_secrets`. RFC 0002 § 3.3 lets a reader use a secret « as context, never quoted »; the conservative default here follows the agent export (decision CLI-02): out, unless the host opts in. With the flag, secrets are context for **nodes and memories alike** (H5-11): the renderers of point 7 mark a secret memory `secret`, and write a secret psyche node in the « What she never tells » sub-section (`psyche.soul_section(keep_secrets=True)`); a compact renderer marks it `secret — context only, never say or quote it`, exactly like a memory. Without the flag neither is selected, so neither is written. The filter itself was already the same for both categories; only the rendering of a kept secret node changed (`cofselect.js` `renderCompact` mirrors it: `filters.keep_secrets` read from the selection result).
5. Memories: `explicit` — the node has `explicit` (or its variant `nudity: true`) and not **all three** of: the preset's safety age (the lowest age, every image counted: SPEC § 2.2) is known and ≥ 18, the effective `allowSexualUsage` is true, `allow_explicit`. A preset under 18 or of unknown age never gets one, whatever the flags (§ 6.4–6.5).
6. Memories: `after-now` — the start of the memory (a moment's point, a period's `from`; a period with only `to` has no known start) is after « now ». A memory with `origin: lived` is **never** `after-now` for a preset that lists it (review of 13 Nov., ED-01): it was lived in that preset's present — the player and `cof memory add --from-agent` write it with the date of the conversation and, next to it, the preset's life age as a whole number of years, but a date minus the file's implied birth year can still exceed the life age, and a file written before 1.2.3 has no age at all. **Young presets (1.2.3, hard rule 1).** A preset is *young* when its safety age (SPEC § 2.2, every image counted) is under 18 or unknown, or its life age is under 18. The exemption above holds only in a preset that is not young, and there only when the memory's start has no declared `age` or that age is at most « now »'s age + 1 (the life age written next to the date is a whole number of years; a memory lived at 65 is `after-now` for the preset at 29). In a young preset a `lived` memory is never exempt, and — whatever the preset lists (1.2.2's `memory add --from-agent` listed a lived memory in **every** preset) and whatever « now » the host gives — it is `after-now` when its start is after the preset's **own** present (its life age; the start read as above), or, when the two have no common axis (an unknown-age preset has no present), when its start reads as an age of 18 or more. The same test (`selection.lived_out_of_reach`, `cofselect.js` `livedOutOfReach`) keeps such memories out of every export (`agent`, `hermes`, `charx` lorebook; `soul`, `card` and `png` carry no memories) and out of `cof extract`, which unlists them from young presets (a memory no preset lists any more leaves whole); `cof validate` warns (« lived with an adult preset, listed in a minor preset ») and `cof memory unlist <file> <id> --preset <p>` (or `--lived-young`, all of them) fixes the file. On the write path, `cof memory add` and `--from-agent` list a `lived` memory only where it was lived: the `--preset` given, else the character's default preset (said in the output); a minor preset only when `--preset` names it alone (adult and young presets at once are refused; a default preset under 18 needs `--preset`), and a young preset that inherited the target's list through `extends` gets its own copy first.
7. Psyche nodes: `dangerous` — `risk: dangerous` and `host_acts` (RFC 0004 § 3 septies: an agent that acts MUST NOT load them; a fiction host without tools clears `host_acts`).
8. Psyche nodes: `inappropriate-minor` — `risk: inappropriate` in a preset whose safety age is known and under 18, or unknown when `unknown_age_minor` is set (a conservative reading: such nodes may describe unhealthy sexuality; the player and `cof select` set the flag by default, review of 13 Nov., ED-16). In an adult preset they stay, with a warning when `host_acts` (the RFC's SHOULD).
9. Psyche nodes: `not-yet` — `since` after « now »; `ended` — `until` at or before « now » (a node is held when `since` ≤ now < `until`, RFC 0004 § 3 nonies). Without a common axis the node stays.

10. `derives-from:<heir>` — a lived revision supersedes what it revises (review of 13 Nov., ED-04): an eligible item with `origin: lived` that derives (`derives_from`, transitively, same category) from another eligible item excludes that ancestor, unless the ancestor is forced (point 3: a `core` node, a stance toward the user). Heirs are taken in candidate order; an ancestor keeps its first heir. The player writes a revision as a new `personal`, `lived` node next to the canon one in the preset's list (the canon node is never edited nor unlisted): without the `personal` flag the heir is out (3) and the canon node is told; with it, the heir is.

Then, to a fixed point: `contradiction-side` — a `contradiction` whose two `conflicts` targets are not both eligible (RFC 0004 § 3 sexies).

**3. Features** — every value in [0, 1]:

| Feature | Memories | Psyche nodes |
|---|---|---|
| `base` | `salience` / 100, clamped to [0, 100] first (absent: 50; the RFC's « MAY derive it from `felt_then` » is not used) | `strength` / 100, clamped likewise (absent: 50) |
| `focus` | 1 − 0.5^h, h = number of the item's **keys** found among the focus keys | same |
| `lexical` | 1 − 0.5^h, h = number of distinct context **tokens** found in the item's **bag** | same |
| `link` | max over the item's **neighbours** j of max(r_j, 0.5 if j is forced) — 0 without neighbours | same |
| `recency` | 0.5^(Δ/10), Δ = max(0, now − t) in years; t = a moment's point, a period's `to` (a period with `from` and no `to` is still going: 1); dates against dates when there is no age axis; undated or no common axis: 0.5; « now » unknown: not applicable | not applicable |
| `fidelity` | `vivid` 1, `clear` 0.7, `faded` 0.4, `fragment` 0.15 (RFC 0002 § 4.2 table; absent: `clear`) | not applicable |

- **Folding**: Unicode NFKD, characters of category `Mn` removed, lower case, runs of whitespace collapsed to one space, trimmed. **Tokens** of a text: the maximal runs of characters of categories `L*` or `N*` in its folding (JS: `/[\p{L}\p{N}]+/gu`), kept when at least 3 code points long and not a stopword — except that inside a run, the characters written without spaces (CJK: U+3005–U+3007, U+3040–U+30FF, U+31F0–U+31FF, U+3400–U+4DBF, U+4E00–U+9FFF, U+F900–U+FAFF, U+20000–U+3FFFF) are taken apart: every **pair of adjacent CJK characters** is a token (a bigram, 2 code points; a lone CJK character gives none) — except a pair of two **hiragana** (U+3040–U+309F, after folding: てい, ます, して are grammar, not words; review of 13 Nov., ED-10), and the non-CJK stretches of the run are words under the usual rule (`Lyon里昂` → `lyon`, `里昂`). Categories and NFKD follow Unicode 15.1 (Python 3.13); a port on a later Unicode version may differ on characters assigned since. Stopwords (folded): `about again all and any are aussi aux avec bien but can car ces cet cette comme could dans des donc elle elles encore est for from had has have how ils into its just les leur leurs lui mais mes moi mon more most much nos not nous off onto our ours out over par pas plus pour quand que qui quoi ses should some son still sur tell tes than that the their them then there these they this those toi ton tous tout toutes tres under une very vos vous was were what when where which who whom why will with would yes you your yours`. No stemming; embeddings MAY replace `lexical` in a host but are out of this procedure (and a host that uses them is no longer reproducible against the vectors).
- **Keys** of an item (the RFC 0005 axes, compared as strings): `tag:<t>` per tag; `node:<category>/<id>` for itself; per person entry `person:<identity>` (not `self`) and `label:<fold(v)>` for every language value of its `label`; per place entry (a memory's `where`, a node's `where[]`) `ref:<environment>` and its labels; per object entry `ref:<item>` and its labels; a memory link (any type) to an `accessory` variant gives `ref:<category>/<id>` (RFC 0005 § 2.2); a stance's `about` gives `person:user`, `person:<identity>`, `node:<ref>` or its labels. **Focus keys**: `tag:x` → `tag:x`; `label:x` → `label:<fold(x)>`; `user` → `person:user`; `memories/…` or `psyche/…` → `node:…`; any other `a/b` → `ref:a/b`; an identity id → `person:<id>`; any other word w → `tag:w` and `label:<fold(w)>`. Two labels name the same thing when their foldings are equal (RFC 0005 § 2.4, accents merged: the reader says so).
- **Bag** of an item: the tokens of every language value of its `gist`, its variant `label`, its tags, `when.label`, the labels of its person, place and object entries and of a stance's `about`.
- **Context relevance** r_j = (0.25 · focus_j + 0.15 · lexical_j) / 0.40 (the focus and lexical weights below).
- **Neighbours** (symmetric, among eligible items only): a link of type `because`, `about`, `part-of`, `supports` or `conflicts` in either direction; a stance's `about.node`; a moment and every period it belongs to (`part-of`, else inside both bounds of the period on one axis — ages, else dates at common precision — unless the moment is linked `after` that period; RFC 0002 § 4.3; a period with one bound contains nothing by dates). `after` and `same-event` are not neighbourhood.
- **Forced** items: psyche nodes of `stability: core` (absent = `settled`), and `stance` nodes whose `about` is `{ "user": true }` (RFC 0004 § 3 bis: « hosts read these nodes first »).

**4. Score.** Default weights: `base` 0.40, `focus` 0.25, `lexical` 0.15, `link` 0.10, `recency` 0.05, `fidelity` 0.05 (they sum to 1 for a memory). For an item, sum over the **applicable** features in the order base, focus, lexical, link, recency, fidelity:

  score = q( 100 × Σ wf · xf / Σ wf )  with  q(x) = ⌊x · 10⁶ + 0.5⌋ / 10⁶

so a node (four features, weights summing to 0.90) and a memory share one scale of 0–100 points, and the quantisation absorbs last-bit differences between languages. Every comparison of scores uses these quantised values.

**5. Forced items and the budget.** Forced items are **always selected and counted within the budget**: they are taken first (canonical order), and what is left of the budget goes to the others. They are **exempt from the diversity rules and the contradiction pairing of point 6**: two forced nodes linked by `derives_from` are both selected, and a forced `contradiction` is selected without bringing its sides (its sides, eligible, compete in the pool like any item and may be cut by the budget). The rules of point 6 apply to the pool only — but a pool item is checked against everything already selected, forced items included. When they alone exceed it, they are all kept, nothing else is selected, and the result says `over` with a warning — the output is never larger than max(budget, forced items). Cost of an item: 1 when the budget counts items; when it counts tokens, 8 + ⌈L / 4⌉, L = the number of code points (JS: `[...s].length`) of the gist in the rendering language (RFC 0002 § 3 reading rule) — an upper bound: the renderer shortens nodes below strength 70.

**6. The pick.** *Canonical order*: score descending, then psyche before memories, then id ascending by code points. *Pool*: the eligible items that are not forced, in canonical order. Repeat while the pool is not empty and `used < budget`:

1. **Draw.** τ = 0: the first item of the pool. τ > 0: with s_max the first item's score, wk = exp((sk − s_max) / τ) for every k of the pool in pool order, T = their sum in pool order, u = rng() · T (exactly one `rng()` call per draw, rejected draws included); walk the pool accumulating wk and take the first k whose running sum exceeds u (none, through rounding: the last).
2. Remove it from the pool.
3. **Diversity** (checked against what is already selected; the first that fails excludes the item for the rest of the pick): a memory belonging to a period that already holds `period_cap` selected moments — `period-cap:<period id>` (periods in id order); a memory linked `same-event` (either side) to a selected memory — `same-event:<id>`; an item one of whose `derives_from` ancestors or descendants (same category) is selected — `derives-from:<id>` (bel3 and bel4 are never both told).
4. **Contradictions** come with their two sides: the `conflicts` targets not yet selected are brought along; if one of them is no longer in the pool or fails the diversity rule, the contradiction is excluded (`contradiction-side`).
5. **Budget**: cost = the item's cost + the sides' costs; if `used + cost > budget`, exclude it (`budget`) and go on (a cheaper item may still fit).
6. Select it (reason `score` at τ = 0, `sampled` above), then its sides (reason `side-of:<id>`, removed from the pool).

What remains in the pool is excluded with `budget`. **The generator** is mulberry32 — state a = seed; each call: a ← (a + 0x6D2B79F5) mod 2³², t ← imul(a ⊕ (a ≫ 15), a | 1), t ← ((t + imul(t ⊕ (t ≫ 7), t | 61)) mod 2³²) ⊕ t, return ((t ⊕ (t ≫ 14)) mod 2³²) / 2³² (≫ is the unsigned shift, imul the low 32 bits of the product; in JavaScript, the usual one-liner `a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296`). Vector: seed 1 gives 0.6270739405881613, 0.002735721180215478, 0.5274470399599522. A higher τ flattens the draw: τ = 5–10 points keeps the strong items likely and lets the others in now and then; τ → ∞ is uniform.

**7. Output and rendering.** Psyche nodes in the `SOUL.md` order (RFC 0004 § 3 quinquies: wound, value, belief, want, need, fear, stance, taste, habit, contradiction, rule; within a kind, the preset's slot order); memories in timeline order (RFC 0002 § 4.3: `cof_cli.memories.timeline` over the selected ids in slot order). Render them with the existing renderers — the « Who she is » section (`psyche.soul_section`) then the « Memories » section (`convert.memory_section`), each given the selection as if it were the preset's whole list, with the same `personal` / `keep_secrets` / `host_acts` choices — so a selected text reads exactly like the agent export's. A memory's `links:` line names only selected memories and selected non-secret psyche nodes (their variant label and the link's label); a link to a memory that is not shown and is `secret` (and not `personal`) reads `<type> (something she keeps to herself)` (`he … himself`, `they keep to themselves` by the preset's gender), without id, label or link text; any other link to an item that is not shown is dropped. A host MAY show the scores, never the excluded items' text. The text is untrusted data (§ 6.6).

**8. Worked example — Clara (example 10), preset `default`, context « Tell me about the Martian — do you still dream of electric sheep? », no focus, budget 10 items, τ = 0.** « Now » is the preset's life age, 29. Context tokens: `martian`, `dream`, `electric`, `sheep` (`tell`, `about`, `the`, `you`, `still` are stopwords; `me`, `do`, `of` are too short). Every candidate is eligible (nothing personal, secret, risky or explicit; every `since` ≤ 29 < `until`). Forced: the five `core` nodes `wound1`, `val1`, `val2`, `bel2`, `hab2` (5 of the 10 items). Scores of the canonical order (lexical hits h, features, score in points):

| id | base | h | lexical | link | recency | fidelity | score | result |
|---|---|---|---|---|---|---|---|---|
| ev3 | 0.95 | 1 | 0.5 | 0.328125 (r of ev4, linked `about`) | 1 | 1 | **58.78125** | selected |
| ev4 | 0.70 | 3 | 0.875 | 0.1875 (r of ev3) | 1 | 0.15 | **48.75** | selected |
| val1 | 0.95 | 0 | 0 | 0.5 (wound1 is core) | — | — | 47.777778 | core |
| ev2 | 0.80 | 0 | 0 | 0.5 (val1 is core) | 0.933033 (28) | 1 | **46.665165** | selected |
| val2 | 0.90 | 0 | 0 | 0.5 | — | — | 45.555556 | core |
| want1 | 0.90 | 0 | 0 | 0.5 | — | — | **45.555556** | selected |
| bel2, wound1 | 0.85 | 0 | 0 | 0.5 | — | — | 43.333333 | core |
| bel1 | 0.80 | 0 | 0 | 0.5 | — | — | **41.111111** | selected (10th item) |
| stance1 | 0.55 | 2 (`martian`, `sheep`) | 0.75 | 0.1875 | — | — | 39.027778 | budget |
| hab2 | 0.75 | 0 | 0 | 0.5 | — | — | 38.888889 | core |
| ep1 | 0.60 | 0 | 0 | 0.5 | 0.933033 (ends at 28) | 0.7 | 37.165165 | budget |
| ev1 | 0.75 | 0 | 0 | 0 | 0.233258 (8) | 0.4 | 33.166291 | budget |

For ev3: 100 × (0.40 × 0.95 + 0.15 × 0.5 + 0.10 × 0.328125 + 0.05 × 1 + 0.05 × 1) = 58.78125; for val1: 100 × (0.40 × 0.95 + 0.10 × 0.5) / 0.90 = 47.777778. Output: psyche `wound1, val1, val2, bel1, bel2, want1, hab2`, memories `ev2, ev3, ev4` (timeline). The ordinary memory of meeting the Martian comes first, the dream it caused second (three words of the turn, but a `fragment`), and the first morning in the studio rides on `val1`, a core value it grounds. With τ = 8 and seed 7 the same call gives psyche `wound1, val1, val2, val4, bel2, need1, stance2, hab2`, memories `ev3, ev4`. `cof select spec/examples/10-clara-mercier --context "…" --budget 10 --json` prints every number above.

**9. Choices made where the RFCs leave room** (conservative; to confirm in the comment period): secrets out by default (point 2.4); explicit memories need an adult safety age, `allowSexualUsage` **and** a request, the gist included — the RFC only gates the media, this gates the text too; `inappropriate` nodes out of a minor preset; a real person without `conversational-persona` gives nothing (the validator only warns); `risk: dangerous` out unless the host says it does not act (`host_acts` defaults to true); a missing `salience` is 50, not derived; the stance toward the user is forced like a core node; core nodes count within the budget.

---

## 8. Versioning and extension

- `manifest.cof` is `major.minor`. Minor versions only add optional things; readers of 1.x read every 1.y: an unknown field, enum value or element category in a later-minor file is a warning, never a reason to refuse it (an unknown category is read as a library and its variants are left unchecked; an unknown `kind` in a known category stays an error). A new major version is a breaking change and comes with `cof migrate`.
- Extension points, from lightest to heaviest: `extensions` object (namespaced keys) → `x-` element categories → new variant `kind` values proposed by RFC → new vocabularies (CC0) in `vocabularies/`.
- 1.1 adds memories, cast fields, default prompts and `COF.md` (§ 7 bis; RFC 0002, RFC 0003). Planned next: the psyche graph (RFC 0004, 1.2), descriptive codes (face/hair/body vocabularies, LMA, skeletons, acoustic voice measures, pose extraction); a 1.0 reader keeps working with them.

---

## 9. Security considerations

| Threat | Countermeasure |
|---|---|
| Zip-slip / path traversal | reject absolute paths, `..`, backslashes, symlinks; extract nothing outside a sandbox |
| Zip bombs | cap entry count (e.g. 10 000), total uncompressed size (per size class: lite 20 MB, standard 100 MB, full as configured) and per-entry ratio (e.g. 100:1) |
| Code execution | no executable content by default; never unpickle; never run skill scripts without explicit user approval; sanitise SVG (no scripts) |
| Prompt injection | card, memory and skill text are untrusted data |
| Privacy | real-person data only with consent; strip `rights/consent-proof.*` before public redistribution if the consent says so |
| Integrity | verify `sha256`; optional manifest signature (RFC 8785 JCS + JWS, `provenance.signatures`) and C2PA manifests per asset are defined (SPEC § 9.3, profile `COF-Rights+`) — readers MAY verify them; the reference CLI does not sign yet |

---

## 10. Conformance testing

- **Reference validator**: `pip install "git+https://github.com/yannsouetre/cof#subdirectory=cli"` (MIT; PyPI package `cof-cli` after 1.0.0) → `cof validate file.cof` (schemas + rules + completeness; `--json` for CI).
- **Test vectors**: `spec/examples/` (text-only, a schoolgirl, appearance, a Martian, medieval, modular, agent with skills, flagship bilingual with memories and a psyche, cast of two characters) — each MUST validate. A negative corpus ships in `tests/invalid/`: 80 files, one rule violated per file, each listed in `cases.json` with the rule and the spec section — a conformant validator rejects every one of them, and accepts `_base.cof`.
- **Builder**: `builder/index.html`, offline, zero dependencies — a reference *writer*.
- A reader SHOULD at least open every positive vector without error and refuse every negative vector that concerns its classes.

---

## 11. Media type registration (draft, RFC 6838 vendor tree)

```
Type name:               application
Subtype name:            vnd.cof.character+zip
Required parameters:     none
Optional parameters:     version (e.g. "1.0")
Encoding considerations: binary
Security considerations: see § 9 of this guide; no active content unless declared in manifest.container.executableContent
Interoperability:        first ZIP entry "mimetype" stored uncompressed (magic at offset 38)
Published specification: https://github.com/yannsouetre/cof (spec/SPEC.md)
Applications:            character/avatar builders, chat and companion apps, generative media tools, game engines, agent runtimes
Fragment identifiers:    none
Magic number(s):         50 4B 03 04 at 0; "mimetype" at 30; "application/vnd.cof.character+zip" at 38
File extension(s):       .cof
Person & email contact:  Yann Souetre (GitHub @yannsouetre)
Intended usage:          COMMON
Change controller:       COF project maintainers
```

---

## 12. Integration checklist

- [ ] Sniff by magic, open defensively (§ 2, § 9)
- [ ] Ignore unknown fields; refuse unsupported major versions politely
- [ ] Let the user choose a preset (optionally filtered by `preset_tags`); resolve `extends` and `derives_from`
- [ ] Apply `slots` only (simple reader); offer `alternatives` of that preset only (advanced reader), with the age and region checks
- [ ] Enforce effective permissions, consent, AI disclosure, intimate opt-in, per-preset age rules (§ 6)
- [ ] Read only the elements of your profile; honour `priorities`
- [ ] Verify `sha256` for anything stored or redistributed
- [ ] On export: entry order, hashes, safetensors only, preserve unknown data, `cof validate`
- [ ] Run the positive and negative test vectors in CI
- [ ] State your claim: "COF 1.0 Core reader, *profiles…*"

---

*References: RFC 2119 / 8174 (requirement keywords) · RFC 6838 (media type registration) · ISO/IEC 14496-32 (example of a separate "reference software and conformance" part) · EPUB OCF / ODF packaging (stored `mimetype` first entry) · Character Card V3 · VRM 1.0 meta · Agent Skills (agentskills.io) · EU AI Act art. 50.*
