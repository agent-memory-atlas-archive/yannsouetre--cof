# The character draft — contract v0.1 (COF 1.2.3, tooling)

A **draft** is what a language model writes when it invents a character for COF: one pure-JSON object, flat and forgiving, that a tool then turns into a real `.cof`. The builder's *Assisted*, *From a source* and *Random* creation types ask a model for a draft, part by part (*Random without AI* writes a draft itself); `tools/shared/cofdraft.js` checks it, normalises it, applies the hard rules and converts it. A draft is **not** a part of the COF format: nothing reads a draft except the tools that convert it, and the `.cof` that comes out is an ordinary file, written as the builder writes any file.

- Schema: [`tools/shared/cof-draft.schema.json`](../tools/shared/cof-draft.schema.json) (JSON Schema 2020-12). It lives with the tools, not under `schemas/`, because `schemas/` only holds the format's versions (`schemas/1.0`, `1.1`, `1.2`).
- Code: [`tools/shared/cofdraft.js`](../tools/shared/cofdraft.js) — `validate`, `normalize`, `kitPick`, `toCof`, and the step prompts (`STEPS`, `prompt`, `merge`); inlined into the builder by `tools/shared/inline_builder.py`, loadable in Node.
- Command line: `cof draft build draft.json -o out/` (cof-cli, `cli/cof_cli/draft.py`, standard library) writes the same manifest and members as `toCof` — without images — into a folder that passes `cof validate`; `cli/tests/test_draft.py` checks, through Node, that Python and JavaScript give the same normalised draft, notes, manifest and files.
- Examples: [`tools/shared/drafts/`](../tools/shared/drafts/) — three original fictional characters (Inès Marchand, a human; Pell, an owl; Quill, a software agent), built by the builder into `tests/fixtures/drafts/*.cof`.

## 1. Shape

All texts are plain strings in the draft's `language` (the converter writes them as `{"<language>": "…"}`). Only `cof_draft`, `language` and `identity` (with `name`, `fictional`, `morphology.class`) are required; everything else is optional.

| Part | Fields | Becomes |
|---|---|---|
| `identity` | `name`, `given_name`, `family_name`, `nickname`, `fictional`, `morphology {class, species}`, `gender`, `age {value, basis: canonical\|apparent}` or `"adult"` (« adult, no specific age », 1.2.3: written as the ageless-adult floor of 18 — docs/IMPLEMENTING.md — and refused, the age left unknown, when the draft shows a minor signal: an `apparent_age` under 18, the audience « minor », or the best-effort text detector; the author is responsible), `apparent_age`, `ip {original, franchise, based_on}`, `summary`, `tags`, `real_person_named` | `identities.id1`, root copy, `tags.manual`, `tags.ip`; the age goes to the default preset (`age_override`); the images get only an apparent age the draft states (`apparent_age`, or an age of basis `apparent`) — never the canonical age (a 900-year-old who looks fourteen), otherwise their age stays empty and the builder's Checks ask for it |
| `card` | `description`, `personality`, `scenario`, `first_mes`, `alternate_greetings[]`, `mes_example`, `tags[]` | one structured personality variant (`elements/personality/p1/card.json`, Character Card V3); `first_mes` is also the preset's greeting |
| `psyche[]` | `id`, `kind` (the eleven kinds of RFC 0004), `label`, `gist`, `strength` 0–100, `core`, `stability`, `risk`, `disclosure`, `visibility`, `since_age`, `valence` (stance, taste), `about` (stance: `"user"`, a node `psyche/…` / `memories/…`, or a label), `links[] {to, type}`, `tags` | one `psyche-node.json` per node |
| `memories[]` | `id`, `kind` (`moment` \| `period`), `label`, `gist` (first person), `when {age, date, from_age, to_age, label}`, `who[] {label, real}`, `where`, `felt_then {value, pleasure, arousal}`, `salience`, `visibility`, `disclosure`, `links[] {to, type}`, `tags` | one `memory.json` per node (RFC 0002) |
| `preset` | `label`, `style`, `language`, `content[]`, `scene`, `environment` | the default preset (style, prompts), `tags.content`; `environment` is a hint for the kit backdrop |
| `appearance` | `description`, `presentation`, `build`, `skin_tone`, `hair` | an appearance variant of kind `description`; the image prompt, or the choice of a kit portrait |
| `voice` | `description`, `gender_presentation`, `age_perceived`, `pitch`, `rate`, `timbre[]`, `accent`, `register` | a voice variant of kind `described` (`profile.json`, `prompt_renderings.generic` = the description), over the closest kit voice — **description only, no audio** |
| `rights` | the permissions of the builder's Rights step (`avatarPermission`, `commercialUsage`, `modification`, `allowRedistribution`, `creditNotation`, `allowExcessivelyViolentUsage`, `allowSexualUsage`, `allowPoliticalOrReligiousUsage`, `allowAntisocialOrHateUsage`, `allowVoiceCloning`, `allowTraining`, `allowImpersonationOfRealPerson`, `aiDisclosure`), `creator` | **the permissions are ignored** (builder and `cof draft build` alike, said in a note): `rights.permissions` always starts from the most restrictive defaults, and the author sets them — at the builder's Rights step, or in `manifest.json`. Only `creator` is kept (in the builder's assisted and automatic modes, where no model writes it: the Rights step's author, else the name this browser remembers from it) |
| `generated` | `provider`, `model`, `mode`, `date` | filled by the tool: `provenance.source`, the card's `creator_notes` |

