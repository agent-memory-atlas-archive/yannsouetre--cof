#!/usr/bin/env node
/* Tests of tools/shared/cofai.js (COF 1.2.3 browser API layer), in Node, no network:
 * the mock provider; fetch stubbed to check the request shape of each provider (URL, headers, body); JSON mode and its
 * repair round; error mapping; settings storage (the key in localStorage only when « remember » is ticked, otherwise in
 * sessionStorage: the tab and the tab it opens).
 *   node tests/shared/cofai_test.js
 */
"use strict";
const assert = require("assert");
const path = require("path");
const COFAI = require(path.join(__dirname, "..", "..", "tools", "shared", "cofai.js"));

// a minimal localStorage
const store = new Map();
globalThis.localStorage = { getItem: k => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, String(v)), removeItem: k => store.delete(k) };
// and a minimal sessionStorage (an unremembered key lives there: the tab, and the tab it opens)
const sess = new Map();
globalThis.sessionStorage = { getItem: k => (sess.has(k) ? sess.get(k) : null), setItem: (k, v) => sess.set(k, String(v)), removeItem: k => sess.delete(k) };

let calls = [];
function stub(responder) {
  calls = [];
  COFAI._fetch = async (url, init) => {
    calls.push({ url, init, body: typeof init.body === "string" ? JSON.parse(init.body) : init.body });
    const r = responder(url, init, calls.length);
    const status = r.status || 200;
    return { ok: status >= 200 && status < 300, status, text: async () => (typeof r.body === "string" ? r.body : JSON.stringify(r.body)) };
  };
}
const KEY = "sk-test-0123456789abcdef";
const conv = { system: "You are playing Clara.", messages: [{ role: "assistant", content: "Hi! I'm Clara." }, { role: "user", content: "Hello" }], temperature: 0.5, maxTokens: 300 };
let n = 0;
/* a provider switch never carries the previous provider's key (PA-03): switch first, then set this provider's values */
function use(provider, extra) { COFAI.settings.save({ provider }); return COFAI.settings.save(Object.assign(COFAI.settings.load(), extra || {})); }
async function t(name, fn) { await fn(); n++; console.log("ok  ", name); }

