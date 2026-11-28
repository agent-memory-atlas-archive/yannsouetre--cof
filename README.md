<p align="center"><a href="https://yannsouetre.github.io/cof/#clip"><img src="docs/img/cof-hero.webp" alt="Animation: the many files of an AI character — cards, photos, LoRA, voice, avatar, 3D, memories, a psyche — come together into one .cof file" width="100%"></a></p>

<h1 align="center">COF — Character Open File</h1>

<p align="center"><b>Complete AI characters in one open file — portable, with their rights.</b></p>

<p align="center">
<a href="https://yannsouetre.github.io/cof/viewer/"><img src="docs/img/btn-explore.png" alt="Explore a .cof" width="250"></a>&nbsp;&nbsp;&nbsp;
<a href="https://yannsouetre.github.io/cof/builder/"><img src="docs/img/btn-build.png" alt="Build in your browser" width="250"></a>&nbsp;&nbsp;&nbsp;
<a href="https://github.com/yannsouetre/ComfyUI-COF"><img src="docs/img/btn-comfyui.png" alt="ComfyUI nodes" width="250"></a>
</p>
<p align="center">
<a href="https://yannsouetre.github.io/cof/"><img src="docs/img/btn-read-format.png" alt="Read: COF, the format in one page" width="330"></a>&nbsp;&nbsp;
<a href="https://yannsouetre.github.io/cof/compare/"><img src="docs/img/btn-read-compare.png" alt="Read: What fits in the file? COF compared with other formats" width="330"></a>
</p>
<p align="center">
<a href="https://yannsouetre.github.io/cof/psyche/"><img src="docs/img/btn-read-psyche.png" alt="Read: AI characters now have an inner life" width="330"></a>&nbsp;&nbsp;
<a href="https://yannsouetre.github.io/cof/psyche/how-many.html"><img src="docs/img/btn-read-howmany.png" alt="Read: How many convictions make a person?" width="330"></a>
</p>
<p align="center">
<a href="https://yannsouetre.github.io/cof/memories/"><img src="docs/img/btn-read-memories.png" alt="Read: AI characters now have memories" width="330"></a>&nbsp;&nbsp;
<a href="https://yannsouetre.github.io/cof/memories/how-much.html"><img src="docs/img/btn-read-howmuch.png" alt="Read: How much could a life weigh?" width="330"></a>
</p>

<p align="center"><a href="https://yannsouetre.github.io/cof/#clip">▶ Watch the 60-second clip, with sound</a> · <b>English</b> · <a href="README.fr.md">Français</a> · <a href="README.de.md">Deutsch</a> · <a href="README.es.md">Español</a> · <a href="README.zh.md">中文</a> · <a href="README.ja.md">日本語</a></p>
<p align="center"><a href="https://doi.org/10.5281/zenodo.23434045"><img src="https://zenodo.org/badge/DOI/10.5281/zenodo.23434045.svg" alt="DOI"></a> <a href="https://pypi.org/project/cof-cli/"><img src="https://img.shields.io/pypi/v/cof-cli?label=cof-cli" alt="cof-cli on PyPI"></a> <a href="https://github.com/yannsouetre/cof/releases/latest"><img src="https://img.shields.io/github/v/release/yannsouetre/cof?label=release" alt="Latest release"></a> <a href="https://huggingface.co/spaces/yannsouetre/cof-explorer"><img src="https://img.shields.io/badge/%F0%9F%A4%97%20Space-cof--explorer-yellow" alt="Hugging Face Space"></a></p>

COF is an open file format (`.cof`, a ZIP container) that bundles everything that defines an AI character: personality, appearance (photos, vector code, description), voice, 3D body, motion — **and** its rights, consent and provenance. The same file opens in a chat app, an image or video generator, a game engine, Blender, or serves as the "soul" of an agent.