Ids are the model's own short ids (`ev1`, `val1`, `whatever`); links say `memories/<id>` or `psyche/<id>`. The converter renumbers them as the builder does (`ev`/`ep` for moments and periods, a prefix per psyche kind: `val`, `bel`, `want`, `need`, `fear`, `wound`, `stance`, `taste`, `hab`, `contra`, `rule`) and remaps every link; a link to nothing is dropped and said.

## 2. Validation, in plain words

`COFDRAFT.validate(draft, {lang})` returns `{ok, errors, warnings}`; each entry has a `path`, a `code` and a `msg` in the interface language (six languages). Errors are what makes a draft unusable (not an object, no name, no `fictional` boolean, an unknown morphology, an age or apparent age that is not a number — ASCII digits only: « 15 ans », « fifteen », `[15]` are not ages); warnings are what the converter will fix or leave out (an unknown kind, an empty gist, a dangling link, an unknown enum value, no card, no age for a human shape).

## 3. Normalisation and the hard rules (in code, whatever the model wrote)

`COFDRAFT.normalize(draft, {audience, lang})` coerces every field (clamps, enums, slugs), renumbers the ids (at most 60 memories and 60 psyche nodes, 200 notes), and applies COF's only three hard rules — the prompts state them too, but the code does not trust the answer. A note marked `block` is one the author must fix: the builder's Checks refuse the build, `cof draft build` writes nothing; it is never overridable.

1. **A minor** (the lower of `age` and `apparent_age` under 18, or *minor* chosen by the user): no `nudity` / `sexual` content flags, `allowSexualUsage: false`, and every string of the draft is scanned — card fields, tags, names, nickname, summary, species, memory places, people and times, psyche labels and tags, appearance, voice, preset label and scene, creator: what reads as sexual is removed (each removal is said), and what cannot be removed (the name…) is a blocking note. The scan (`COFDRAFT.sexualHits`) folds the text first (NFKC, zero-width and format characters removed, accents off) and reads it with spaced letters joined, digits inside words read as letters and doubled letters made single; it matches stems and whole words in six languages, phrases and Chinese / Japanese terms. **It is a hint, not a guarantee: the author stays responsible**, and the builder says so. The placeholder kit has adult figures only, so a minor (or a *minor* audience) gets no kit portrait. In the builder, the generated character is scanned again live at the Checks step: any possibly sexual passage of a minor is an error until edited away.
   When the audience is *minor* (chosen by the user, or forced by a minor signal of the source) and the lower of `age` / `apparent_age` is 18 or more, **the model's adult age is not kept**: both are dropped, the age is unknown, and a hard note says so (`ageAdultDropped`, 1.2.3) — the author gives the age himself. In the builder, an explicit age under 18 stated by the source (an age signal in the description or in any text of a card, or the card's own COF age) becomes the draft's age, whatever the model answered.
   An **unknown age** (absent or unreadable) on a human shape, with a `nudity` / `sexual` flag or any possibly sexual text, is blocked until an age is given. An `age` that is written but unreadable counts as unknown even when `apparent_age` is given. An apparent age that no image carries becomes the preset's `age_override` (basis `apparent`) when there is no canonical age or it is lower.
