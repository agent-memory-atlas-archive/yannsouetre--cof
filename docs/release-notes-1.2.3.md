# COF 1.2.3 — release notes (29 November 2026, draft)

**Talk to a character, and keep what was lived.** A tooling release: no change to the format — a 1.2.3 tool reads and writes exactly the files a 1.2.0 tool does, `cof: "1.2"` stays what a file declares.

▶ [Open the player](https://yannsouetre.github.io/cof/player/) · [Build one](https://yannsouetre.github.io/cof/builder/) · [Changelog](https://github.com/yannsouetre/cof/blob/main/CHANGELOG.md)

> **TODO for the integrator — to be confirmed before release.**
> - **Real providers.** Google Gemini was tried by the owner on 15 Nov. 2026 with his own key: « Tester la connexion » passes with `gemini-3.8-flash`, also from the builder opened by double-click (`file://`). OpenAI, Anthropic, OpenRouter, another OpenAI-compatible online service and a local model have **not been tried with real keys**; the player, the creation modes and the illustration were otherwise exercised with the offline demo provider (`mock`) and stubbed requests. The benches `builder/?bench` and `player/?bench` run the real paths with your own key in your browser and give a report (with the technical log, never the key): run them once per provider and say here which ones passed.
> - **Default model names checked on 15 Nov. 2026** (`tools/shared/cofai.js`): OpenAI `gpt-6-luna` / `gpt-image-2.6-flare` (`gpt-4.1-mini` deprecated, `gpt-image-1` shut down), Anthropic `claude-sonnet-5-5`, Google `gemini-3.8-flash` (Google itself named it as the replacement of `gemini-2.5-flash` in the owner's real try) and `gemini-3.1-flash-lite-image` for images (the documented replacement of `gemini-2.5-flash-image`, announced for shutdown — **verified on 15 Nov. 2026 with the owner's key**: a generated portrait, HTTP 200 in 3.1 s, the file valid with the 1.2.2 CLI), `llama3.1` locally. **To re-check:** OpenRouter's `openai/gpt-4.1-mini`, kept unchanged. A stored setting naming exactly an old default is moved to the new one when read, and the settings dialog says so once. Users can always change the model in the settings; a refusal that names a replacement offers « Utiliser <id> ».
> - **First real generations on 15 Nov. 2026 with Gemini `gemini-3.8-flash`: answers were cut by the model's thinking; fixed — confirmed by the owner's bench on 15 Nov. 2026: five scenarios, all ✓, no cut answer, 0 thinking tokens, 65 654 tokens sent / 17 561 received, about 0.06 € for five characters. The image model (`gemini-3.1-flash-lite-image`) was verified the same day (« Portrait généré », 1 image). Then a « Riche » run: ✓ in 2 min, 37 788 tokens sent / 13 898 received, about 0.06 €, 24 traits and 44 memories; and a first conversation in the player.**
> - The four creation types (Random, From a source, the levels Sketch / Standard / Rich and the staged Rich generation) were exercised with the demo provider only: their prompts, the ceiling from a card and the staged requests are **untested with a real model** (the bench's six scenarios are made for that test); the level numbers are to be calibrated after it.
> - Delete this block when these are done.

Until now a COF file described a character; nothing in the project let you meet one. This release adds a page for that, and rounds off the tools around it: the builder learns to start from a description, the exports carry the psyche, and a documented rule says which memories and traits a host should give the model at a given moment.

## The player

[`player/`](https://yannsouetre.github.io/cof/player/) is one self-contained page, offline-capable, that opens a `.cof` and lets you talk with its character through **your own provider and key** (OpenAI ChatGPT, Google Gemini, Anthropic Claude, OpenRouter — one key for Mistral, DeepSeek, Qwen, Llama… —, another online service that speaks OpenAI's protocol and accepts calls from a web page, whose address you type and to which its key is bound, a local OpenAI-compatible model such as Ollama or LM Studio) — or through an offline demo provider that needs nothing.

- **What she has in mind.** Every turn, the player picks the memories and psyche nodes that matter for what you just said and gives only those to the model. A panel shows the picks with score bars and the reason for each (open on a computer, folded on a phone); core nodes are pinned; secrets appear only as a count.
- **Illustrate.** A scene drawn from the last turns and the preset's reference images, when your provider makes images.
- **Save what was lived.** The player proposes one to six lived memories and revisions of the psyche (as new nodes deriving from the old ones; core nodes are only commented). You edit them, untick what is sensitive, and download `<name>-lived-<date>.cof`: every untouched member is copied byte for byte, the manifest is updated as `cof memory add --from-agent` does, and the file passes `cof validate`.
- **Your key stays in your browser.** In memory, or on this device only if you tick « remember »; never in a URL, a file, a log or a `.cof`. The conversation lives in the tab and can be exported as Markdown.
- Six languages, light and dark, no horizontal scroll at 390 px.

Personal memories, secrets as context, `dangerous` nodes and explicit memories are **off by default**; turning one on asks for a confirmation. See « Permissive, but it warns » below.

## The builder

- **Straight to Mode simple.** `builder/?simple` (or the short address `simple/`) opens a new character in Mode simple, no welcome screen; `?lang=fr` (or `en`, `de`, `es`, `zh`, `ja`) sets the language for the visit; switching to Mode avancé keeps everything.
- **⚙ Settings that help when a key fails.** « Test the connection » is the green button, and its answer a large ✓ or ✗ on its own line, with the reason and what to check; a model name with spaces is refused before anything is sent, with « restore the default model »; after a test that worked, the provider's own list of models is offered as suggestions; when a provider names a replacement model, one click uses it; « Copy the technical log » gives a plain-text record of every call (status, the provider's message, sizes, timing — never the key, the prompts or the answers) to paste into a bug report.
- **A welcome window** at every opening, with three doors: **Create** (Manual, Assisted, Random or From a source), **Open a .cof**, **Import** (a card PNG or JSON, a `.charx`, a Character.AI export). The same window holds the choice **Simple mode / Advanced mode** — the new names of « easy / advanced version ». A mode remembered before still opens.
- **Assisted and automatic creation.** Describe the character, optionally choose a language, a style, adult / minor / non-human, original / derived, and connect a provider. *Assisted* goes step by step — identity, card, psyche, memories, preset, appearance and voice — each an editable card you accept, regenerate with a remark, edit or skip. *Automatic* chains the same requests, then opens the builder on the Checks step, marked « to review ». Nothing is sent before you click.
- **Four ways to create** (decided on 13 November; « Automatic » is gone). *Manual* and *Assisted* as before. **From a source**: your description, or a character card (PNG, JSON, CHARX) — « Import takes the card as it is; here the AI starts from the card and invents what is missing »: the card's text is kept, every addition is tagged « generated, to review », with the import's checks (minor signals, « my original creation », real person, licensed character). The declaration is *fictional* or *real public person* — a real non-public person is never created from a source. **Random**: an original character from a gender, an age, an archetype and a seed (same seed, same draw) — without AI, a short starter sheet (a drawn name, a kit portrait, the archetype's psyche profile, no memories), no key needed; with AI, a full character. File, link and web-search sources are « soon ».
- **A fifth way to create: « Guided »** (arrived on 15 November, after the scope freeze — the first thing cut if it is not solid at the freeze). A manual, step-by-step mode with no AI: one simple question at a time, one screen per section (Identity, Personality, Appearance, Voice, Memories, Inner life, Rights, File); each answer folds to one line you can reopen; « Go further » holds the optional questions. It fills the same fields as the advanced mode — « Open in the advanced mode » keeps everything — and ends with the usual checks, in plain words, and the usual build. A real person or a licensed character is sent to the advanced mode; a declared minor gets nothing intimate. `builder/?guide` opens it directly. The welcome now reads *Manual · Guided · Random · From a source*: **Assisted** became an option of *From a source* (« Flow: in one go / step by step »), the same step-by-step run.
- **No silent loss.** Leaving or reloading the builder with work that has not been built asks first (the browser's own confirmation), in every mode.
- **Levels of detail**: *Sketch* (6–8 traits, 5–8 memories), *Standard* (12–16, 15–20, the default), *Rich* (25–30, 40–50, generated in stages with visible progress; a stage that fails is said, what is valid is kept); *Dense* comes with source files. A target for an invented character, a ceiling from a card.
- **A draft contract.** The model never writes a `.cof`: it fills a small, documented draft ([`docs/draft-contract.md`](https://github.com/yannsouetre/cof/blob/main/docs/draft-contract.md)) that the builder validates, normalises and converts. `cof draft build draft.json -o out/` does the same from the command line.
- **Placeholder images from a kit.** Without an image API, a character still gets a picture: [`kit/`](https://github.com/yannsouetre/cof/tree/main/kit) holds generic portraits and backdrops, procedural vector art released under CC0 (20 portrait entries covering every morphology class, 10 environments, 8 voice profiles as descriptions only — no audio). They are labelled as placeholders, and the Checks say so.
- **`.charx` import.** The builder reads the Character Card V3 container: the card, its lorebook, the icon as the main face, expressions, backgrounds. A `.charx` that came from COF says so, and gets its memories and psyche back.
- **Builder → player.** « ▶ Open in the player » on the Build step builds the file and opens it in the player in a new tab.

## Checked with SillyTavern

Verified by the integrator on 15 November 2026 with SillyTavern **1.19.0** (release branch), run locally: the card PNG written by `cof export --format png` (Clara, the psyche rendered into `personality`) imports through SillyTavern's own import — name, V3 spec, description, personality, first message, tags and the `cof` extension all present; the player's « JSONL (type SillyTavern) » export imports through SillyTavern's chat import — the file is stored unchanged and the chat opens with its 7 messages, speakers, user / character sides and dates. **Not verified:** a group conversation's JSONL, and SillyTavern versions other than 1.19.0.

## Test benches

`builder/?bench` and `player/?bench` (linked from nowhere; French and English) run the real paths in your browser with the provider and key of ⚙ Settings — or with the demo as a dry run. The builder bench creates six characters through the screens (description at three levels, a description that mentions a childhood age, a card as source, Random with AI), answering the dialogs with each scenario's declared answers; the player bench talks four turns with Clara, saves what was lived and exports the conversation. Each ends with a ✓ / ✗ table, « Copy the report » (stages, timings, HTTP statuses, counts against the level, notes, Checks, the technical log; never the key) and one zip of the files it produced.

## `.charx` export and import — the psyche travels with the card

- `cof export --format card | png` now appends the « Who she is » text (the psyche, rendered as in an agent export) to the card's `data.personality`, after the author's text and never in place of it. SillyTavern, Chub and RisuAI see the values, wants, fears and wound of a 1.2 character.
- `cof export --format charx` writes the Character Card V3 container: the card, icon, expressions, background, and a lorebook with one entry per canon memory. `x_cof.json` says what was left out and what a `.charx` cannot carry (voice, motion, 3D, memory media; rights as text).
- `cof import` reads a `.charx`, and the way back works for our own export: memories, psyche nodes, rights and content tags come back — example 10 exported, imported and exported again gives the same card.
- The flagship's default preset, whose personality is free text, now exports as a card too.

## Weighted selection

What does a host give the model when it cannot give the whole file? [`docs/IMPLEMENTING.md`](https://github.com/yannsouetre/cof/blob/main/docs/IMPLEMENTING.md) § 7 quater now specifies it, exactly enough to be ported: eligibility filters that are never weighted away (personal, secret, `dangerous`, explicit, time, real-person consent), a 0–100 score from documented features and default weights, core nodes always in, a budget, an optional seeded softmax draw, diversity rules, and the output order. The same rule runs in `cof select` (Python) and `tools/shared/cofselect.js` (the player); a parity test checks that both give the same ids, reasons and scores on every case it tries.

## « Permissive, but it warns » — and the three hard rules

COF lets you decide. What is a choice is **left out by default**, said in one line, and **included on request** with a second line saying so (`WARN   left out: … (--keep-secrets)`, `WARN   included on request: …`): personal memories and nodes, `dangerous` nodes, secrets, images of an intimate variant, explicit memories. In a page, forcing one asks for a confirmation.

`disclosure: secret` is now **one rule** for memories and psyche nodes in every export and in selection: left out unless you ask; with `--keep-secrets` (or the player's toggle) both are included, marked secret, with the line that the character never reveals them — a psyche secret sits in a « What she never tells » sub-section, never in the open text. Before, an agent export kept a secret memory and silently dropped a secret wound (hunt finding H5-11).

Three things are **never** overridable, whatever the flag:

1. no intimate content or nudity with a minor character (declared, or of unknown age);
2. the consent of real persons;
3. the rights of licensed characters.

Every export format goes through the same gate first.

## Reviewed before release

On 13 November three competing hunters read the release — the CLI and exports, the player, the builder. Findings CB-01…CB-30, PA-01…PA-25 and BC-01…BC-14 were fixed in the branch. What was hardened:

- **The three rules, in code.** One gate before every export; hard rule 1 no longer rests on a short word list but folds the text and scans every string of a minor's draft, and the builder re-scans the generated character; an unreadable age counts as unknown; `Illustrate` is off for a minor and for a real person without likeness consent.
- **What the file says is data.** Everything from a file or a model goes into the player's prompt as one fenced block, declared as data, with a random boundary; a `rule` node is the character's own conduct, never an order to the host. A `.charx` carrying `x_cof.json` can only restrict, never grant.
- **Privacy.** Image metadata (EXIF, XMP, old cards) is stripped from written images; nothing an export withholds is named elsewhere in it; folder symbolic links are never read; a key never follows a provider switch.
- **Bounded readers** for `.cof` and `.charx` (paths, duplicates, sizes, compression ratio, nesting).

## Not there yet

- Real-provider testing (Gemini tried once, the others not yet) and model ids: see the TODO block at the top.
- The mode and the kit are for starting points: generated characters are « to review », and the content filter for minors is best-effort — the author remains responsible.
- Voices are descriptions only; there is no audio in the kit.
- ChatGPT, Claude and Gemini conversation imports are greyed out in the builder (« soon »).
- The professional profile and the « agent » type are not in this version (the welcome window says so).

## Next

- **1.2.4 — « La galerie » — 20 December 2026 (27 at the latest)**: a public gallery of about thirty starter characters (CC BY 4.0; adults and non-humans only, no real person, no franchise, no intimate content), Clara at 5 000 memories, the follow-ups of the comments on RFC 0004 and 0005, and the RFC « professional profile » published for comments.
- **1.3 — January 2027**: COF Pro and the follow-ups of the hunt.

## Credits

Design, specification and tools: Yann Souetre, with Claude.

## Cite

See `CITATION.cff`; this release will be archived with a DOI on Zenodo.

## Licences

Code MIT; specification, documentation and examples CC BY 4.0; schemas and vocabularies CC0; the placeholder kit CC0 1.0.

Full history: `CHANGELOG.md`. Feedback: GitHub issues.