> Status: **1.2.3.1, released on 28 November 2026** — an update of 1.2.3, tools only: the builder opens in your browser's language, conversations imported with several characters go to the right one, `cof pack` leaves a `.git` folder out, and the player is calmer (its column folded, one memory per conversation, icons) ([release notes](docs/release-notes-1.2.3.1.md)). Before it, **1.2.3** on 22 November 2026 — the [player](https://yannsouetre.github.io/cof/player/): talk with the character of a `.cof` through your own AI provider and key, and keep what was lived in the file; in the builder, a guided mode and four ways to create a character, with or without AI, and characters merged into one file again; the hard rules applied the same way by every tool ([release notes](docs/release-notes-1.2.3.md)). Tooling only: the format stays 1.2, released on 8 November 2026 — [AI characters have an inner life](https://yannsouetre.github.io/cof/psyche/): a psyche graph tied to the memories (RFC 0004) and people, places and objects shared by memories and psyche (RFC 0005); every 1.0 and 1.1 file stays valid and readable by every 1.x tool ([release notes](docs/release-notes-1.2.0.md)). Reference tooling `cof-cli` 1.2.3.1 (`pip install cof-cli`), builder 0.15.0, player 1.2.3.1, explorer 1.2.3.1, ComfyUI nodes 0.7.1. Before: tooling 1.2.2 on 15 November 2026 — the builder keeps everything it does not model, a tile view, undated memories marked in the explorer's time bar, agent hosts in `cof-cli` ([release notes](docs/release-notes-1.2.2.md)); 1.1 on 30 October 2026 — [memories](https://yannsouetre.github.io/cof/memories/) (RFC 0002), gender, relations, archetype and role (RFC 0003), `COF.md` in every file; tooling 1.1.1 on 2 November 2026 — the memory graph holds a whole life ([release notes](docs/release-notes-1.1.1.md)); format 1.0 on 17 October 2026. Feedback welcome through the [issues](https://github.com/yannsouetre/cof/issues).

> **Coming from Character.AI?** [Save your characters →](https://yannsouetre.github.io/cof/import/) Drop your CAI Tools or PersonaText export, check three things, download one `.cof` file: your character, and your conversations as its memories, kept private. Then take it further than a backup: looks, a voice, presets, memories with pictures and sounds, a psyche drawn as a graph — in the [builder](https://yannsouetre.github.io/cof/builder/), all of it readable in the [explorer](https://yannsouetre.github.io/cof/viewer/character-ai/). Everything happens in your browser. COF 1.2.1 (8 November 2026) adds `cof import`, the import page, builder 0.14.1 and explorer 1.2.1 ([release notes](docs/release-notes-1.2.1.md), [RFC 0006](rfcs/0006-platform-import.md), open for comments until 22 November 2026).

## Why
- **No more juggling** PNGs, WAVs, VRMs, LoRAs and scattered notes.
- **Never locked into a platform**: COF is the *export* format that proprietary tools don't offer.
- **Compliant by construction**: permissions, content tags, consent and "synthetic content" labelling live in the manifest.

## What's in a `.cof`
<p align="center"><img src="docs/img/cof-contents.png" alt="Diagram: a .cof holds personality, looks, voice, poses and motion, identity weights, 3D, agent files and rights" width="100%"></p>

A `.cof` is a ZIP archive with a `mimetype` entry first and a `manifest.json` second, followed by the character's elements and rights:

| Part | Content |
|---|---|
| `manifest.json` | Identities, element variants, presets, tags, permissions, provenance, completeness KPI |
| `elements/` | 8 categories — personality (Character Card V3, psyche, free text), appearance (face/body views, character sheets, loose photos, hair/body codes), identity weights (LoRA), 3D, voice (samples + profile), postures, motion, **memories** (moments and periods of the character's life, with their media — COF 1.1), **psyche** (values, beliefs, fears… as a graph of nodes, with the people, places and objects they hold on to — COF 1.2) — plus a `files` library (agent skills, documents) |
| `rights/` | Consent record and proofs when a real person is depicted |
| Presets | Named combinations of variants (e.g. adult / young, realistic / anime), each with its own depicted age and coherence report |

See [`spec/SPEC.md`](spec/SPEC.md) for the full definition.

## Every version, one file
<p align="center"><img src="docs/img/cof-presets.jpg" alt="Clara Mercier at 29, in manga style, at 65 and as a near-future combatant: four presets of one file, switched by language, age and style" width="100%"></p>

A **preset** is a ready-to-use combination: one personality, one look, one voice, one age. Switch the language or the age, and the rest follows. Tools open the default preset; the [explorer](https://yannsouetre.github.io/cof/viewer/) lets you switch in one click.

## A past, not just a description
<p align="center"><a href="https://yannsouetre.github.io/cof/viewer/#clara/memories:graph"><img src="docs/img/cof-memories.jpg" alt="The explorer's memory graph of Clara at 65: a period, nine moments on a time axis, the people and places they link to" width="100%"></a></p>

Since 1.1, a character can carry **memories**: moments and periods of its life, each with a short text per language, when / where / with whom, how it felt then and now, how clearly it comes back, a few sensory traces (images, sound, a short video), and what the character would rather not tell. What the character lives with a user is written back into the same file as new memories — and leaves with it. Read [why it matters](https://yannsouetre.github.io/cof/memories/) and [how much a life could weigh](https://yannsouetre.github.io/cof/memories/how-much.html); the rules are in [RFC 0002](rfcs/0002-memories.md).

<p align="center"><a href="https://yannsouetre.github.io/cof/viewer/"><img src="docs/img/cof-memories-scale.jpg" alt="The explorer's memory graph on a 500-memory file: a window of four years on the density strip, periods with their moments in columns, a hovered memory showing its link and the place it happened, people and places as tags under the graph" width="100%"></a></p>

Since 1.1.1 the graph holds a whole life: periods with their moments in columns, the loose moments by life stage, a time window on a density strip, people and places as tags (hover one to see its memories), and a network view when the window is small enough to read. Tested on 5 000 memories — the order of magnitude of [a life](https://yannsouetre.github.io/cof/memories/how-much.html).

## An inner life, and what it holds on to
<p align="center"><a href="https://yannsouetre.github.io/cof/viewer/#clara/psyche:graph"><img src="docs/img/cof-psyche.jpg" alt="The explorer's psyche graph of Clara: values, wants, fears, beliefs and a wound, grouped under the memories they come from, with the links that support or conflict" width="100%"></a></p>

Since 1.2, a character can also carry a **psyche**: its values, beliefs, wants, needs, fears, wounds, stances, tastes, habits and owned contradictions, as a graph of short nodes, each tied to the memory it comes from. A node says how strong it is, how stable, since when and until when, whether the character knows it about itself, which way a taste or a stance leans, and what it would rather not tell. **People, places and objects** — a grandmother, a house, a guitar — are named the same way in memories and in the psyche. The explorer has a Psyche tab with a time cursor you can play through a life; the builder has a Psyche step and a converter that **proposes** nodes (never writes them on its own) from a character card, a pasted proposal, the 1.0 lists, a horoscope sign, a Myers-Briggs type, an Enneagram type or Big Five scores. Everything is optional: every 1.0 and 1.1 file stays valid. Rules: [RFC 0004](rfcs/0004-psyche-graph.md) (psyche) and [RFC 0005](rfcs/0005-people-places-objects.md) (people, places, objects), open for comments until 22 November 2026; see the [1.2 release notes](docs/release-notes-1.2.0.md). Read [why it matters](https://yannsouetre.github.io/cof/psyche/) and [how many convictions make a person](https://yannsouetre.github.io/cof/psyche/how-many.html).

## Its rights travel with it
<p align="center"><img src="docs/img/cof-rights.jpg" alt="A rights card: voice cloning no, training no, redistribution no, commercial use personal and non-profit, AI disclosure yes" width="100%"></p>

Permissions (commercial use, redistribution, voice cloning, training…), consent when a real person is depicted, and provenance are part of the file — not a separate page that gets lost. The reference tools show them and apply them; the age and intimate-content rules are enforced by the validator.

## Several characters, one file
<p align="center"><img src="docs/img/cof-cast.jpg" alt="Clara Mercier and Martien, two characters in one file, each with its own rights" width="100%"></p>

A cast travels together, and each character keeps its own looks, voice, presets and rights ([example 11](spec/examples/11-duo-clara-martien)).

## Make it once, use it everywhere
<p align="center"><img src="docs/img/cof-tools.png" alt="Diagram: create with the builder, an AI agent or an import; use in the explorer, ComfyUI, chat apps and agents; cof validate checks ages, rights, hashes and scripts" width="100%"></p>

<table>
<tr>
<td width="50%"><a href="https://yannsouetre.github.io/cof/builder/"><img src="docs/img/cof-builder.jpg" alt="The COF builder in simple mode: a card, a photo and a voice sample for Clara Mercier"></a><br><b>Builder</b> — drop photos, a card and a voice sample; get a <code>.cof</code>. Offline, in your browser.</td>
<td width="50%"><a href="https://yannsouetre.github.io/cof/viewer/"><img src="docs/img/cof-explorer.jpg" alt="The COF explorer showing Clara Mercier's presets by language, age and style"></a><br><b>Explorer</b> — open any <code>.cof</code>: presets, looks, voices, poses, rights. Read-only.</td>
</tr>
</table>

**Player** (1.2.3.1) — talk with the character of a `.cof` through your own AI provider and key, or the offline Demo. At each turn it shows what the character has in mind (memories, psyche); at the end it can write what was lived into a new `.cof`. In your browser, nothing goes through a COF server: <https://yannsouetre.github.io/cof/player/>. The builder starts a new character in **Guided**, **Simple** or **Advanced** mode, or drafts one at **Random** or **From a text or a file** (a description, a character card), with or without your AI; « Open in the player » takes it there in one click.

## Quick start
**Explore a file** — open a `.cof` (or the Clara example) and browse its presets, looks, voices and rights:
<https://yannsouetre.github.io/cof/viewer/>

**Build a file in the browser** — no install, nothing leaves your machine:
<https://yannsouetre.github.io/cof/builder/>

**Validate with the CLI** (Python):
```bash
pip install -e cli
cof validate file.cof                          # a .cof file or an unpacked folder
cof validate spec/examples/01-clara-text-only
cof pack spec/examples/01-clara-text-only -o clara.cof
cof export clara.cof --format png -o clara.png     # → PNG card (chara + ccv3 chunks)
cof export clara.cof --format agent -o ./ws/       # → OpenClaw-style workspace (SOUL.md, IDENTITY.md, AGENTS.md, memories, skills)
cof export clara.cof --format hermes -o ./hermes/  # → Hermes Agent profile (SOUL.md, memories/MEMORY.md)
cof memory add clara.cof --from-agent ./ws/ -o lived.cof   # ← what the agent lived comes back as personal memories
```
More commands (import, migrate, tokens…) in [`cli/README.md`](cli/README.md). One character, two agent hosts, one memory: the loop is shown in the [agents note](docs/release-notes-1.2.2.md).

**Use it in ComfyUI** — the [ComfyUI-COF](https://github.com/yannsouetre/ComfyUI-COF) nodes load a preset's images, prompt, LoRA, voice, poses and motion clips, with its rights and age rules enforced.

**Let an AI agent write it** — COF is designed to be authored by agents: give yours the [`cof-author`](skills/cof-author/SKILL.md) skill (or point it to [`llms.txt`](llms.txt)) and the CLI; it edits an unpacked folder, packs, validates and loops until `cof validate` says OK. The flagship example, Clara Mercier (12 presets, two languages, tags, an agent skill), was assembled and updated this way by Claude; in blind tests, Codex and Google Antigravity added two presets with the skill alone and produced a valid file. **This needs an agent that can run commands** — a coding agent installed on your computer (Claude Code, Codex, Antigravity, Cursor…) or a cloud agent with a shell; a chat assistant without code execution cannot build a `.cof`. Expect several minutes and, depending on the agent, many command approvals: for a small change, the [builder](https://yannsouetre.github.io/cof/builder/) is often quicker.

## Open, with discipline
COF is deliberately flexible: almost everything is optional, unknown keys survive round-trips, and there are explicit escape hatches — a 3D file without its textures (`self_contained: false`), LoRA weights by link instead of embedded, custom `x-` categories. That openness only works with **discipline in what goes in**: the validator blocks what is unsafe or broken (minors and intimate content, missing hashes, unresolved references, undeclared executables…), warns about what is risky (links that can rot, untextured 3D, missing transcripts…), and every author — human, tool or AI agent — runs the coherence review of [spec § 11.4](spec/SPEC.md) before publishing: ages, identity, style, voice, language, rights, provenance.

**Site statistics.** The project's web pages (home, memories pages, explorer, builder, Character.AI import page on `yannsouetre.github.io`) load a cookie-free visit counter, [GoatCounter](https://www.goatcounter.com): page views and referrers only, no personal data, nothing about the files you open — which never leave your browser. A local copy of the explorer or the builder never loads it.

## Repository layout
| Folder | Content |
|---|---|
| `spec/` | The specification (`SPEC.md`, French original `SPEC.fr.md`), JSON Schemas, examples |
| `vector/` | COF-Vector: the "SVG of the face, body and clothing" |
| `vocabularies/` | Vocabularies and mapping tables (CC0) |
| `rfcs/` | Change proposals |
| `docs/` | Implementer guide, state of the art, roadmap, completeness/tags/coherence rules |
| `cli/` | Command-line tool (`validate`, `pack`, `import`, `export`, `migrate`…) |
| `builder/` | The web builder (single HTML page) |
| `viewer/` | The read-only explorer (single HTML page) |
| `skills/` | Agent Skills for working with `.cof` files (`cof-author`) |
| `clip/` | The launch clip (source); visual identity in [`docs/brand.md`](docs/brand.md) |

## Key documents
- [`spec/SPEC.md`](spec/SPEC.md) — the specification
- [`docs/IMPLEMENTING.md`](docs/IMPLEMENTING.md) — how to read and write `.cof` files in your tool
- [`spec/examples/`](spec/examples/) — 9 conformant example characters
- [`skills/cof-author/SKILL.md`](skills/cof-author/SKILL.md) — the skill that teaches an AI agent to create and update `.cof` files
- [`spec/schemas/`](spec/schemas/) — JSON Schemas (draft 2020-12)
- [`CHANGELOG.md`](CHANGELOG.md), [`CONTRIBUTING.md`](CONTRIBUTING.md), [`GOVERNANCE.md`](GOVERNANCE.md), [`SECURITY.md`](SECURITY.md)

## Embrace, don't replace
A `.cof` contains a valid Character Card V3 and exports to a `ccv3` PNG card, a card JSON, `SOUL.md`/`IDENTITY.md` and an agent workspace; a VRM avatar inside is a plain file (`cof unpack`). It also exports to and imports from `.charx` (the V3 container), the psyche rendered into the card. Existing tools have nothing to rewrite.

## Cite

Each release is archived on Zenodo. Concept DOI (all versions): [10.5281/zenodo.23434045](https://doi.org/10.5281/zenodo.23434045) · version 1.1.1: [10.5281/zenodo.23879507](https://doi.org/10.5281/zenodo.23879507) · version 1.2.3.1: [10.5281/zenodo.24624871](https://doi.org/10.5281/zenodo.24624871) · version 1.2.3: [10.5281/zenodo.24438238](https://doi.org/10.5281/zenodo.24438238) · version 1.2.2: [10.5281/zenodo.24243775](https://doi.org/10.5281/zenodo.24243775) · version 1.2.1: [10.5281/zenodo.24055335](https://doi.org/10.5281/zenodo.24055335) · version 1.2.0: [10.5281/zenodo.24051451](https://doi.org/10.5281/zenodo.24051451) · version 1.1.0: [10.5281/zenodo.23805416](https://doi.org/10.5281/zenodo.23805416) · version 1.0.0: [10.5281/zenodo.23434046](https://doi.org/10.5281/zenodo.23434046). Citation metadata: [`CITATION.cff`](CITATION.cff).

## License
| Part | License |
|---|---|
| Code (`cli/`, `builder/`, `vector/py`, scripts) | MIT — see [`LICENSE`](LICENSE) |
| Specifications (`spec/SPEC.md`, `vector/SPEC.md`, `rfcs/`, `docs/`) and examples (`spec/examples/`) | CC BY 4.0 |
| Vocabularies, mapping tables and schemas (`vocabularies/`, `spec/schemas/`) | CC0 1.0 |

Details in [`LICENSES.md`](LICENSES.md). Requested attribution for the specifications: "COF — Character Open File, Yann Souetre, https://github.com/yannsouetre/cof".

---

*COF — Character Open File, by Yann Souetre. This page in other languages: [Français](README.fr.md) · [Deutsch](README.de.md) · [Español](README.es.md) · [中文](README.zh.md) · [日本語](README.ja.md). The English version is the reference.*