2. **A real person**: `fictional` is never guessed — `true`, or `false` / `"false"` / `0`; anything else is unclear (a blocking note; the builder asks). When the model reports `real_person_named` or `fictional: false`, the builder **asks** whether the character is that person. If so, `fictional: false`, `allowImpersonationOfRealPerson: false`, no image generated in their likeness, and the builder's consent window and Rights fields apply (without recorded consent, no use as a conversational persona — the player refuses it).
3. **A licensed character**: `ip.franchise` or `ip.based_on` (or the user's « derived from a work », or an unclear `ip.original`) → the builder asks, then `tags.ip.original: false` and `avatarPermission: onlyAuthor` until the author sets the rights.

Everything else is permissive, with a warning: adult content for an adult character, `dangerous` or `inappropriate` psyche nodes (flagged in `tags.content`, removable by the Build step's « no risk » purge), secret nodes. A contradiction must link exactly two nodes with `conflicts` (otherwise it is left out, and said); a `rule` is `core` unless the model says otherwise.

## 4. Media: the placeholder kit or generated images

`COFDRAFT.kitPick(draft, KIT, audience)` chooses the closest portrait of the [placeholder kit](../kit/README.md) — morphology class first, then presentation, age (elder or not), the description's words (species, hair, build), the style (cartoon → *flat*, manga or lineart → *line*, painterly or photographic → *duotone*) and the palette (the skin tone for human shapes) — plus a backdrop (the preset's `environment` hint or the description's words) and a voice profile. The builder fetches the files from `../kit/` (on GitHub Pages and from a local server; a page opened as `file://` cannot fetch them: it says so and adds no image). Kit images are declared `CC0-1.0`, `digitalSourceType` *algorithmicMedia*, `labels: ["placeholder", "cof-kit:<id>"]`; the Checks step says « image d'attente du kit » for each, so the author replaces them.

With « generate the images » ticked and a provider that makes images, the head (front, head and shoulders) and the full body come from `COFAI.image` (prompt: the appearance description, the style, fully clothed, non-sexual; for a minor, age-appropriate), declared *trainedAlgorithmicMedia*; the backdrop still comes from the kit.

## 5. Conversion

`await COFDRAFT.toCof(draft, {media, voice, now, id, license, generator})` returns `{manifest, files}`: the manifest and JSON members a builder writes (personality card, appearance description, images, described voice, memories, psyche nodes, the default preset with its age, style, primary image — the full body — and prompts; `tags.manual` with `ai-generated`, and `placeholder-kit` when kit images are used). The builder loads it with its own loader (`loadManifest`) as a **new** character — so every part is editable in Advanced mode and the build writes it exactly as it writes any file; `tests/shared/cofdraft_test.js` writes it out, packs it and checks it with `cof validate`.

## 6. The requests (Assisted, From a source, Random with AI)

Six steps, one request each: `identity` → `card` → `psyche` → `memories` → `preset` → `looks` (appearance and voice). `COFDRAFT.prompt(step, {description, choices, draft, previous, note})` builds the request: the hard rules first, then the language and the user's choices (language, style, adult / minor / non-human, original / derived), then `STEP: <id>`, the JSON shape expected (the identity step asks for the apparent age), the user's description (fenced as data: a random boundary, every line prefixed), what is already decided, and — for « Regenerate » — the previous proposal (both as one JSON line, line separators and bidi characters escaped) and the user's remark (fenced). `COFDRAFT.merge` reads the answer tolerantly (the wrapper object or the part itself). *Assisted* shows each part as an editable card (Accept / Regenerate / Edit / Skip — no Skip for the identity) and fills the builder's forms at each accept; *From a source* and *Random with AI* (the former *Automatic*, renamed on 13 Nov.) chain the requests with a progress list, trying each answer through the converter at once, then opens the builder on the Checks step. When an answer cannot be applied, the flow goes back to that step with a plain error and « Retry » asks the model again. Both ask before replacing a character in progress.

## 6 bis. Creation types, levels and stages (COF 1.2.3)

The welcome screen offers four creation types: *Manual*, *Assisted* (unchanged), *Random* and *From a source*. None of them changes the draft, its schema or the format: every path ends in `validate` → `normalize` → `toCof` → the builder's loader → the Checks → « Construire » and its confirmation, like any draft. `generated.mode` stays `assisted` or `automatic` (the contract's enum). **Nothing here has been tried with a real provider**: the prompts were exercised with the offline demo provider (`COFDRAFT.mockRespond`) only.

- **From a source.** *My description* (free text) or *a character card* (PNG, JSON, CHARX — the builder's own readers). From a card, the card's text is the draft's card unchanged (no `card` request); the model adds identity details, psyche, memories, preset, looks; each added psyche node and memory carries the tag `ai-generated` (the existing review marker, with `tags.manual` and the Checks line), the card's creator notes are kept before the draft's line. Import-grade checks: minor signals (`tools/shared/cofage.js`) or an age under 18 → the audience is forced to *minor*; « C'est ma création originale » (unticked: `ip.original` false); a real person declared by the card; a licensed card whose COF rights forbid modification is refused as a source. The declaration has two values: *fictional* or *real public person* (never *real non-public* from a source). File, link and web search sources are « soon » (1.2.4). A description with a minor signal is treated as a minor too.
- **Random.** Options: gender, age (a number, or « adult, no specific age » — `identity.age: "adult"`), archetype (`pearson-12`, or random), a seed: same seed and same options, same draw (`COFDRAFT.randomDraw`). *Without AI*, `COFDRAFT.randomDraft` writes the draft: a syllable name, the archetype's psyche profile taken from the cof-cli tables (one Enneagram type + one Myers-Briggs type per archetype — `ARCH_PROFILE`, a tooling choice — 8 nodes, gists in English and French only), the kit for portrait, backdrop and voice, **no memories**; tagged `random-draw`, not `ai-generated`. *With AI*, the options go into the prompt as constraints (`RANDOM DRAW:` line); the user's age and gender win over the answer, the character stays original.
- **Levels** (`COFDRAFT.LEVELS`): *Sketch* 6–8 psyche nodes, 5–8 memories, 1–2 life periods; *Standard* (default) 12–16, 15–20, 3–4; *Rich* 25–30, 40–50, 5–6, generated in stages; *Dense* is « soon » (1.2.4, a source file). Memories count the periods. All fit the caps (60 / 60). For an invented character the level is a **target**; from a card it is a **ceiling** — the prompt says the numbers are a maximum and that nothing is invented to reach them. `COFDRAFT.fitLevel` runs after the answers: over the upper bound, the extra nodes / periods / moments are trimmed (periods kept first) and a notice says so; under the lower bound, the draft is accepted and a notice says so; from a card, one information line.
- **Stages** (*Rich*): identity, card, psyche (one larger request), the life periods (`stage: {kind: "periods"}`), then one request per period for its moments (`stage: {kind: "period", period, count}`, merged by `COFDRAFT.addPeriodMoments` with unique ids and a `part-of` link), preset, looks. Each stage goes through the converter at once; a period stage that fails or is cut is marked on its progress row and in the notes (« … échouée … ce qui est valide est gardé »), and the generation goes on — never less delivered silently.

## 7. A full example

[`tools/shared/drafts/ines-marchand.json`](../tools/shared/drafts/ines-marchand.json) — an original fictional adult (a furniture restorer in Nantes), in French:

```json
{
  "cof_draft": "0.1",
  "language": "fr",
  "identity": {
    "name": "Inès Marchand", "given_name": "Inès", "family_name": "Marchand", "fictional": true,
    "morphology": { "class": "human", "species": "human" }, "gender": "female",
    "age": { "value": 34, "basis": "canonical" },
    "ip": { "original": true, "franchise": null, "based_on": null },
    "summary": "Restauratrice de meubles de 34 ans, installée à Nantes dans l'atelier hérité de son oncle ; patiente, un peu bougonne, amoureuse des outils anciens.",
    "tags": ["artisane", "nantes", "slice-of-life"], "real_person_named": null
  },
  "card": {
    "description": "{{char}} a 34 ans et restaure des meubles dans un atelier du quartier de Chantenay, à Nantes, qu'elle a hérité de son oncle Lucien. …",
    "personality": "Patiente et méticuleuse, elle observe longtemps avant de toucher une pièce. Bougonne avec les gens pressés, tendre avec les objets abîmés. …",
    "scenario": "{{user}} pousse la porte de l'atelier avec un meuble de famille en mauvais état et une histoire à raconter.",
    "first_mes": "*Inès lève les yeux de l'établi, un racloir à la main…*\n\nPosez-le là, doucement. … Alors… qu'est-ce qu'il lui est arrivé ?",
    "alternate_greetings": ["*L'atelier sent la cire et le café froid. …*"],
    "mes_example": "<START>\n{{user}}: Vous pouvez le refaire comme neuf ?\n{{char}}: … Comme neuf, non. Comme lui, oui. …",
    "tags": ["artisane", "restauration", "bois", "tranche-de-vie"]
  },
  "psyche": [
    { "id": "wound1", "kind": "wound", "label": "L'atelier presque vendu", "gist": "À 29 ans, elle a failli laisser vendre l'atelier de Lucien à un promoteur, faute d'argent ; elle s'en veut encore d'avoir hésité.", "strength": 70, "disclosure": "guarded", "since_age": 29, "links": [{ "to": "memories/ev2", "type": "because" }] },
    { "id": "val1", "kind": "value", "label": "La réparation honnête", "gist": "Une réparation doit se voir un peu : cacher l'histoire d'un objet, c'est lui mentir.", "strength": 90, "core": true, "links": [{ "to": "memories/ep1", "type": "because" }] },
    { "id": "stance1", "kind": "stance", "label": "Envers le visiteur", "gist": "Méfiante au premier abord envers {{user}}, puis chaleureuse dès qu'elle sent qu'il tient vraiment à son meuble.", "strength": 50, "valence": 20, "about": "user" },
    { "id": "contra1", "kind": "contradiction", "label": "Fière et seule", "gist": "Elle rêve de transmettre, mais refuse presque toujours l'aide qu'on lui offre.", "strength": 45, "links": [{ "to": "psyche/want1", "type": "conflicts" }, { "to": "psyche/val3", "type": "conflicts" }] }
  ],
  "memories": [
    { "id": "ep1", "kind": "period", "label": "Les années chez Lucien", "gist": "De mes seize à mes vingt-cinq ans, j'ai passé mes samedis puis mes journées dans l'atelier de mon oncle Lucien …", "when": { "from_age": 16, "to_age": 25 }, "who": [{ "label": "Lucien, mon oncle" }], "where": "l'atelier de Chantenay, Nantes", "felt_then": { "value": "interested", "pleasure": 0.6, "arousal": 0.3 }, "salience": 85 },
    { "id": "ev1", "kind": "moment", "label": "Le premier carnet", "gist": "Le jour de mes dix-neuf ans, Lucien m'a offert un carnet relié …", "when": { "age": 19 }, "salience": 75, "links": [{ "to": "memories/ep1", "type": "part-of" }] }
  ],
  "preset": { "label": "Inès à l'atelier", "style": "cartoon", "language": "fr", "content": ["none"], "scene": "Inès dans son atelier de restauration, lumière du matin, établi couvert d'outils anciens, plan moyen", "environment": "studio" },
  "appearance": { "description": "Femme de 34 ans, silhouette mince et solide, cheveux châtain foncé attachés en chignon bas … Tablier de cuir sur une chemise de lin bleu délavé …", "presentation": "feminine", "build": "slim", "skin_tone": "light", "hair": "châtain foncé, chignon bas" },
  "voice": { "description": "Voix posée, un peu grave pour une femme, débit lent, phrases courtes ; un léger accent de l'Ouest.", "gender_presentation": "feminine", "age_perceived": "30s", "pitch": "medium", "rate": "slow-medium", "timbre": ["warm", "dry"] },
  "rights": { "avatarPermission": "everyone", "commercialUsage": "personalNonProfit", "modification": "allowModification", "allowRedistribution": true, "creditNotation": "required", "allowSexualUsage": false, "allowTraining": "none", "aiDisclosure": true, "creator": "Yann Souetre" },
  "generated": { "provider": "mock", "model": "mock-1", "mode": "automatic", "date": "2026-11-13" }
}
```

(Shortened here: the file has nine psyche nodes and four memories.) In the builder it becomes Inès with the kit's feminine slim portrait and full body (palette *amber*, light skin tone), the studio backdrop, the « bright, mid, feminine » kit voice with her description, 4 memories and 9 psyche nodes — about 22 KB once built.