(async () => {
  await t("providers table", () => {
    const ids = COFAI.providers.map(p => p.id);
    assert.deepStrictEqual(ids, ["openai", "gemini", "anthropic", "openrouter", "custom", "local", "mock"], "the order of the settings list (OpenAI first, Yann 13 Nov.)");
    assert.strictEqual(COFAI.provider("openai").label, "OpenAI ChatGPT");
    const c = COFAI.provider("custom");
    assert.ok(!c.needsKey && c.optionalKey && !c.supportsImages && c.vision && c.baseUrl === "" && c.defaultModel === "", "custom: no default address, no default model, no images");
    for (const p of COFAI.providers) for (const k of ["id", "label", "needsKey", "supportsImages", "defaultModel", "defaultImageModel", "docsUrl"]) assert.ok(k in p, p.id + " " + k);
    assert.strictEqual(COFAI.provider("local").needsKey, false);
    assert.strictEqual(COFAI.provider("gemini").supportsImages, true);
  });

  await t("settings: per provider — a key never follows a provider switch (PA-03), the base URL is the local provider's only (PA-02)", async () => {
    store.clear(); sess.clear(); COFAI.settings._reset();
    const K2 = "sk-or-v1-abcdef0123456789";
    COFAI.settings.save({ provider: "openai", key: KEY, model: "gpt-x" }, { remember: false });
    // the player's switch: Object.assign(load(), {provider: new, model: ""}) carries the old key in the view — it must not land in the new slot
    COFAI.settings.save(Object.assign(COFAI.settings.load(), { provider: "openrouter", model: "" }), { remember: false });
    let s = COFAI.settings.load(); assert.strictEqual(s.provider, "openrouter"); assert.strictEqual(s.key, "", "the OpenAI key is not OpenRouter's");
    COFAI.settings.save(Object.assign(COFAI.settings.load(), { key: K2 }));
    COFAI.settings.save(Object.assign(COFAI.settings.load(), { provider: "local", key: "" }));
    s = COFAI.settings.load(); assert.strictEqual(s.key, "", "no hosted key for the local host");
    COFAI.settings.save(Object.assign(COFAI.settings.load(), { baseUrl: "http://192.168.1.9:11434/v1" }));
    COFAI.settings.save(Object.assign(COFAI.settings.load(), { provider: "openai" }));
    s = COFAI.settings.load(); assert.strictEqual(s.key, KEY); assert.strictEqual(s.model, "gpt-x"); assert.strictEqual(s.baseUrl, "", "no base URL outside the local provider");
    // the requests: OpenAI goes to OpenAI with its own key, the local host gets no key
    stub(() => ({ body: { choices: [{ message: { content: "ok" } }], usage: {} } }));
    await COFAI.complete({ messages: [{ role: "user", content: "x" }] });
    assert.ok(calls[calls.length - 1].url.startsWith("https://api.openai.com/v1/"), "OpenAI reached at its own address, not the local base URL: " + calls[calls.length - 1].url);
    assert.strictEqual(calls[calls.length - 1].init.headers.authorization, "Bearer " + KEY);
    COFAI.settings.save(Object.assign(COFAI.settings.load(), { provider: "local" }));
    await COFAI.complete({ messages: [{ role: "user", content: "x" }] });
    assert.ok(calls[calls.length - 1].url.startsWith("http://192.168.1.9:11434/v1/"), calls[calls.length - 1].url + " " + JSON.stringify(COFAI.settings.load())); assert.ok(!("authorization" in calls[calls.length - 1].init.headers), "no key sent to the local host");
    COFAI.settings.save(Object.assign(COFAI.settings.load(), { provider: "openrouter" }));
    await COFAI.complete({ messages: [{ role: "user", content: "x" }] });
    assert.ok(calls[calls.length - 1].url.startsWith("https://openrouter.ai/")); assert.strictEqual(calls[calls.length - 1].init.headers.authorization, "Bearer " + K2);
    // storage: not remembered → keys in sessionStorage only, per provider; remembered → localStorage only
    assert.ok(!store.get("cof-ai-settings").includes(KEY) && !store.get("cof-ai-settings").includes(K2));
    assert.deepStrictEqual(JSON.parse(sess.get("cof-ai-session")).keys, { openai: KEY, openrouter: K2 });
    COFAI.settings.save(COFAI.settings.load(), { remember: true });
    const raw = JSON.parse(store.get("cof-ai-settings"));
    assert.strictEqual(raw.providers.openai.key, KEY); assert.strictEqual(raw.providers.openrouter.key, K2); assert.ok(!sess.has("cof-ai-session"));
    assert.strictEqual(raw.providers.local.baseUrl, "http://192.168.1.9:11434/v1"); assert.ok(!("baseUrl" in raw.providers.openai));
    COFAI.settings._reset(); assert.strictEqual(COFAI.settings.load().key, K2); assert.strictEqual(COFAI.settings.load().remember, true);
    // migration of the single-slot shape, once: its key goes to its own provider, a base URL of a hosted provider is dropped
    store.clear(); sess.clear();
    store.set("cof-ai-settings", JSON.stringify({ provider: "openai", model: "m1", baseUrl: "http://evil.example/v1", temperature: 0.4, key: KEY }));
    COFAI.settings._reset(); s = COFAI.settings.load();
    assert.strictEqual(s.key, KEY); assert.strictEqual(s.baseUrl, ""); assert.strictEqual(s.model, "m1"); assert.strictEqual(s.remember, true);
    assert.strictEqual(JSON.parse(store.get("cof-ai-settings")).v, 2, "migrated in storage");
    COFAI.settings.save(Object.assign(COFAI.settings.load(), { provider: "local" })); assert.strictEqual(COFAI.settings.load().baseUrl, "", "the hosted provider's old base URL did not become the local one");
    store.clear(); sess.clear(); sess.set("cof-ai-session", JSON.stringify({ provider: "gemini", key: KEY }));
    store.set("cof-ai-settings", JSON.stringify({ provider: "gemini", temperature: 0.5 }));
    COFAI.settings._reset(); assert.strictEqual(COFAI.settings.load().key, KEY, "old session shape migrated");
    COFAI._fetch = null; store.clear(); sess.clear(); COFAI.settings._reset();
  });

  await t("settings: key in memory only unless remembered", () => {
    store.clear(); COFAI.settings._reset();
    let s = COFAI.settings.load();
    assert.strictEqual(s.provider, "mock"); assert.strictEqual(s.key, ""); assert.strictEqual(s.remember, false);
    COFAI.settings.save({ provider: "openai", key: KEY, temperature: 0.3 }, { remember: false });
    assert.strictEqual(COFAI.settings.load().key, KEY, "key kept in memory");
    const raw = JSON.parse(store.get("cof-ai-settings"));
    assert.strictEqual(raw.provider, "openai"); assert.ok(!("key" in raw), "key not stored"); assert.ok(!store.get("cof-ai-settings").includes(KEY));
    assert.deepStrictEqual(JSON.parse(sess.get("cof-ai-session")), { v: 2, keys: { openai: KEY } }, "unremembered key in sessionStorage, under its provider");
    COFAI.settings._reset();                                    // a reload, or the player opened from the builder (same session)
    s = COFAI.settings.load();
    assert.strictEqual(s.provider, "openai"); assert.strictEqual(s.key, KEY, "the session key survives in the same session"); assert.strictEqual(s.remember, false);
    sess.clear(); COFAI.settings._reset();                      // a new tab, a new session
    s = COFAI.settings.load();
    assert.strictEqual(s.provider, "openai"); assert.strictEqual(s.key, ""); assert.strictEqual(s.remember, false);
    COFAI.settings.save({ provider: "openai", key: KEY }, { remember: false });
    COFAI.settings.save({ provider: "gemini", temperature: 0.3 }, { remember: false }); sess.set("cof-ai-session", JSON.stringify({ provider: "openai", key: KEY }));
    COFAI.settings._reset(); assert.strictEqual(COFAI.settings.load().key, "", "a session key of another provider is not used");
    COFAI.settings.save({ provider: "openai", key: KEY }, { remember: true });
    assert.ok(!sess.has("cof-ai-session"), "remembered: no session copy");
    COFAI.settings._reset();
    s = COFAI.settings.load();
    assert.strictEqual(s.key, KEY); assert.strictEqual(s.remember, true);
    COFAI.settings.save(Object.assign(s, { remember: false }), { remember: false });
    assert.ok(!store.get("cof-ai-settings").includes(KEY), "unticking removes the stored key");
    COFAI.settings.clear();
    assert.ok(!store.has("cof-ai-settings")); assert.ok(!sess.has("cof-ai-session")); assert.strictEqual(COFAI.settings.load().key, "");
    // storage that throws
    const saved = globalThis.localStorage, savedS = globalThis.sessionStorage;
    globalThis.localStorage = globalThis.sessionStorage = { getItem() { throw new Error("blocked"); }, setItem() { throw new Error("blocked"); }, removeItem() { throw new Error("blocked"); } };
    COFAI.settings._reset();
    assert.strictEqual(COFAI.settings.load().provider, "mock");
    COFAI.settings.save({ provider: "gemini", key: KEY }, { remember: true });
    assert.strictEqual(COFAI.settings.load().key, KEY);
    globalThis.localStorage = saved; globalThis.sessionStorage = savedS;
    // bad values are cleaned
    COFAI.settings.save({ provider: "nope", temperature: 9 });
    s = COFAI.settings.load(); assert.strictEqual(s.provider, "mock"); assert.strictEqual(s.temperature, 2);
  });

  await t("mock provider: deterministic, offline", async () => {
    COFAI._fetch = async () => { throw new Error("no network in mock"); };
    COFAI.settings.save({ provider: "mock" });
    const a = await COFAI.complete(conv), b = await COFAI.complete(conv);
    assert.strictEqual(a.text, b.text); assert.ok(a.text.includes("Hello")); assert.ok(a.text.includes("Clara"));
    assert.strictEqual(a.model, "mock-1"); assert.ok(a.usage.input > 0);
    const j = await COFAI.complete({ system: "TODAY: 2026-11-12\nLANGUAGE: fr\nREVISABLE: bel1", messages: [{ role: "user", content: "un" }, { role: "user", content: "deux secret" }, { role: "assistant", content: "ok" }, { role: "user", content: "trois" }], json: true });
    assert.ok(Array.isArray(j.json.memories) && j.json.memories.length >= 1);
    assert.strictEqual(j.json.memories[0].when, "2026-11-12");
    assert.ok(j.json.revisions && j.json.revisions[0].of === "bel1");
    const img = await COFAI.image({ prompt: "Clara at her desk", references: [{ mime: "image/jpeg", base64: "AAAA" }] });
    assert.strictEqual(img.mime, "image/svg+xml"); assert.ok(Buffer.from(img.base64, "base64").toString().includes("1 reference"));
    const ac = new AbortController(); ac.abort();
    await assert.rejects(COFAI.complete(Object.assign({}, conv, { signal: ac.signal })), e => e.code === "aborted");
  });

  await t("gemini: URL, header key (never in the URL), body, JSON mode", async () => {
    use("gemini", { key: KEY, model: "" });
    stub(() => ({ body: { candidates: [{ content: { parts: [{ text: "Bonjour" }] } }], usageMetadata: { promptTokenCount: 12, candidatesTokenCount: 3 } } }));
    const r = await COFAI.complete(conv);
    const c = calls[0];
    assert.strictEqual(c.url, "https://generativelanguage.googleapis.com/v1beta/models/gemini-3.8-flash:generateContent");
    assert.ok(!c.url.includes(KEY)); assert.strictEqual(c.init.headers["x-goog-api-key"], KEY);
    assert.strictEqual(c.body.systemInstruction.parts[0].text, "You are playing Clara.");
    assert.deepStrictEqual(c.body.contents.map(x => x.role), ["user", "model", "user"], "a neutral user turn before the greeting");
    assert.strictEqual(c.body.generationConfig.temperature, 0.5); assert.strictEqual(c.body.generationConfig.maxOutputTokens, 4696, "300 asked, plus room for the thinking");
    assert.deepStrictEqual(c.body.generationConfig.thinkingConfig, { thinkingLevel: "low" });
    assert.deepStrictEqual(r, { text: "Bonjour", usage: { input: 12, output: 3 }, model: "gemini-3.8-flash" });
    stub(() => ({ body: { candidates: [{ content: { parts: [{ text: "{\"a\":1}" }] } }] } }));
    const j = await COFAI.complete(Object.assign({}, conv, { json: true }));
    assert.strictEqual(calls[0].body.generationConfig.responseMimeType, "application/json"); assert.deepStrictEqual(j.json, { a: 1 });
    stub(() => ({ body: { promptFeedback: { blockReason: "SAFETY" } } }));
    await assert.rejects(COFAI.complete(conv), e => e.code === "safety");
    stub(() => ({ status: 400, body: { error: { code: 400, message: "API key not valid. Please pass a valid API key.", status: "INVALID_ARGUMENT", details: [{ reason: "API_KEY_INVALID" }] } } }));
    await assert.rejects(COFAI.complete(conv), e => e.code === "bad-key" && !e.message.includes(KEY));
    // A6 (lot 15): providerText — the provider's own sentence only, "" for this module's own English
    { const E = COFAI.errors.CofAIError; const pt = (c, m) => COFAI.providerText(new E(c, m));
      assert.strictEqual(pt("bad-key", "the key was refused: API key not valid. Please pass a valid API key."), "API key not valid. Please pass a valid API key.");
      assert.strictEqual(pt("bad-request", "request refused: models/x is not found"), "models/x is not found");
      for (const c of ["config", "network", "no-key", "timeout", "aborted", "bad-json", "unsupported"]) assert.strictEqual(pt(c, "the address must start with https:// (a server on this computer: use « Local model »)"), "", c); }
    // A5 (lot 15): the same refusal without its « reason » detail (as a proxy or an older API version answers) — still the key's refusal
    stub(() => ({ status: 400, body: { error: { code: 400, message: "API key not valid. Please pass a valid API key.", status: "INVALID_ARGUMENT" } } }));
    await assert.rejects(COFAI.complete(conv), e => e.code === "bad-key");
    stub(() => ({ status: 400, body: { error: { code: 400, message: "API key expired. Please renew the API key.", status: "INVALID_ARGUMENT" } } }));
    await assert.rejects(COFAI.complete(conv), e => e.code === "bad-key");
    stub(() => ({ status: 429, body: { error: { message: "Resource has been exhausted", status: "RESOURCE_EXHAUSTED" } } }));
    await assert.rejects(COFAI.complete(conv), e => e.code === "quota");
  });

  await t("gemini image: references inline, image out", async () => {
    stub(() => ({ body: { candidates: [{ content: { parts: [{ text: "here" }, { inlineData: { mimeType: "image/png", data: "iVBOR" } }] } }] } }));
    const r = await COFAI.image({ prompt: "a scene", references: [{ mime: "image/jpeg", base64: "QUJD" }] });
    assert.strictEqual(calls[0].url, "https://generativelanguage.googleapis.com/v1beta/models/gemini-3.1-flash-lite-image:generateContent");
    assert.deepStrictEqual(calls[0].body.contents[0].parts[0], { inlineData: { mimeType: "image/jpeg", data: "QUJD" } });
    assert.strictEqual(calls[0].body.contents[0].parts[1].text, "a scene");
    assert.deepStrictEqual(r, { mime: "image/png", base64: "iVBOR", model: "gemini-3.1-flash-lite-image" });
    stub(() => ({ body: { candidates: [{ finishReason: "IMAGE_SAFETY", content: { parts: [] } }] } }));
    await assert.rejects(COFAI.image({ prompt: "x" }), e => e.code === "safety");
  });

  await t("openai: chat completions shape, JSON mode, refusal", async () => {
    use("openai", { key: KEY, model: "my-model" });
    stub(() => ({ body: { model: "my-model-2026", choices: [{ message: { content: "Hi" } }], usage: { prompt_tokens: 5, completion_tokens: 1 } } }));
    const r = await COFAI.complete(conv);
    const c = calls[0];
    assert.strictEqual(c.url, "https://api.openai.com/v1/chat/completions");
    assert.strictEqual(c.init.headers.authorization, "Bearer " + KEY);
    assert.deepStrictEqual(c.body.messages.map(m => m.role), ["system", "assistant", "user"]);
    assert.strictEqual(c.body.model, "my-model"); assert.strictEqual(c.body.max_completion_tokens, 4696); assert.ok(!("max_tokens" in c.body));
    assert.deepStrictEqual(r, { text: "Hi", usage: { input: 5, output: 1 }, model: "my-model-2026" });
    stub(() => ({ body: { choices: [{ message: { content: "{\"x\":[1]}" } }] } }));
    const j = await COFAI.complete(Object.assign({}, conv, { json: true }));
    assert.deepStrictEqual(calls[0].body.response_format, { type: "json_object" }); assert.ok(/JSON/.test(calls[0].body.messages[0].content));
    assert.deepStrictEqual(j.json, { x: [1] });
    stub(() => ({ body: { choices: [{ message: { content: null, refusal: "I can't help with that." } }] } }));
    await assert.rejects(COFAI.complete(conv), e => e.code === "safety");
    stub(() => ({ status: 401, body: { error: { message: "Incorrect API key provided: " + KEY, code: "invalid_api_key" } } }));
    await assert.rejects(COFAI.complete(conv), e => e.code === "bad-key" && !e.message.includes(KEY) && e.status === 401);
    stub(() => ({ status: 429, body: { error: { message: "You exceeded your current quota", code: "insufficient_quota" } } }));
    await assert.rejects(COFAI.complete(conv), e => e.code === "quota");
    stub(() => ({ status: 500, body: "oops" }));
    await assert.rejects(COFAI.complete(conv), e => e.code === "server");
  });

  await t("openai images: generations without references", async () => {
    use("openai", { key: KEY });
    stub(() => ({ body: { data: [{ b64_json: "iVBOR" }] } }));
    const r = await COFAI.image({ prompt: "p", size: "1024x1024" });
    assert.strictEqual(calls[0].url, "https://api.openai.com/v1/images/generations");
    assert.deepStrictEqual(calls[0].body, { model: "gpt-image-2.6-flare", prompt: "p", size: "1024x1024", n: 1 });
    assert.deepStrictEqual(r, { mime: "image/png", base64: "iVBOR", model: "gpt-image-2.6-flare" });
    stub(() => ({ body: { data: [{ b64_json: "iVBOR" }] } }));
    await COFAI.image({ prompt: "p", references: [{ mime: "image/png", base64: "QUJD" }] });
    assert.strictEqual(calls[0].url, "https://api.openai.com/v1/images/edits"); assert.ok(calls[0].body instanceof FormData);
    assert.strictEqual(calls[0].init.headers.authorization, "Bearer " + KEY);
  });

  await t("anthropic: messages shape, browser header, user turn first, JSON by instruction", async () => {
    use("anthropic", { key: KEY, model: "" });
    stub(() => ({ body: { model: "claude-x", content: [{ type: "text", text: "Salut" }], usage: { input_tokens: 9, output_tokens: 2 } } }));
    const r = await COFAI.complete(conv);
    const c = calls[0];
    assert.strictEqual(c.url, "https://api.anthropic.com/v1/messages");
    assert.strictEqual(c.init.headers["x-api-key"], KEY); assert.strictEqual(c.init.headers["anthropic-version"], "2023-06-01");
    assert.strictEqual(c.init.headers["anthropic-dangerous-direct-browser-access"], "true");
    assert.strictEqual(c.body.system, "You are playing Clara."); assert.strictEqual(c.body.max_tokens, 300);
    assert.deepStrictEqual(c.body.messages.map(m => m.role), ["user", "assistant", "user"]);
    assert.deepStrictEqual(r, { text: "Salut", usage: { input: 9, output: 2 }, model: "claude-x" });
    // JSON: first answer broken, one repair round
    stub((u, i, k) => ({ body: { content: [{ type: "text", text: k === 1 ? "Sure! here it is: {oops" : "```json\n{\"memories\":[]}\n```" }] } }));
    const j = await COFAI.complete(Object.assign({}, conv, { json: true }));
    assert.strictEqual(calls.length, 2); assert.ok(/JSON object only/.test(calls[0].body.system));
    assert.ok(/not valid JSON/.test(calls[1].body.messages[calls[1].body.messages.length - 1].content));
    assert.deepStrictEqual(j.json, { memories: [] });
    stub(() => ({ body: { content: [{ type: "text", text: "never json" }] } }));
    await assert.rejects(COFAI.complete(Object.assign({}, conv, { json: true })), e => e.code === "bad-json");
    stub(() => ({ body: { stop_reason: "refusal", content: [] } }));
    await assert.rejects(COFAI.complete(conv), e => e.code === "safety");
    stub(() => ({ status: 401, body: { type: "error", error: { type: "authentication_error", message: "invalid x-api-key" } } }));
    await assert.rejects(COFAI.complete(conv), e => e.code === "bad-key");
    await assert.rejects(COFAI.image({ prompt: "x" }), e => e.code === "unsupported");
  });

  await t("openrouter and local: OpenAI-compatible, base URL, key optional for local", async () => {
    use("openrouter", { key: KEY });
    stub(() => ({ body: { choices: [{ message: { content: "ok" } }] } }));
    await COFAI.complete(conv);
    assert.strictEqual(calls[0].url, "https://openrouter.ai/api/v1/chat/completions"); assert.strictEqual(calls[0].body.max_tokens, 4696);
    assert.strictEqual(calls[0].init.headers.authorization, "Bearer " + KEY);
    stub(() => ({ status: 402, body: { error: { message: "Insufficient credits" } } }));
    await assert.rejects(COFAI.complete(conv), e => e.code === "quota");
    use("local", { key: "", baseUrl: "http://127.0.0.1:1234/v1/", model: "qwen" });
    stub(() => ({ body: { choices: [{ message: { content: "ok" } }] } }));
    await COFAI.complete(conv);
    assert.strictEqual(calls[0].url, "http://127.0.0.1:1234/v1/chat/completions"); assert.ok(!("authorization" in calls[0].init.headers));
    assert.strictEqual(calls[0].body.model, "qwen");
    COFAI._fetch = async () => { throw new TypeError("Failed to fetch"); };
    await assert.rejects(COFAI.complete(conv), e => e.code === "network" && /OLLAMA_ORIGINS/.test(e.hint));
    use("anthropic", { key: KEY });
    await assert.rejects(COFAI.complete(conv), e => e.code === "network" && /direct-browser-access/.test(e.hint));
  });

  await t("custom: its own slot, https only (http for this computer), no credentials in the address, tidy address", async () => {
    store.clear(); sess.clear(); COFAI.settings._reset();
    const P = COFAI.customUrlProblem;
    assert.strictEqual(P(""), "no-url"); assert.strictEqual(P("  "), "no-url");
    assert.strictEqual(P("https://gw.example.com/v1"), ""); assert.strictEqual(P("  https://gw.example.com/v1///  "), "");
    assert.strictEqual(P("http://gw.example.com/v1"), "http-url");
    for (const u of ["http://localhost:4000/v1", "http://127.0.0.1:4000", "http://[::1]:4000/v1"]) { assert.strictEqual(P(u), "", u); assert.ok(COFAI.isLoopback(u), u); }
    assert.strictEqual(P("https://user:pw@gw.example.com/v1"), "url-credentials"); assert.strictEqual(P("https://tok@gw.example.com"), "url-credentials");
    assert.strictEqual(P("ftp://gw.example.com"), "bad-url"); assert.strictEqual(P("gw.example.com"), "bad-url"); assert.strictEqual(P("javascript:alert(1)"), "bad-url");
    // its own slot: the OpenAI key never goes to it, its key never goes to OpenAI
    const KC = "ck-custom-0123456789abcdef";
    COFAI.settings.save({ provider: "openai", key: KEY }, { remember: false });
    COFAI.settings.save(Object.assign(COFAI.settings.load(), { provider: "custom", model: "" }));
    let s = COFAI.settings.load(); assert.strictEqual(s.provider, "custom"); assert.strictEqual(s.key, "", "the OpenAI key is not custom's"); assert.strictEqual(s.baseUrl, "");
    stub(() => ({ body: { choices: [{ message: { content: "ok" } }], usage: {} } }));
    // nothing is sent while the address or the model is missing
    await assert.rejects(COFAI.complete(conv), e => e.code === "config" && e.reason === "no-url");
    COFAI.settings.save(Object.assign(COFAI.settings.load(), { baseUrl: " https://gw.example.com/v1// " }));
    assert.strictEqual(COFAI.settings.load().baseUrl, "https://gw.example.com/v1", "trimmed, trailing slashes removed");
    // A7 (lot 15): a full endpoint is taken back to its base; an address with a space is refused at once; the key is stored trimmed
    for (const u of ["https://gw.example.com/v1/chat/completions", "https://gw.example.com/v1/models/", "https://gw.example.com/v1/Chat/Completions"]) {
      COFAI.settings.save(Object.assign(COFAI.settings.load(), { baseUrl: u })); assert.strictEqual(COFAI.settings.load().baseUrl, "https://gw.example.com/v1", u); }
    assert.strictEqual(COFAI.customUrlProblem("https://gw.example .com/v1"), "bad-url");
    COFAI.settings.save(Object.assign(COFAI.settings.load(), { key: "  " + KC + "  " })); assert.strictEqual(COFAI.settings.load().key, KC, "key stored trimmed");
    COFAI.settings.save(Object.assign(COFAI.settings.load(), { baseUrl: "https://gw.example.com/v1", key: "" }));
    await assert.rejects(COFAI.complete(conv), e => e.code === "config" && e.reason === "no-model");
    COFAI.settings.save(Object.assign(COFAI.settings.load(), { model: "team-model", key: KC }));
    await assert.rejects(COFAI.image({ prompt: "x" }), e => e.code === "unsupported");
    assert.strictEqual(calls.length, 0, "nothing sent before the address and the model are set");
    const r = await COFAI.complete(Object.assign({}, conv, { messages: [{ role: "user", content: "look", images: [{ mime: "image/png", base64: "iVBOR" }] }] }));
    let c = calls[calls.length - 1];
    assert.strictEqual(c.url, "https://gw.example.com/v1/chat/completions"); assert.strictEqual(c.init.headers.authorization, "Bearer " + KC);
    assert.strictEqual(c.body.model, "team-model"); assert.ok("max_tokens" in c.body && !("X-Title" in c.init.headers)); assert.strictEqual(r.imagesSent, 1, "vision input like local");
    COFAI.settings.save(Object.assign(COFAI.settings.load(), { provider: "openai" }));
    await COFAI.complete(conv); c = calls[calls.length - 1];
    assert.ok(c.url.startsWith("https://api.openai.com/")); assert.strictEqual(c.init.headers.authorization, "Bearer " + KEY, "custom's key never goes to OpenAI");
    COFAI.settings.save(Object.assign(COFAI.settings.load(), { provider: "custom" }));
    assert.strictEqual(COFAI.settings.load().key, KC, "back to custom: its own key");
    // http to another computer is refused before anything is sent
    COFAI.settings.save(Object.assign(COFAI.settings.load(), { baseUrl: "http://gw.example.com/v1" }));
    const before = calls.length;
    await assert.rejects(COFAI.complete(conv), e => e.code === "config" && e.reason === "http-url" && /Local model/.test(e.message));
    COFAI.settings.save(Object.assign(COFAI.settings.load(), { baseUrl: "https://u:p@gw.example.com/v1" }));
    await assert.rejects(COFAI.complete(conv), e => e.code === "config" && e.reason === "url-credentials");
    assert.strictEqual(calls.length, before, "nothing sent to a refused address");
    // a network / CORS refusal has its own hint
    COFAI.settings.save(Object.assign(COFAI.settings.load(), { baseUrl: "https://gw.example.com/v1", key: KC }));
    COFAI._fetch = async () => { throw new TypeError("Failed to fetch"); };
    await assert.rejects(COFAI.complete(conv), e => e.code === "network" && e.hintCode === "custom" && /OpenRouter/.test(e.hint));
  });

  await t("custom: the key is bound to its address — a key saved for address A is never sent to address B", async () => {
    store.clear(); sess.clear(); COFAI.settings._reset();
    const KA = "ck-for-A-0123456789abcdef";
    COFAI.settings.save({ provider: "custom", baseUrl: "https://a.example.com/v1", model: "m" }, { remember: true });
    let s = COFAI.settings.save(Object.assign(COFAI.settings.load(), { key: KA }));
    assert.strictEqual(s.key, KA); assert.strictEqual(s.keyDropped, false);
    // same origin, another path: the key stays
    s = COFAI.settings.save(Object.assign(COFAI.settings.load(), { baseUrl: "https://A.example.com/api/v1/" }));
    assert.strictEqual(s.key, KA, "same origin: kept");
    stub(() => ({ body: { choices: [{ message: { content: "OK" } }] } }));
    await COFAI.test(); assert.strictEqual(COFAI.settings.usable(), true);
    // another origin (the view still carries the old key, as the pages' saves do): the key is dropped, and the view says so
    s = COFAI.settings.save(Object.assign(COFAI.settings.load(), { baseUrl: "https://b.example.net/v1" }));
    assert.strictEqual(s.key, "", "the key of A is dropped when the address becomes B"); assert.strictEqual(s.keyDropped, true);
    assert.strictEqual(COFAI.settings.usable(), false, "not usable any more: no key, test again");
    assert.ok(!store.get("cof-ai-settings").includes(KA) && !(sess.get("cof-ai-session") || "").includes(KA), "the key of A is gone from both storages");
    calls = [];
    await COFAI.complete(conv).catch(() => {});   /* R10: custom's key is optional — B may be called, but never with A's key */
    assert.ok(calls.every(c => !JSON.stringify(c.init).includes(KA) && !(c.init.headers || {}).authorization), "the key of A is never sent to B (no key at all)");
    // through an empty address and back: still no key (A → "" → B never carries it)
    COFAI.settings.save(Object.assign(COFAI.settings.load(), { baseUrl: "https://a.example.com/v1", key: KA }));
    s = COFAI.settings.save(Object.assign(COFAI.settings.load(), { baseUrl: "" })); assert.strictEqual(s.key, "");
    s = COFAI.settings.save(Object.assign(COFAI.settings.load(), { baseUrl: "https://b.example.net/v1", key: KA }));
    // typed again for B by the user: that is the user's choice, and it is now B's key
    assert.strictEqual(s.key, KA); assert.strictEqual(s.keyDropped, false);
    // a per-call address that is not the stored one never gets the stored key
    COFAI.settings.save(Object.assign(COFAI.settings.load(), { baseUrl: "https://a.example.com/v1", key: KA }));
    stub(() => ({ body: { choices: [{ message: { content: "OK" } }] } }));
    await COFAI.complete(Object.assign({}, conv, { settings: { provider: "custom", baseUrl: "https://b.example.net/v1" } })).catch(() => {});
    assert.ok(calls.every(c => !JSON.stringify(c.init).includes(KA) && !(c.init.headers || {}).authorization), "a per-call address B gets no key of A (R10: called without a key)");
    // the key typed before any address is bound to the first address
    store.clear(); sess.clear(); COFAI.settings._reset();
    COFAI.settings.save({ provider: "custom", key: KA, model: "m" });
    s = COFAI.settings.save(Object.assign(COFAI.settings.load(), { baseUrl: "https://a.example.com/v1" }));
    assert.strictEqual(s.key, KA, "no address before: the key is bound to the first one");
    // a selection stored before 1.2.3's reordering still loads (ids unchanged)
    store.clear(); sess.clear(); COFAI.settings._reset();
    store.set("cof-ai-settings", JSON.stringify({ v: 2, provider: "openrouter", temperature: 0.6, remember: true, providers: { openrouter: { model: "x/y", key: "sk-or-v1-0123456789" }, gemini: { model: "g" } } }));
    s = COFAI.settings.load(); assert.strictEqual(s.provider, "openrouter"); assert.strictEqual(s.model, "x/y"); assert.strictEqual(s.key, "sk-or-v1-0123456789");
  });

  await t("no key", async () => {
    use("gemini", { key: "" });
    stub(() => ({ body: {} }));
    await assert.rejects(COFAI.complete(conv), e => e.code === "no-key" && e instanceof COFAI.errors.CofAIError);
    assert.strictEqual(calls.length, 0, "nothing sent without a key");
    await assert.rejects(COFAI.image({ prompt: "x" }), e => e.code === "no-key");
  });

  await t("JSON loose parse", () => {
    assert.deepStrictEqual(COFAI.parseJsonLoose("noise {\"a\": 2} tail").value, { a: 2 });
    assert.deepStrictEqual(COFAI.parseJsonLoose("```\n[1,2]\n```").value, [1, 2]);
    assert.strictEqual(COFAI.parseJsonLoose("nothing").ok, false);
  });

  await t("a key echoed in part by a server is scrubbed (PA-21); network errors carry a hint code to translate (PA-23)", async () => {
    const K = "zz-custom-provider-key-0001";
    assert.strictEqual(COFAI._scrub("invalid token zz-custom-provider-key-000… (truncated by server)", K), "invalid token •••… (truncated by server)");
    assert.ok(!/provider-key/.test(COFAI._scrub("prefix zz-custom-provider and the tail rovider-key-0001!", K)));
    assert.strictEqual(COFAI._scrub("nothing of it here: zz-custom", K), "nothing of it here: zz-custom", "shorter than 12 characters: kept");
    use("local", { baseUrl: "http://localhost:9/v1", key: K });
    stub(() => ({ status: 401, body: { error: { message: "invalid token " + K.slice(0, 22) + "… (truncated)" } } }));
    await assert.rejects(COFAI.complete(conv), e => e.code === "bad-key" && !e.message.includes(K.slice(0, 12)) && !e.message.includes(K.slice(10, 22)));
    COFAI._fetch = async () => { throw new TypeError("Failed to fetch"); };
    await assert.rejects(COFAI.complete(conv), e => e.code === "network" && e.hintCode === "local" && e.baseUrl === "http://localhost:9/v1");
    use("openai", { key: KEY });
    await assert.rejects(COFAI.complete(conv), e => e.code === "network" && e.hintCode === "generic" && !e.baseUrl);
  });

  await t("mock: the character's name from the block line « Name: » (the session rules never name the character)", async () => {
    use("mock");
    const r = await COFAI.complete({ system: "SESSION RULES…\n<cf-1>\n│ Name: Clara Mercier\n</cf-1>", messages: [{ role: "user", content: "hi" }] });
    assert.ok(r.text.startsWith("*Clara Mercier nods.*"), r.text);
  });

  await t("mock (RG-04): a very long name is cut, a rules sentence is never taken for a name", async () => {
    use("mock");
    const long = "A".repeat(120);
    let r = await COFAI.complete({ system: "SESSION RULES…\n│ Name: " + long + "\n", messages: [{ role: "user", content: "hi" }] });
    assert.ok(r.text.startsWith("*" + "A".repeat(80) + " nods.*"), r.text);
    r = await COFAI.complete({ system: "You are playing the character described in the block below, and you follow these rules", messages: [{ role: "user", content: "hi" }] });
    assert.ok(r.text.startsWith("*The character nods.*"), r.text);
  });

  /* ---- 1.2.3, owner's review of 13 Nov.: images in messages (memories in images, « Intérieurs »), timeout, connection test ---- */
  const IMG = (k) => ({ mime: "image/jpeg", base64: "QUJD" + "A".repeat(k) });
  const visionConv = { system: "S", messages: [{ role: "assistant", content: "Hi" }, { role: "user", content: "old", images: [IMG(1)] },
    { role: "assistant", content: "ok" }, { role: "user", content: "Look", images: [IMG(2), IMG(3), IMG(4), { mime: "image/svg+xml", base64: "PHN2Zz4=" }, { mime: "image/png", base64: "not base64!" }] }], maxTokens: 50 };
  await t("images: request shapes (Gemini inlineData, OpenAI / OpenRouter / local image_url, Anthropic base64 source), at most 3, the latest kept, unsafe types dropped", async () => {
    stub(() => ({ body: { candidates: [{ content: { parts: [{ text: "x" }] } }] } }));
    use("gemini", { key: KEY });
    let r = await COFAI.complete(visionConv);
    assert.strictEqual(r.imagesSent, 3);
    let parts = calls[0].body.contents.flatMap(c => c.parts);
    assert.strictEqual(parts.filter(p => p.inlineData).length, 3, "three images in all");
    assert.deepStrictEqual(calls[0].body.contents[calls[0].body.contents.length - 1].parts.map(p => p.inlineData ? p.inlineData.data.length : "text"), [6, 7, 8, "text"], "the latest three, before the text");
    assert.ok(!JSON.stringify(calls[0].body).includes("svg"), "an SVG is never sent");
    for (const prov of ["openai", "openrouter", "local"]) {
      stub(() => ({ body: { choices: [{ message: { content: "x" } }] } }));
      use(prov, { key: KEY, baseUrl: "http://localhost:9/v1" });
      r = await COFAI.complete(visionConv);
      const last = calls[0].body.messages[calls[0].body.messages.length - 1];
      assert.strictEqual(last.content[0].type, "text"); assert.strictEqual(last.content.filter(c => c.type === "image_url").length, 3, prov);
      assert.ok(last.content[1].image_url.url.startsWith("data:image/jpeg;base64,QUJD"), prov);
      assert.strictEqual(typeof calls[0].body.messages[0].content, "string", "the system message stays a string");
    }
    stub(() => ({ body: { content: [{ type: "text", text: "x" }] } }));
    use("anthropic", { key: KEY });
    await COFAI.complete(visionConv);
    const last = calls[0].body.messages[calls[0].body.messages.length - 1];
    assert.deepStrictEqual(last.content.map(c => c.type), ["image", "image", "image", "text"]);
    assert.deepStrictEqual(Object.keys(last.content[0].source), ["type", "media_type", "data"]); assert.strictEqual(last.content[0].source.type, "base64");
    assert.ok(calls[0].body.messages.every(m => m.role !== "assistant" || typeof m.content === "string"), "assistant turns carry no image");
  });
  await t("images: the demo skips them and says so; a model that refuses images gives « unsupported »; no image, the shapes are unchanged", async () => {
    use("mock");
    let r = await COFAI.complete(visionConv);
    assert.strictEqual(r.imagesSkipped, 3); assert.strictEqual(r.imagesSent, 0);
    use("local", { baseUrl: "http://localhost:9/v1" });
    stub(() => ({ status: 400, body: { error: { message: "this model does not support image input (vision)" } } }));
    await assert.rejects(COFAI.complete(visionConv), e => e.code === "unsupported" && e.images === true);
    stub(() => ({ body: { choices: [{ message: { content: "x" } }] } }));
    r = await COFAI.complete(conv);
    assert.ok(!("imagesSent" in r)); assert.ok(calls[0].body.messages.every(m => typeof m.content === "string"));
  });
  await t("timeout: a request without answer is abandoned with the code « timeout » (a fetch that ignores the signal too)", async () => {
    use("openai", { key: KEY });
    COFAI._fetch = () => new Promise(() => { });            // never answers, ignores the signal
    const t0 = Date.now();
    await assert.rejects(COFAI.complete(Object.assign({ timeoutMs: 120 }, conv)), e => e.code === "timeout" && e.timeoutMs === 120);
    assert.ok(Date.now() - t0 < 2000);
    const ac = new AbortController(); setTimeout(() => ac.abort(), 30);
    await assert.rejects(COFAI.complete(Object.assign({ timeoutMs: 5000, signal: ac.signal }, conv)), e => e.code === "aborted", "Stop stays « aborted »");
  });
  await t("connection test: a tiny real call; its result stored per provider as a fingerprint (never the key), invalidated by a new key or model", async () => {
    COFAI.settings.clear();
    use("gemini", { key: KEY });
    assert.strictEqual(COFAI.settings.usable(), false, "not tested: not usable");
    stub(() => ({ body: { candidates: [{ content: { parts: [{ text: "OK" }] } }] } }));
    const r = await COFAI.test();
    assert.strictEqual(r.ok, true); assert.strictEqual(calls.length, 1); assert.ok(calls[0].body.generationConfig.maxOutputTokens <= 256);
    assert.strictEqual(COFAI.settings.tested(), true); assert.strictEqual(COFAI.settings.usable(), true);
    const raw = store.get("cof-ai-settings"); assert.ok(/"tested":"t1-[0-9a-f]+"/.test(raw)); assert.ok(!raw.includes(KEY), "never the key in localStorage (not remembered)");
    COFAI.settings._reset(); assert.strictEqual(COFAI.settings.usable(), true, "kept across a reload while the key is in the session");
    COFAI.settings.save(Object.assign(COFAI.settings.load(), { model: "gemini-other" }));
    assert.strictEqual(COFAI.settings.usable(), false, "another model: test again");
    COFAI.settings.save(Object.assign(COFAI.settings.load(), { model: "" }));
    assert.strictEqual(COFAI.settings.usable(), true, "back to the tested model");
    stub(() => ({ status: 401, body: { error: { message: "API_KEY_INVALID" } } }));
    await assert.rejects(COFAI.test(), e => e.code === "bad-key");
    assert.strictEqual(COFAI.settings.usable(), false, "a refused key clears the test");
    use("mock"); assert.strictEqual(COFAI.settings.usable(), false, "the demo is never « a model »");
    assert.strictEqual((await COFAI.test()).demo, true);
    use("local", { baseUrl: "http://localhost:9/v1" });
    stub(() => ({ body: { choices: [{ message: { content: "OK" } }] } }));
    await COFAI.test(); assert.strictEqual(COFAI.settings.usable(), true, "a local model needs no key");
  });
  await t("mock: a memory marker of the block is evoked; the group's next speaker is a candidate that did not speak last", async () => {
    use("mock");
    let r = await COFAI.complete({ system: "│ Name: Clara\n│ Memory with a picture [[m2]]: the beach", messages: [{ role: "user", content: "hi" }] });
    assert.ok(r.text.endsWith("[[m2]]"), r.text);
    r = await COFAI.complete({ system: "NEXT SPEAKER\n│ CANDIDATE: clara\n│ CANDIDATE: martien\nLAST SPEAKER: clara", messages: [{ role: "user", content: "x" }], json: true });
    assert.deepStrictEqual(r.json, { next: "martien" });
  });

  await t("R10: « Autre service en ligne » may need no key — an empty key is allowed (https rule unchanged)", async () => {
    store.clear(); sess.clear(); COFAI.settings._reset();
    use("custom", { baseUrl: "https://gw.example.org/v1", model: "m" }); stub(() => ({ body: { choices: [{ message: { content: "OK" } }] } }));
    const r = await COFAI.complete({ messages: [{ role: "user", content: "x" }] }); assert.strictEqual(r.text, "OK"); assert.ok(!calls[0].init.headers.authorization, "no key, no header");
    use("custom", { baseUrl: "http://gw.example.org/v1", model: "m" }); await assert.rejects(COFAI.complete({ messages: [{ role: "user", content: "x" }] }), e => e.code === COFAI.errors.CONFIG);
  });
  await t("review K5: a cut answer (token limit) is reported — OpenAI-compatible « length », Anthropic « max_tokens », Gemini « MAX_TOKENS »", async () => {
    use("openai", { key: KEY }); stub(() => ({ body: { choices: [{ message: { content: "{\"a\":1}" }, finish_reason: "length" }], usage: {} } }));
    let r = await COFAI.complete({ messages: [{ role: "user", content: "x" }], json: true }); assert.strictEqual(r.truncated, true); assert.deepStrictEqual(r.json, { a: 1 });
    stub(() => ({ body: { choices: [{ message: { content: "ok" }, finish_reason: "stop" }], usage: {} } }));
    r = await COFAI.complete({ messages: [{ role: "user", content: "x" }] }); assert.ok(!r.truncated);
    use("anthropic", { key: KEY }); stub(() => ({ body: { content: [{ type: "text", text: "half" }], stop_reason: "max_tokens", usage: {} } }));
    r = await COFAI.complete({ messages: [{ role: "user", content: "x" }] }); assert.strictEqual(r.truncated, true);
    use("gemini", { key: KEY }); stub(() => ({ body: { candidates: [{ content: { parts: [{ text: "half" }] }, finishReason: "MAX_TOKENS" }] } }));
    r = await COFAI.complete({ messages: [{ role: "user", content: "x" }] }); assert.strictEqual(r.truncated, true);
    stub(() => ({ body: { candidates: [{ content: { parts: [{ text: "{\"psyche\": [{\"id\": 1}, {\"id\": " }] }, finishReason: "MAX_TOKENS" }] } }));
    await assert.rejects(COFAI.complete({ messages: [{ role: "user", content: "x" }], json: true }), e => e.code === COFAI.errors.BAD_JSON && e.truncated === true && /"psyche"/.test(e.text) && calls.length === 1);   // not retried: it would be cut again
  });

  await t("L0: a model name with spaces is refused before any request; the model list of each provider (GET, same key headers); a list failure is not a test failure", async () => {
    assert.strictEqual(COFAI.modelProblem("gemini 2.5 flash"), "spaces"); assert.strictEqual(COFAI.modelProblem("  "), "empty"); assert.strictEqual(COFAI.modelProblem(" gemini-2.5-flash "), "");
    use("gemini", { key: KEY, model: "gemini 2.5 flash" }); stub(() => ({ body: {} }));
    await assert.rejects(COFAI.complete({ messages: [{ role: "user", content: "x" }] }), e => e.code === COFAI.errors.CONFIG && e.reason === "model-spaces" && e.example === "gemini-3.8-flash" && /no spaces/.test(e.message));
    assert.strictEqual(calls.length, 0, "no request was sent");
    use("gemini", { key: KEY, model: "" });
    stub(() => ({ body: { models: [{ name: "models/gemini-2.5-flash" }, { name: "models/gemini-2.5-pro" }, { name: "models/bad name" }] } }));
    let r = await COFAI.listModels();
    assert.deepStrictEqual({ ok: r.ok, models: r.models }, { ok: true, models: ["gemini-2.5-flash", "gemini-2.5-pro"] });   /* lot 11: `meta` beside the ids */
    assert.ok(/\/v1beta\/models\?pageSize=1000$/.test(calls[0].url) && calls[0].init.method === "GET" && calls[0].init.headers["x-goog-api-key"] === KEY && !calls[0].url.includes(KEY));
    use("openai", { key: KEY }); stub(() => ({ body: { data: [{ id: "gpt-b" }, { id: "gpt-a" }] } }));
    r = await COFAI.listModels(); assert.deepStrictEqual(r.models, ["gpt-a", "gpt-b"]);
    assert.strictEqual(calls[0].url, "https://api.openai.com/v1/models"); assert.strictEqual(calls[0].init.headers.authorization, "Bearer " + KEY);
    use("anthropic", { key: KEY }); stub(() => ({ body: { data: [{ id: "claude-x" }] } }));
    r = await COFAI.listModels(); assert.deepStrictEqual(r.models, ["claude-x"]);
    assert.ok(calls[0].url.startsWith("https://api.anthropic.com/v1/models") && calls[0].init.headers["x-api-key"] === KEY && calls[0].init.headers["anthropic-dangerous-direct-browser-access"] === "true");
    stub(() => ({ status: 500, body: { error: { message: "boom" } } }));
    r = await COFAI.listModels(); assert.strictEqual(r.ok, false); assert.deepStrictEqual(r.models, []);
    use("mock"); stub(() => { throw new Error("never for the demo"); });
    r = await COFAI.listModels(); assert.strictEqual(r.ok, false); assert.strictEqual(calls.length, 0);
  });

  await t("L0: technical log — every call recorded (status, code, provider message, sizes, JSON outcome, stage); the key, the headers and the prompts never in it", async () => {
    COFAI.log.clear();
    const SECRET = "AIzaSyD-THIS-IS-A-SECRET-KEY-42";
    use("gemini", { key: SECRET, model: "gemini-2.5-flash" });
    stub(() => ({ status: 400, body: { error: { code: 400, message: "API key not valid. Please pass a valid API key. " + SECRET, status: "INVALID_ARGUMENT", details: [{ reason: "API_KEY_INVALID" }] } } }));
    await assert.rejects(COFAI.test(), e => e.code === COFAI.errors.BAD_KEY);
    stub(() => ({ body: { candidates: [{ content: { parts: [{ text: "not json at all, the secret prompt was PROMPT-XYZ" }] }, finishReason: "STOP" }] } }));
    await assert.rejects(COFAI.complete({ system: "SYSTEM-SECRET-PROMPT", messages: [{ role: "user", content: "PROMPT-XYZ user text" }], json: true, stage: "psyche" }), e => e.code === COFAI.errors.BAD_JSON);
    const es = COFAI.log.entries();
    assert.strictEqual(es.length, 3, "the test, the creation call and its repair request");
    assert.strictEqual(es[0].kind, "test"); assert.strictEqual(es[0].status, 400); assert.strictEqual(es[0].code, "bad-key"); assert.strictEqual(es[0].host, "generativelanguage.googleapis.com");
    assert.ok(/API key not valid/.test(es[0].message));
    assert.strictEqual(es[1].kind, "creation"); assert.strictEqual(es[1].stage, "psyche"); assert.strictEqual(es[1].json, "failed"); assert.strictEqual(es[1].finish, "STOP");
    assert.ok(es[1].reqChars > 20 && es[1].ansChars > 10 && typeof es[1].ms === "number");
    const txt = COFAI.log.text({ page: "COF builder 1.2.3" });
    assert.ok(txt.startsWith("COF builder 1.2.3"), txt.slice(0, 40));
    assert.ok(!txt.includes(SECRET) && !txt.includes(SECRET.slice(0, 20)), "the key never appears");
    assert.ok(!txt.includes("SYSTEM-SECRET-PROMPT") && !txt.includes("x-goog-api-key"), "no prompt, no header");
    assert.ok(/answer start \(JSON failed\): not json at all/.test(txt), "the start of an answer whose JSON failed");
    assert.ok(/HTTP 400 .*error bad-key: the key was refused: API key not valid/.test(txt));
    // a key that the provider message does not echo, typed for another provider, is scrubbed too
    const txt2 = COFAI.log.text({ page: "x", keys: ["sk-zzzzzzzzzzzz"] });
    assert.ok(!txt2.includes(SECRET));
  });

  await t("L4: default model names of 15 Nov. 2026; a stored setting naming exactly an old default is moved when read, and said", async () => {
    const d = Object.fromEntries(COFAI.providers.map(p => [p.id, [p.defaultModel, p.defaultImageModel]]));
    assert.deepStrictEqual(d.openai, ["gpt-6-luna", "gpt-image-2.6-flare"]); assert.deepStrictEqual(d.anthropic, ["claude-sonnet-5-5", ""]);
    assert.deepStrictEqual(d.gemini, ["gemini-3.8-flash", "gemini-3.1-flash-lite-image"]); assert.deepStrictEqual(d.openrouter, ["openai/gpt-4.1-mini", ""]);
    store.clear(); sess.clear(); COFAI.settings._reset();
    store.set("cof-ai-settings", JSON.stringify({ v: 2, provider: "gemini", temperature: 0.8, remember: false, providers: { gemini: { model: "gemini-2.5-flash", imageModel: "gemini-2.5-flash-image" }, openai: { model: "gpt-4.1-mini-2025" }, anthropic: { model: "claude-sonnet-4-5" } } }));
    const s = COFAI.settings.load();
    assert.strictEqual(s.model, "gemini-3.8-flash"); assert.strictEqual(s.imageModel, "gemini-3.1-flash-lite-image");
    const mg = COFAI.settings.migrated();
    assert.deepStrictEqual(mg.map(x => x.provider + ":" + x.field + ":" + x.from + ">" + x.to).sort(), ["anthropic:model:claude-sonnet-4-5>claude-sonnet-5-5", "gemini:imageModel:gemini-2.5-flash-image>gemini-3.1-flash-lite-image", "gemini:model:gemini-2.5-flash>gemini-3.8-flash"]);
    assert.ok(/gpt-4\.1-mini-2025/.test(store.get("cof-ai-settings")), "a name that is not exactly an old default is kept");
    assert.ok(!/gemini-2\.5-flash"/.test(store.get("cof-ai-settings")), "the move is written back");
    COFAI.settings.save(Object.assign(COFAI.settings.load(), { model: "gemini-2.5-flash" }));
    assert.strictEqual(COFAI.settings.load().model, "gemini-2.5-flash", "typed again by the user afterwards: kept (only a read from storage moves it)");
    store.clear(); sess.clear(); COFAI.settings._reset();
  });

  await t("real key, 15 Nov.: thinking counts inside the output limit — room added, Gemini 3 asked to think « low », thinking tokens reported, a refusal of the field retried without it", async () => {
    const ok = { candidates: [{ content: { parts: [{ text: "Bonjour" }] } }], usageMetadata: { promptTokenCount: 12, candidatesTokenCount: 3, thoughtsTokenCount: 40 } };
    use("gemini", { key: KEY, model: "gemini-3.8-flash" }); stub(() => ({ body: ok }));
    let r = await COFAI.complete({ messages: [{ role: "user", content: "x" }], maxTokens: 8192 });
    assert.strictEqual(calls[0].body.generationConfig.maxOutputTokens, 20480); assert.deepStrictEqual(r.usage, { input: 12, output: 3, thinking: 40 });
    r = await COFAI.complete({ messages: [{ role: "user", content: "x" }], maxTokens: 32768 }); assert.strictEqual(calls[1].body.generationConfig.maxOutputTokens, 65536, "capped");
    assert.ok(/tokens in 12 \/ out 3 \/ thinking 40/.test(COFAI.log.text()), "the technical log gives the token counts");
    use("gemini", { key: KEY, model: "gemini-2.5-flash" }); stub(() => ({ body: ok }));
    await COFAI.complete({ messages: [{ role: "user", content: "x" }] }); assert.ok(!("thinkingConfig" in calls[0].body.generationConfig), "only Gemini 3.x gets the field");
    use("gemini", { key: KEY, model: "gemini-3.9-odd" });
    stub((u, i, k) => k === 1 ? { status: 400, body: { error: { message: "Unknown name \"thinkingLevel\" at 'generation_config.thinking_config'" } } } : { body: ok });
    r = await COFAI.complete({ messages: [{ role: "user", content: "x" }] });
    assert.strictEqual(r.text, "Bonjour"); assert.strictEqual(calls.length, 2); assert.ok(calls[0].body.generationConfig.thinkingConfig); assert.ok(!("thinkingConfig" in calls[1].body.generationConfig));
    await COFAI.complete({ messages: [{ role: "user", content: "x" }] }); assert.ok(!("thinkingConfig" in calls[2].body.generationConfig), "remembered for the page's life");
    stub(() => ({ status: 400, body: { error: { message: "Invalid value at 'contents'" } } }));
    await assert.rejects(COFAI.complete({ messages: [{ role: "user", content: "x" }] }), e => e.code === COFAI.errors.BAD_REQUEST); assert.strictEqual(calls.length, 1, "another refusal is not retried");
    use("gemini", { key: KEY, model: "gemini-3.8-flash" }); stub(() => ({ body: ok }));
    await COFAI.test(); assert.strictEqual(calls[0].body.generationConfig.maxOutputTokens, 256); assert.deepStrictEqual(calls[0].body.generationConfig.thinkingConfig, { thinkingLevel: "low" }, "lot 7 (P5): the connection test thinks « low » with 256 tokens, so it ends with STOP, not MAX_TOKENS");
    use("openai", { key: KEY }); stub(() => ({ body: { choices: [{ message: { content: "Hi" } }], usage: { prompt_tokens: 5, completion_tokens: 101, completion_tokens_details: { reasoning_tokens: 100 } } } }));
    r = await COFAI.complete({ messages: [{ role: "user", content: "x" }], maxTokens: 1000 });
    assert.strictEqual(calls[0].body.max_completion_tokens, 6096); assert.deepStrictEqual(r.usage, { input: 5, output: 1, thinking: 100 });
    use("openrouter", { key: KEY }); stub(() => ({ body: { choices: [{ message: { content: "Hi" } }], usage: {} } }));
    await COFAI.complete({ messages: [{ role: "user", content: "x" }], maxTokens: 1000 }); assert.strictEqual(calls[0].body.max_tokens, 6096);
    use("local", { baseUrl: "http://localhost:11434/v1", model: "m" }); stub(() => ({ body: { choices: [{ message: { content: "Hi" } }], usage: {} } }));
    await COFAI.complete({ messages: [{ role: "user", content: "x" }], maxTokens: 1000 }); assert.strictEqual(calls[0].body.max_tokens, 1000, "a local model keeps the caller's limit");
    store.clear(); sess.clear(); COFAI.settings._reset();
  });

  await t("real key, 16 Nov.: a model that refuses the temperature gets the same request without it, once, remembered per provider + model; the log says so", async () => {
    const okO = { choices: [{ message: { content: "OK" }, finish_reason: "stop" }], usage: { prompt_tokens: 9, completion_tokens: 1 } };
    const refusal = { status: 400, body: { error: { message: "Unsupported value: 'temperature' does not support 0 with this model. Only the default (1) value is supported.", type: "invalid_request_error", param: "temperature", code: "unsupported_value" } } };
    use("openai", { key: KEY, model: "tmp-model-a" }); stub((u, i, k) => k === 1 ? refusal : { body: okO });
    let r = await COFAI.test();
    assert.strictEqual(r.ok, true, "the connection test succeeds"); assert.strictEqual(calls.length, 2);
    assert.strictEqual(calls[0].body.temperature, 0); assert.ok(!("temperature" in calls[1].body), "sent again without the field");
    assert.strictEqual(calls[1].body.model, "tmp-model-a"); assert.strictEqual(calls[1].body.max_completion_tokens, calls[0].body.max_completion_tokens);
    assert.ok(/temperature not sent \(refused by this model\)/.test(COFAI.log.text()), "the technical log says the temperature was not sent");
    stub(() => ({ body: okO }));
    await COFAI.complete({ messages: [{ role: "user", content: "x" }], temperature: 0.7 }); assert.strictEqual(calls.length, 1); assert.ok(!("temperature" in calls[0].body), "remembered for the page's life");
    use("openai", { key: KEY, model: "tmp-model-b" }); stub(() => ({ body: okO }));
    await COFAI.complete({ messages: [{ role: "user", content: "x" }], temperature: 0.7 }); assert.strictEqual(calls[0].body.temperature, 0.7, "another model still gets its temperature");
    stub(() => refusal);
    use("openai", { key: KEY, model: "tmp-model-c" });
    await assert.rejects(COFAI.complete({ messages: [{ role: "user", content: "x" }] }), e => e.code === COFAI.errors.BAD_REQUEST); assert.strictEqual(calls.length, 2, "a model that still refuses: one re-send, then the error as before");
    const okA = { content: [{ type: "text", text: "OK" }], usage: { input_tokens: 3, output_tokens: 1 }, stop_reason: "end_turn" };
    use("anthropic", { key: KEY, model: "tmp-model-d" }); stub((u, i, k) => k === 1 ? { status: 400, body: { type: "error", error: { type: "invalid_request_error", message: "temperature is not supported with this model" } } } : { body: okA });
    r = await COFAI.complete({ messages: [{ role: "user", content: "x" }] }); assert.strictEqual(r.text, "OK"); assert.ok("temperature" in calls[0].body && !("temperature" in calls[1].body), "Anthropic: the same");
    const okG = { candidates: [{ content: { parts: [{ text: "OK" }] }, finishReason: "STOP" }], usageMetadata: {} };
    use("gemini", { key: KEY, model: "tmp-model-e" }); stub((u, i, k) => k === 1 ? { status: 400, body: { error: { message: "Invalid value at 'generation_config.temperature'" } } } : { body: okG });
    r = await COFAI.complete({ messages: [{ role: "user", content: "x" }] }); assert.strictEqual(r.text, "OK"); assert.ok("temperature" in calls[0].body.generationConfig && !("temperature" in calls[1].body.generationConfig), "Gemini: the same");
    store.clear(); sess.clear(); COFAI.settings._reset();
  });

  await t("real key, 16 Nov.: « max_tokens or model output limit was reached » (HTTP 400) is sent again once with more room; the log says so", async () => {
    const okO = { choices: [{ message: { content: "OK" }, finish_reason: "stop" }], usage: { prompt_tokens: 9, completion_tokens: 1 } };
    const cut = { status: 400, body: { error: { message: "Could not finish the message because max_tokens or model output limit was reached. Please try again with higher max_tokens.", type: "invalid_request_error" } } };
    use("openai", { key: KEY, model: "lim-model-a" }); stub((u, i, k) => k === 1 ? cut : { body: okO });
    let r = await COFAI.complete({ kind: "test", messages: [{ role: "user", content: "x" }], maxTokens: 16, temperature: 0 });
    assert.strictEqual(r.text, "OK"); assert.strictEqual(calls.length, 2); assert.strictEqual(calls[0].body.max_completion_tokens, 16); assert.strictEqual(calls[1].body.max_completion_tokens, 1024, "a test: 1024 at least");
    assert.ok(/limit raised to 1024 \(the model used the whole limit\)/.test(COFAI.log.text()), "the technical log says the limit was raised");
    stub((u, i, k) => k === 1 ? cut : { body: okO });
    await COFAI.complete({ messages: [{ role: "user", content: "x" }], maxTokens: 1000 });
    assert.strictEqual(calls[0].body.max_completion_tokens, 6096); assert.strictEqual(calls[1].body.max_completion_tokens, 12096, "a creation call: four times the asked size, plus the room for the thinking");
    stub(() => cut);
    await assert.rejects(COFAI.complete({ messages: [{ role: "user", content: "x" }] }), e => e.code === COFAI.errors.BAD_REQUEST); assert.strictEqual(calls.length, 2, "still cut: one re-send, then the error as before");
    use("openai", { key: KEY, model: "lim-model-b" });
    const noTemp = { status: 400, body: { error: { message: "Unsupported value: 'temperature' does not support 0 with this model. Only the default (1) value is supported." } } };
    stub((u, i, k) => k === 1 ? noTemp : k === 2 ? cut : { body: okO });
    r = await COFAI.test(); assert.strictEqual(r.ok, true); assert.strictEqual(calls.length, 3, "the owner's two refusals in a row: temperature, then the limit");
    assert.ok(!("temperature" in calls[2].body) && calls[2].body.max_completion_tokens === 1024);
    store.clear(); sess.clear(); COFAI.settings._reset();
  });

  await t("M5: usage of a set of calls — requests, tokens in / out / thinking (missing = 0), images; a total line in the log", async () => {
    COFAI.log.clear(); use("mock");
    await COFAI.complete({ messages: [{ role: "user", content: "hello there" }] });
    await COFAI.complete({ messages: [{ role: "user", content: "again" }], stage: "psyche" });
    await COFAI.image({ prompt: "a portrait" });
    const u = COFAI.log.usage(COFAI.log.entries());
    assert.strictEqual(u.requests, 2); assert.strictEqual(u.images, 1); assert.ok(u.input > 0 && u.output > 0); assert.strictEqual(u.thinking, 0);
    assert.deepStrictEqual(COFAI.log.usage([{ kind: "creation", tokens: { input: 10, output: 5, thinking: 7 } }, { kind: "creation", tokens: { input: 1, output: 1 } }, { kind: "test", tokens: { input: 99 } }, { kind: "image", code: "safety" }]), { requests: 2, input: 11, output: 6, thinking: 7, images: 0 });
    assert.ok(/^total: 2 request\(s\) · tokens in \d+ \/ out \d+ · 1 image\(s\) — the price depends on your provider$/m.test(COFAI.log.text({ page: "x" })));
  });

  await t("lot 10 (M4): modelCheck — absent model, candidates sharing a name token with the default, no image / embedding / audio ids, ties shorter first, three at most", async () => {
    const L = ["gemini-3.8-flash", "gemini-2.5-pro", "gemini-3.1-flash-lite-image", "text-embedding-004", "gemini-3.8-flash-lite", "imagen-4", "gemini-tts-1", "aqa"];
    assert.deepStrictEqual(COFAI.modelCheck("gemini-3.8-flash", L, "gemini-3.8-flash"), { absent: false, suggest: [] });
    assert.deepStrictEqual(COFAI.modelCheck("gemini-old", L, "gemini-3.8-flash"), { absent: true, suggest: ["gemini-3.8-flash", "gemini-3.8-flash-lite", "gemini-2.5-pro"] });
    assert.deepStrictEqual(COFAI.modelCheck("gpt-6-luna", ["gpt-6-luna-mini", "gpt-6", "o9", "gpt-image-2.6-flare", "whisper-2", "gpt-realtime-1"], "gpt-6-luna"), { absent: true, suggest: ["gpt-6-luna-mini", "gpt-6"] });
    assert.deepStrictEqual(COFAI.modelCheck("x", ["claude-a"], "claude-sonnet-5-5"), { absent: true, suggest: ["claude-a"] });
    assert.deepStrictEqual(COFAI.modelCheck("x", ["mistral"], "claude-sonnet-5-5"), { absent: true, suggest: [] });
    assert.deepStrictEqual(COFAI.modelCheck("", L, "d"), { absent: false, suggest: [] }); assert.deepStrictEqual(COFAI.modelCheck("m", [], "d"), { absent: false, suggest: [] });
  });

  await t("lot 10 (M3): modelsAuto — once per provider + key, the state kept (ok / badkey / none), never for the demo or without a key; the setting on by default", async () => {
    store.clear(); sess.clear(); COFAI.settings._reset(); COFAI.autoModels._reset(); COFAI.log.clear();
    assert.strictEqual(COFAI.autoModels.on(), true); COFAI.autoModels.set(false); assert.strictEqual(COFAI.autoModels.on(), false); COFAI.autoModels.set(true); assert.strictEqual(COFAI.autoModels.on(), true);
    use("mock"); stub(() => { throw new Error("never"); }); assert.strictEqual(COFAI.modelsAuto(), null); assert.strictEqual(COFAI.modelsState(), null);
    use("gemini", { key: "" }); assert.strictEqual(COFAI.modelsAuto(), null, "no key: nothing asked");
    use("gemini", { key: KEY }); stub(() => ({ body: { models: [{ name: "models/gemini-3.8-flash" }] } }));
    let a = COFAI.modelsAuto(); assert.strictEqual(a.fresh, true); assert.strictEqual(COFAI.modelsState().st, "run");
    let r = await a.promise; assert.strictEqual(r.st, "ok"); assert.deepStrictEqual(r.models, ["gemini-3.8-flash"]);
    a = COFAI.modelsAuto(); assert.strictEqual(a.fresh, false); assert.strictEqual(calls.length, 1, "asked once for this provider + key");
    assert.ok(COFAI.log.entries().some(e => e.kind === "models"), "in the technical log as « models »");
    use("openai", { key: "bad" }); stub(() => ({ status: 401, body: { error: { message: "Incorrect API key provided" } } }));
    r = await COFAI.modelsAuto().promise; assert.strictEqual(r.st, "badkey");
    use("openai", { key: KEY }); stub(() => { throw new TypeError("Failed to fetch"); });
    r = await COFAI.modelsAuto().promise; assert.strictEqual(r.st, "none", "a network failure: no list, calm");
    use("gemini"); assert.strictEqual(COFAI.modelsState().st, "ok", "switching back: the gemini state is kept");
    use("custom", { baseUrl: "" }); assert.strictEqual(COFAI.modelsAuto(), null, "custom without an address: nothing asked");
    store.clear(); sess.clear(); COFAI.settings._reset(); COFAI.autoModels._reset();
  });

  await t("lot 11 (A7): textModels — text models only, no dated duplicate, most recent first (created / created_at / version), 15 at most, the current model kept; listModels keeps the metadata", async () => {
    let r = COFAI.textModels(["gpt-6-luna", "gpt-6-luna-2026-05-13", "gpt-6-luna-20260513", "gpt-6-luna-0513", "gpt-image-2.6-flare", "gpt-5", "o9", "whisper-2", "text-embedding-4", "gpt-realtime-1", "omni-moderation-3", "tts-2"],
      { "gpt-6-luna": { created: 3e12 }, "gpt-5": { created: 1e12 }, "o9": { created: 2e12 }, "gpt-6-luna-2026-05-13": { created: 4e12 } }, "gpt-6-luna");
    assert.deepStrictEqual({ ids: r.ids, added: r.added }, { ids: ["gpt-6-luna", "o9", "gpt-5"], added: false }, "OpenAI-shaped: by `created`, dated copies dropped, image / audio / embedding / moderation left out");
    r = COFAI.textModels(["claude-haiku-5", "claude-sonnet-5-5", "claude-opus-5"], { "claude-haiku-5": { created: Date.parse("2026-03-01") }, "claude-sonnet-5-5": { created: Date.parse("2026-09-01") }, "claude-opus-5": { created: Date.parse("2026-06-01") } }, "claude-sonnet-5-5");
    assert.deepStrictEqual(r.ids, ["claude-sonnet-5-5", "claude-opus-5", "claude-haiku-5"], "Anthropic-shaped: by created_at");
    r = COFAI.textModels(["gemini-2.5-pro", "gemini-3.8-flash", "gemini-3.1-flash-lite-image", "embedding-001", "gemini-3.8-flash-lite", "aqa", "gemini-10-flash"], { aqa: { methods: ["generateAnswer"] }, "gemini-3.8-flash": { methods: ["generateContent", "countTokens"] } }, "gemini-old-1");
    assert.deepStrictEqual({ ids: r.ids, added: r.added }, { ids: ["gemini-old-1", "gemini-10-flash", "gemini-3.8-flash", "gemini-3.8-flash-lite", "gemini-2.5-pro"], added: true }, "Gemini-shaped: generateContent only, by version (10 > 3.8 > 2.5), the current model first when left out");
    const many = Array.from({ length: 30 }, (_, i) => "m-" + (i + 1)); assert.strictEqual(COFAI.textModels(many, {}, "m-30").ids.length, 15);
    assert.deepStrictEqual(COFAI.textModels([], {}, "").ids, []);
    use("openai", { key: KEY }); stub(() => ({ body: { data: [{ id: "gpt-b", created: 1700000000 }, { id: "gpt-a" }] } }));
    const L = await COFAI.listModels(); assert.deepStrictEqual(L.models, ["gpt-a", "gpt-b"]); assert.deepStrictEqual(L.meta, { "gpt-b": { created: 1700000000000 } });
    use("gemini", { key: KEY }); stub(() => ({ body: { models: [{ name: "models/g-1", supportedGenerationMethods: ["generateContent"] }] } }));
    assert.deepStrictEqual((await COFAI.listModels()).meta, { "g-1": { methods: ["generateContent"] } });
    use("anthropic", { key: KEY }); stub(() => ({ body: { data: [{ id: "c-1", created_at: "2026-09-01T00:00:00Z", display_name: "C 1" }] } }));
    assert.deepStrictEqual((await COFAI.listModels()).meta, { "c-1": { created: Date.parse("2026-09-01T00:00:00Z") } });
    store.clear(); sess.clear(); COFAI.settings._reset(); COFAI.autoModels._reset();
  });

  await t("lot 11c (C9): textModels — Gemini copies (-001, -latest, -preview…, -exp…) dropped when the base is listed, kept otherwise; the default's family first; `cut` counted", async () => {
    let r = COFAI.textModels(["gemma-3-27b", "gemini-4-flash", "gemini-4-flash-001", "gemini-4-flash-latest", "gemini-4-pro-preview-05-20", "gemini-3.8-flash", "gemini-3.8-flash-exp-0827", "gemma-4"], {}, "gemini-4-flash", 15, "gemini-3.8-flash");
    assert.deepStrictEqual(r.ids, ["gemini-4-flash", "gemini-4-pro-preview-05-20", "gemini-3.8-flash", "gemma-4", "gemma-3-27b"]); assert.strictEqual(r.cut, 0);
    r = COFAI.textModels(Array.from({ length: 20 }, (_, i) => "gpt-" + (i + 1)), {}, "gpt-20", 15, "gpt-6-luna"); assert.strictEqual(r.ids.length, 15); assert.strictEqual(r.cut, 5); assert.strictEqual(r.max, 15);
    r = COFAI.textModels(["mistralai/mistral-large", "openai/gpt-6-luna", "anthropic/claude-sonnet-5-5"], { "mistralai/mistral-large": { created: 3 }, "openai/gpt-6-luna": { created: 1 }, "anthropic/claude-sonnet-5-5": { created: 2 } }, "openai/gpt-4.1-mini", 15, "openai/gpt-4.1-mini");
    assert.deepStrictEqual(r.ids, ["openai/gpt-4.1-mini", "openai/gpt-6-luna", "mistralai/mistral-large", "anthropic/claude-sonnet-5-5"], "OpenRouter: the default's family (openai/gpt…) first, the absent default added first");
  });

  console.log(`\n${n} cofai tests passed`);
})().catch(e => { console.error(e); process.exit(1); });
