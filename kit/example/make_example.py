#!/usr/bin/env python3
"""Builds kit/example/ilan-merrow/ — a fictional adult character made ONLY from the placeholder kit (no image API).
Run after kit/gen_kit.py. Then: cp -r kit/example/ilan-merrow /tmp/ilan && python3 -m cof_cli.cli pack /tmp/ilan && python3 -m cof_cli.cli validate /tmp/ilan
(`cof pack` rewrites the folder it packs, so pack a copy.)"""
import hashlib, json, os, shutil

HERE = os.path.dirname(os.path.abspath(__file__))
KIT = os.path.dirname(HERE)
OUT = os.path.join(HERE, "ilan-merrow")
idx = {i["id"]: i for i in json.load(open(os.path.join(KIT, "index.json")))["items"]}
voices = {v["id"]: v for v in json.load(open(os.path.join(KIT, "voices.json")))["voices"]}
DST = "http://cv.iptc.org/newscodes/digitalsourcetype/algorithmicMedia"
GEN = "cof-placeholder-kit/1.0.0 (kit/gen_kit.py)"

if os.path.exists(OUT):
    shutil.rmtree(OUT)
assets = []


def asset(item_id, dest, role, **extra):
    it = idx[item_id]
    f = next(x for x in it["files"] if x["path"].endswith(".webp"))
    os.makedirs(os.path.dirname(os.path.join(OUT, dest)), exist_ok=True)
    shutil.copyfile(os.path.join(KIT, f["path"]), os.path.join(OUT, dest))
    a = {"id": "a-" + dest.replace("/", "-").replace(".", "-").replace("elements-", "")[:56], "path": dest, "role": role, "mediaType": "image/webp",
         "bytes": f["bytes"], "sha256": f["sha256"], "width": f["width"], "height": f["height"], "license": "CC0-1.0",
         "digitalSourceType": DST, "generator": GEN}
    a.update(extra)
    assets.append(a)
    return a["id"]


E1 = "human-androgynous-slim"
head = asset("portrait.%s.head.flat.slate" % E1, "elements/appearance/f1/head.front.webp", "view", subject="head", angle="front", framing="bust", style="cartoon")
body = asset("portrait.%s.body.flat.slate" % E1, "elements/appearance/b1/body.front.webp", "view", subject="body", angle="front", framing="full", style="cartoon")
env = asset("environment.cosy-living-room", "elements/appearance/e1/background.webp", "environment")

vp = voices["soft-androgynous"]
prof = {k: vp[k] for k in ("canonical", "speech_style", "emotion_range", "samples")}
prof["kit"] = vp["kit"]
os.makedirs(os.path.join(OUT, "elements/voice/v1"), exist_ok=True)
json.dump(prof, open(os.path.join(OUT, "elements/voice/v1/profile.json"), "w"), indent=2, ensure_ascii=False)

os.makedirs(os.path.join(OUT, "elements/personality/p1"), exist_ok=True)
card = {"spec": "chara_card_v3", "spec_version": "3.0", "data": {
    "name": "Ilan Merrow", "description": "Ilan Merrow, 34, freelance cartographer of imaginary places: maps for board games, novels and role-playing tables. Patient, curious, dry sense of humour; hates a map without a legend.",
    "personality": "Patient and observant; explains by drawing. Asks where the reader will stand before adding a road. Gently ironic, never in a hurry.",
    "scenario": "{{user}} visits Ilan's cosy flat-studio to commission the map of a world that exists only in a draft.",
    "first_mes": "*Ilan slides a sheet of tracing paper towards you.*\n\nHello. Before we draw anything: tell me where your story begins, and where it must never go.",
    "mes_example": "", "creator_notes": "COF placeholder-kit example: every image comes from the CC0 kit, no image API. Fictional character.", "system_prompt": "", "post_history_instructions": "",
    "alternate_greetings": [], "tags": ["fiction", "cartographer", "example"], "creator": "Yann Souetre", "character_version": "1.0.0", "extensions": {}, "group_only_greetings": []}}
json.dump(card, open(os.path.join(OUT, "elements/personality/p1/card.json"), "w"), indent=2, ensure_ascii=False)

age = {"value": 34, "unit": "years", "basis": "apparent"}
manifest = {
    "cof": "1.0", "id": "01K9KT3XMPK2NMRW5ZQ8B4VCDE", "name": "Ilan Merrow",
    "summary": "Cartographe indépendant·e de lieux imaginaires, 34 ans ; fictif, construit uniquement avec le kit de médias types. / Freelance cartographer of imaginary places, 34; fictional, built only from the placeholder media kit.",
    "fictional": True, "morphology": {"class": "human", "species": "human"}, "languages": ["en", "fr"],
    "tags": {"auto": ["adult", "human"], "manual": ["fiction", "example", "placeholder-kit"], "content": ["none"], "ip": {"original": True, "franchise": None, "based_on": None}},
    "elements": {
        "personality": {"variants": {"p1": {"kind": "card", "label": "Ilan Merrow", "card": "elements/personality/p1/card.json", "language": "en"}}},
        "appearance": {"variants": {
            "f1": {"kind": "face", "label": "Portrait (kit, flat)", "images": [head], "style": "cartoon", "age": age},
            "b1": {"kind": "body", "label": "Full body (kit, flat)", "images": [body], "style": "cartoon", "age": age},
            "e1": {"kind": "environment", "use": "background", "label": "Cosy living room (kit) / Salon chaleureux (kit)", "style": "cartoon", "images": [env]}}},
        "voice": {"variants": {"v1": {"kind": "described", "label": "Soft, androgynous (20s) — description only", "language": "en", "profile": "elements/voice/v1/profile.json"}}}},
    "presets": {"default": {"label": "Default", "slots": {"personality": ["p1"], "appearance": ["f1", "b1", "e1"], "voice": ["v1"]},
                            "style": "cartoon", "age_override": age, "primary_image": body}},
    "default_preset": "default",
    "priorities": {"visual": ["identity_weights", "images", "avatar", "descriptive"], "voice": ["samples", "described"]},
    "assets": assets,
    "rights": {"permissions": {"avatarPermission": "everyone", "commercialUsage": "personalProfit", "modification": "allowModification", "allowRedistribution": True, "creditNotation": "required",
                               "allowExcessivelyViolentUsage": False, "allowSexualUsage": False, "allowPoliticalOrReligiousUsage": False, "allowAntisocialOrHateUsage": False,
                               "allowVoiceCloning": False, "allowTraining": "none", "allowImpersonationOfRealPerson": False, "ageRating": "PEGI-3", "minUserAge": 0, "aiDisclosure": True}, "consent": None},
    "provenance": {"created": "2026-11-12T12:00:00Z", "modified": "2026-11-12T12:00:00Z", "generator": GEN, "source": [], "c2pa": None, "signatures": []},
    "metadata": {"@context": {"dc": "http://purl.org/dc/elements/1.1/"}, "dc:creator": ["Yann Souetre"], "dc:rights": "CC-BY-4.0 (character, text); CC0-1.0 (kit images)"},
}
json.dump(manifest, open(os.path.join(OUT, "manifest.json"), "w"), indent=2, ensure_ascii=False)
print("wrote", OUT)
