/* COFAI — the shared browser API layer of COF 1.2.3 (player and builder).
 *
 * One dependency-free file, inlined into single-file pages (tools/player/gen.py, the builder) and loadable in Node
 * (module.exports) for the tests. The user's own key talks to the user's own provider, straight from the browser:
 * nothing goes through a COF server (there is none).
 *
 *   COFAI.providers                      list of {id, label, needsKey, supportsImages, defaultModel, defaultImageModel, docsUrl}
 *   COFAI.settings.load() / .save(s, {remember}) / .clear() / .keepOnly(provider)
 *                                        the view of the current provider: {provider, model, imageModel, baseUrl (local and custom
 *                                        only), temperature, key, remember, keyDropped (custom only)}; stored per provider (see
 *                                        « settings » below)
 *   COFAI.customUrlProblem(url)          "" or the reason the address of `custom` is refused (no-url, bad-url, http-url, url-credentials)
 *   await COFAI.complete({system, messages:[{role, content, images?:[{mime, base64}]}], temperature, maxTokens, json, signal,
 *                         timeoutMs})    → {text, usage:{input, output}, model, imagesSent}  (json:true adds `json`, the parsed value)
 *                                        images: vision input for openai, gemini, anthropic, openrouter, custom, local (at most
 *                                        MAX_IMAGES per request, the latest kept; jpeg / png / webp / gif only); the mock skips them
 *                                        (imagesSkipped). A model that refuses images → error code « unsupported ».
 *                                        timeoutMs: the request is abandoned after that delay → error code « timeout ».
 *   await COFAI.test({timeoutMs})       → {ok, model} — a tiny real call; the result is stored per provider (fingerprint of the
 *                                        key and model, never the key): COFAI.settings.tested() / .usable()
 *   await COFAI.image({prompt, references:[{mime, base64}], size, signal}) → {mime, base64, model}
 *   COFAI.errors                         {CofAIError, NO_KEY, BAD_KEY, QUOTA, NETWORK, SAFETY, BAD_REQUEST, UNSUPPORTED, BAD_JSON, ABORTED, SERVER,
 *                                        TIMEOUT, CONFIG (`custom` without a usable address or a model; extra `reason`)}
 *
 * The keys (one per provider): kept in memory for the page's life; written to localStorage (key `cof-ai-settings`, shared by
 * every COF page of the same origin) ONLY when the user ticks « remember on this device ». Unticked, they go to sessionStorage
 * (key `cof-ai-session`): it survives a reload and the builder → player hop (a tab opened by window.open gets a
 * copy of its opener's sessionStorage) and is forgotten when the tab closes (decided by Yann, 13 Nov. 2026). It never goes into
 * a URL (Gemini gets it in the x-goog-api-key header, not ?key=), a file, a log, an error message or a .cof.
 */
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.COFAI = factory();
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";
  const G = typeof globalThis !== "undefined" ? globalThis : {};

  /* ---- providers -------------------------------------------------------------------------------------------------
   * MODEL IDS MUST BE CHECKED AT EACH RELEASE. Checked on 15 Nov. 2026 (L4, owner's real tries): OpenAI gpt-4.1-mini deprecated
   * and gpt-image-1 shut down → gpt-6-luna / gpt-image-2.6-flare; Anthropic claude-sonnet-4-5 → claude-sonnet-5-5; Google answered
   * « gemini-2.5-flash is no longer available to new users … use gemini-3.8-flash » (owner, 15 Nov.) and announces the shutdown of
   * gemini-2.5-flash-image, documented replacement gemini-3.1-flash-lite-image — VERIFIED on 15 Nov. 2026 with the owner's key (HTTP 200, 3.1 s, image/jpeg 711 kB, landed as the portrait). OpenRouter's
   * openai/gpt-4.1-mini is kept: TO RE-CHECK (OpenRouter relays OpenAI's models under its own names). They are only defaults: the
   * user can type any model id in the settings (model / image model); a stored setting naming exactly an old default is moved to
   * the new one when read (OLD_DEFAULTS below), and the settings dialog says so once.
   * Re-checked on 16 Nov. 2026 against the providers' pages (OpenAI's models page lists gpt-6-luna and gpt-image-2.6-flare;
   * OpenRouter still lists openai/gpt-4.1-mini); real calls to OpenAI and Anthropic pending (owner, 16 Nov.).
   * Alias or snapshot (from the names only — no page in this repository says more): every default here is a MOVING name, none is
   * pinned. OpenAI gpt-6-luna / gpt-image-2.6-flare carry no date suffix (OpenAI's snapshots end in -YYYY-MM-DD); Anthropic
   * claude-sonnet-5-5 has no -YYYYMMDD suffix (Anthropic's snapshots carry one); Google gemini-3.8-flash and
   * gemini-3.1-flash-lite-image have no -001-style version (Google's pinned stable names carry one); OpenRouter's
   * openai/gpt-4.1-mini is OpenRouter's slug for an OpenAI model that OpenAI has deprecated; Ollama's llama3.1 follows that tag.
   * Hence a provider can change what a default answers with, or retire it: the connection test and the provider's own list
   * (listModels, imageModelCheck) are the check, with the user's key, and no third-party registry is called. */
  const PROVIDERS = [
    { id: "openai", label: "OpenAI ChatGPT", needsKey: true, supportsImages: true,
      defaultModel: "gpt-6-luna", defaultImageModel: "gpt-image-2.6-flare", vision: true,
      docsUrl: "https://platform.openai.com/api-keys", baseUrl: "https://api.openai.com/v1" },
    { id: "gemini", label: "Google Gemini", needsKey: true, supportsImages: true,
      defaultModel: "gemini-3.8-flash", defaultImageModel: "gemini-3.1-flash-lite-image", vision: true,
      docsUrl: "https://aistudio.google.com/apikey", baseUrl: "https://generativelanguage.googleapis.com/v1beta" },
    { id: "anthropic", label: "Anthropic Claude", needsKey: true, supportsImages: false,
      defaultModel: "claude-sonnet-5-5", defaultImageModel: "", vision: true,
      docsUrl: "https://console.anthropic.com/settings/keys", baseUrl: "https://api.anthropic.com/v1" },
    { id: "openrouter", label: "OpenRouter", needsKey: true, supportsImages: false,
      defaultModel: "openai/gpt-4.1-mini", defaultImageModel: "", vision: true,   // TO RE-CHECK at the next release (kept on 15 Nov. 2026)
      docsUrl: "https://openrouter.ai/keys", baseUrl: "https://openrouter.ai/api/v1" },
    /* « Autre service en ligne (compatible OpenAI) » (1.2.3, 13 Nov.): a service that speaks OpenAI's protocol AND accepts calls
       from a web page (a company gateway, a LiteLLM proxy, a compatible service). No default address, no default model: the user
       types both. Its key is BOUND TO ITS ADDRESS: a changed address (another origin) drops the stored key (see settings). */
    { id: "custom", label: "Other online service (OpenAI-compatible)", needsKey: false, optionalKey: true, supportsImages: false,
      defaultModel: "", defaultImageModel: "", vision: true, docsUrl: "", baseUrl: "" },
    { id: "local", label: "Local model (Ollama, LM Studio…)", needsKey: false, supportsImages: false,
      defaultModel: "llama3.1", defaultImageModel: "", vision: true,
      docsUrl: "https://github.com/ollama/ollama/blob/main/docs/faq.md", baseUrl: "http://localhost:11434/v1" },
    { id: "mock", label: "Demo (offline, no key)", needsKey: false, supportsImages: true,
      defaultModel: "mock-1", defaultImageModel: "mock-image-1", vision: false, docsUrl: "", baseUrl: "" },
  ];
  const byId = id => PROVIDERS.find(p => p.id === id) || null;
  /* the defaults of earlier versions: a stored model naming one of them EXACTLY is moved to today's default when read (L4) */
  const OLD_DEFAULTS = { openai: { model: ["gpt-4.1-mini"], imageModel: ["gpt-image-1"] }, anthropic: { model: ["claude-sonnet-4-5"] },
    gemini: { model: ["gemini-2.5-flash"], imageModel: ["gemini-2.5-flash-image"] } };
  let MIGRATED = [];                                 // [{provider, field, from, to}] — what the last read from storage moved
  const OWN_URL = id => id === "local" || id === "custom";      // the providers whose address the user types (PA-02: no other)

  /* the address of `custom`: trimmed, trailing slashes removed; https:// only (http:// only for this computer: localhost,
     127.0.0.1, [::1]), no user name or password in it. customUrlProblem → "" when usable, else a reason the pages translate. */
  const tidyUrl = u => String(u == null ? "" : u).trim().slice(0, 500).replace(/\/+$/, "").replace(/\/(chat\/completions|models)$/i, "").replace(/\/+$/, "");   /* A7 (lot 15): a full endpoint given as the address (…/v1/chat/completions, …/v1/models) is taken back to its base */
  const LOOPBACK = /^(localhost|127\.0\.0\.1|\[::1\])$/i;
  function parseUrl(u) { try { return typeof URL === "function" ? new URL(u) : null; } catch (e) { return null; } }
  function customUrlProblem(u) {
    u = tidyUrl(u);
    if (!u) return "no-url";
    if (/\s/.test(u)) return "bad-url";   /* A7 (lot 15): an address with a space is refused at once */
    const x = parseUrl(u);
    if (!x || !x.hostname) return "bad-url";
    if (x.username || x.password || /^[a-z][a-z0-9+.-]*:\/\/[^/?#]*@/i.test(u)) return "url-credentials";
    if (x.protocol === "https:") return "";
    if (x.protocol === "http:") return LOOPBACK.test(x.hostname) ? "" : "http-url";
    return "bad-url";
  }
  const isLoopback = u => { const x = parseUrl(tidyUrl(u)); return !!(x && LOOPBACK.test(x.hostname)); };
  const originOf = u => { const x = parseUrl(tidyUrl(u)); return x && /^https?:$/.test(x.protocol) && x.hostname ? x.origin.toLowerCase() : ""; };

  /* ---- errors ------------------------------------------------------------------------------------------------------ */
  const CODES = { NO_KEY: "no-key", BAD_KEY: "bad-key", QUOTA: "quota", NETWORK: "network", SAFETY: "safety",
    BAD_REQUEST: "bad-request", UNSUPPORTED: "unsupported", BAD_JSON: "bad-json", ABORTED: "aborted", SERVER: "server", TIMEOUT: "timeout",
    CONFIG: "config" };   // CONFIG: the settings are not complete (`custom` without a usable address or a model): extra `reason`
  class CofAIError extends Error {
    constructor(code, message, extra) {
      super(message);
      this.name = "CofAIError";
      this.code = code;
      Object.assign(this, extra || {});      // status, provider, hint
    }
  }
  const errors = Object.assign({ CofAIError }, CODES);
  const SCRUB_RUN = 12;
  const scrub = (s, key) => {                    // an error text never carries the key, even if a server echoes it
    s = String(s == null ? "" : s).slice(0, 600);
    if (key && key.length >= 6) s = s.split(key).join("•••");
    if (key && key.length >= SCRUB_RUN) {         // PA-21: any run of 12 characters of the key (a server that echoes part of it)
      const hit = new Uint8Array(s.length);
      for (let i = 0; i + SCRUB_RUN <= key.length; i++) {
        const part = key.slice(i, i + SCRUB_RUN);
        for (let j = s.indexOf(part); j >= 0; j = s.indexOf(part, j + 1)) hit.fill(1, j, j + SCRUB_RUN);
      }
      let out = "";
      for (let i = 0; i < s.length; i++) { if (!hit[i]) out += s[i]; else if (!hit[i - 1] || i === 0) out += "•••"; }
      s = out;
    }
    return s.replace(/\b(sk-[A-Za-z0-9_-]{6})[A-Za-z0-9_-]+/g, "$1•••").replace(/\b(AIza[A-Za-z0-9_-]{4})[A-Za-z0-9_-]+/g, "$1•••");
  };
  function networkHintCode(provider) { return provider === "local" ? "local" : provider === "anthropic" ? "anthropic" : provider === "custom" ? "custom" : "generic"; }   // pages translate by code
  function networkHint(provider, baseUrl) {
    if (provider === "local") return "The local server refused the page (CORS) or is not running. Ollama: start it with OLLAMA_ORIGINS set to this page's origin (or *), e.g. OLLAMA_ORIGINS=\"*\" ollama serve. LM Studio: enable CORS in the server settings. Base URL now: " + (baseUrl || "(none)");
    if (provider === "custom") return "The service could not be reached from this page. Many services refuse calls coming straight from a web page: try OpenRouter, which relays most models. Also check the address, your connection, an ad blocker or a company proxy.";
    if (provider === "anthropic") return "Anthropic accepts browser calls only with the anthropic-dangerous-direct-browser-access header, which COF sets; check your network, an ad blocker or a company proxy.";
    return "The provider could not be reached from this page: check your connection, an ad blocker or a company proxy.";
  }

  /* ---- settings ----------------------------------------------------------------------------------------------------
   * Kept PER PROVIDER (bug hunt PA-03): {provider, temperature, providers: {<id>: {model, imageModel, key, baseUrl}}} — a key
   * typed for one provider is never sent to another after a switch. `baseUrl` belongs to the `local` and `custom` providers only
   * (PA-02): the hosted providers always use their own address. The key of `custom` is bound to its address: a save that changes
   * the origin of a stored address drops the stored key of `custom` (the view says `keyDropped: true` until a key is typed
   * again), so a key typed for address A is never sent to address B. load() returns the VIEW of the current provider, flat:
   * {provider, model, imageModel, baseUrl, temperature, key, remember}; save(view) writes the view back into that provider's
   * slot. Switching provider in a save keeps every slot as it was: the view's key / model / base URL of the previous provider
   * are not carried over (a value is taken for the new provider only when it differs from the previous provider's).
   * Storage: localStorage `cof-ai-settings` = {v: 2, provider, temperature, remember, providers: {<id>: {model, imageModel,
   * baseUrl, key only when « remember » is ticked}}}; sessionStorage `cof-ai-session` = {v: 2, keys: {<id>: key}} when it is
   * not. The single-slot shape of the first 1.2.3 drafts is migrated once, when read. */
  const STORE = "cof-ai-settings", SESSION = "cof-ai-session";
  const SLOT = { model: "", imageModel: "", key: "", baseUrl: "", tested: "" };
  /* « Tester la connexion » (1.2.3): what is stored is a fingerprint of the provider, model, base URL and key — 32 bits of FNV-1a,
     never the key — so a test that worked is not asked again while nothing changed, and a changed key or model asks again */
  const fingerprint = (id, sl) => { let h = 2166136261; const s = [id, sl.model || "", sl.baseUrl || "", sl.key || ""].join("\u0000"); for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return "t1-" + (h >>> 0).toString(16); };
  let current = null;                            // {provider, temperature, remember, providers} — keys included (memory only)
  const ls = () => { try { return G.localStorage || null; } catch (e) { return null; } };
  const ss = () => { try { return G.sessionStorage || null; } catch (e) { return null; } };
  const read = (st, k) => { try { const r = st && st.getItem(k); const o = r ? JSON.parse(r) : null; return o && typeof o === "object" ? o : null; } catch (e) { return null; } };
  const temp = x => { const t = Number(x); return isFinite(t) ? Math.min(2, Math.max(0, t)) : 0.8; };
  function cleanSlot(id, o) {
    o = o && typeof o === "object" ? o : {};
    const r = { model: String(o.model || "").trim().slice(0, 200), imageModel: String(o.imageModel || "").trim().slice(0, 200), key: String(o.key || "").trim().slice(0, 500), baseUrl: "",
      tested: /^t1-[0-9a-f]{1,8}$/.test(String(o.tested || "")) ? String(o.tested) : "" };
    if (id === "local") r.baseUrl = String(o.baseUrl || "").trim().slice(0, 500);   // PA-02: a base URL only for the local provider
    if (id === "custom") r.baseUrl = tidyUrl(o.baseUrl);                              // … and the custom one (trimmed, no trailing slash)
    return r;
  }
  function cleanAll(o) {
    o = o && typeof o === "object" ? o : {};
    const c = { provider: byId(o.provider) ? o.provider : "mock", temperature: temp(o.temperature), remember: !!o.remember, providers: {} };
    for (const p of PROVIDERS) c.providers[p.id] = cleanSlot(p.id, (o.providers || {})[p.id]);
    return c;
  }
  function view(c) {
    const sl = c.providers[c.provider] || Object.assign({}, SLOT);
    const v = { provider: c.provider, model: sl.model, imageModel: sl.imageModel, baseUrl: OWN_URL(c.provider) ? sl.baseUrl : "", temperature: c.temperature, key: sl.key, remember: c.remember };
    if (c.provider === "custom") v.keyDropped = !!c.keyDropped && !sl.key;
    return v;
  }
  function persist() {
    const c = current;
    try {
      const st = ls();
      if (st) {
        const providers = {};
        for (const [id, sl] of Object.entries(c.providers)) {
          const o = {}; if (sl.model) o.model = sl.model; if (sl.imageModel) o.imageModel = sl.imageModel; if (sl.baseUrl) o.baseUrl = sl.baseUrl; if (sl.tested) o.tested = sl.tested;
          if (c.remember && sl.key) o.key = sl.key;           // localStorage holds a key only when « remember » is ticked
          if (Object.keys(o).length) providers[id] = o;
        }
        st.setItem(STORE, JSON.stringify({ v: 2, provider: c.provider, temperature: c.temperature, remember: c.remember, providers }));
      }
    } catch (e) { /* private window, storage blocked: the settings live in memory */ }
    try {
      const st = ss();
      if (st) {
        const keys = {}; if (!c.remember) for (const [id, sl] of Object.entries(c.providers)) if (sl.key) keys[id] = sl.key;
        if (Object.keys(keys).length) st.setItem(SESSION, JSON.stringify({ v: 2, keys })); else st.removeItem(SESSION);
      }
    } catch (e) { }
  }
  const settings = {
    load() {
      if (current) return view(current);
      let stored = read(ls(), STORE);
      let sess = read(ss(), SESSION);
      if (stored && stored.v !== 2) {               // migration of the single-slot shape: its values go to its provider only
        const id = byId(stored.provider) ? stored.provider : "mock";
        stored = { provider: id, temperature: stored.temperature, remember: !!stored.key,
          providers: { [id]: { model: stored.model, imageModel: stored.imageModel, key: stored.key, baseUrl: OWN_URL(id) ? stored.baseUrl : "" } } };
        current = cleanAll(stored); persist(); stored = read(ls(), STORE) || stored;
      }
      if (sess && sess.v !== 2) sess = sess.provider && typeof sess.key === "string" ? { v: 2, keys: { [sess.provider]: sess.key } } : null;
      current = cleanAll(stored || {});
      MIGRATED = [];
      for (const [id, old] of Object.entries(OLD_DEFAULTS)) {
        const sl = current.providers[id], p = byId(id); if (!sl || !p) continue;
        for (const f of ["model", "imageModel"]) {
          const to = f === "model" ? p.defaultModel : p.defaultImageModel;
          if (sl[f] && (old[f] || []).includes(sl[f]) && to && to !== sl[f]) { MIGRATED.push({ provider: id, field: f, from: sl[f], to }); sl[f] = to; }
        }
      }
      if (MIGRATED.length) persist();
      if (stored && stored.remember === undefined) current.remember = Object.values(stored.providers || {}).some(x => x && x.key);
      if (sess && sess.keys) for (const [id, k] of Object.entries(sess.keys)) if (current.providers[id] && !current.providers[id].key && typeof k === "string") current.providers[id].key = k.trim().slice(0, 500);
      return view(current);
    },
    save(s, opts) {
      if (!current) settings.load();
      s = s && typeof s === "object" ? s : {};
      const prev = current.provider, prevSlot = Object.assign({}, current.providers[prev]);
      const id = byId(s.provider) ? s.provider : (s.provider === undefined ? prev : "mock");
      current.provider = id;
      if ("temperature" in s) current.temperature = temp(s.temperature);
      current.remember = !!((opts && "remember" in opts) ? opts.remember : ("remember" in s ? s.remember : current.remember));
      const slot = current.providers[id];
      const was = { key: slot.key, origin: id === "custom" ? originOf(slot.baseUrl) : "" };
      for (const k of ["model", "imageModel", "key", "baseUrl"]) {
        if (!(k in s)) continue;   // (`tested` is written by COFAI.test / a call that worked, never by a page)
        const v = k === "baseUrl" ? tidyUrl(s[k]) : String(s[k] == null ? "" : s[k]).trim();   /* A7: the base address stored, never an endpoint */
        if (id !== prev && (v === "" || v === String(prevSlot[k] || ""))) continue;   // a switch: the previous provider's values stay with it
        slot[k] = v;
      }
      current.providers[id] = cleanSlot(id, slot);
      if (id === "custom") {                        // the key is bound to its address: another origin than the stored one drops it
        const now = current.providers.custom;
        if (was.origin && originOf(now.baseUrl) !== was.origin && was.key) { now.key = ""; now.tested = ""; current.keyDropped = true; }
        else if (now.key) current.keyDropped = false;
      }
      persist();
      return view(current);
    },
    clear() {
      current = cleanAll({});
      try { const st = ls(); if (st) st.removeItem(STORE); } catch (e) { }
      try { const st = ss(); if (st) st.removeItem(SESSION); } catch (e) { }
      return view(current);
    },
    /* the builder → player handoff (review of 13 Nov., BC-07): a tab opened by window.open gets a copy of the opener's
       sessionStorage, every unremembered key with it; the player keeps only the key of the provider in use and drops the others.
       Remembered keys live in localStorage, shared by the site's tabs anyway: nothing to narrow then. */
    keepOnly(id) {
      if (!current) settings.load();
      if (!current.remember) { for (const p of PROVIDERS) if (p.id !== id && current.providers[p.id]) current.providers[p.id].key = ""; persist(); }
      return view(current);
    },
    /* the last « Tester la connexion » (or a real call) of this provider worked with the key and model now set */
    migrated() { if (!current) settings.load(); return MIGRATED.map(x => Object.assign({}, x)); },   // L4: the old default names moved at the last read
    tested(id) {
      if (!current) settings.load();
      id = byId(id) ? id : current.provider;
      const sl = current.providers[id]; return !!(sl && sl.tested && sl.tested === fingerprint(id, sl));
    },
    /* a real model is set: not the demo, a key when the provider needs one, and its last test worked */
    usable(id) {
      if (!current) settings.load();
      id = byId(id) ? id : current.provider;
      const p = byId(id), sl = current.providers[id];
      return id !== "mock" && !!sl && (!p.needsKey || !!sl.key) && settings.tested(id);
    },
    _mark(id, ok) {                                 // internal: a test or a call of this provider worked (ok) or the key was refused
      if (!current) settings.load();
      const sl = current.providers[id]; if (!sl || id === "mock") return;
      const v = ok ? fingerprint(id, sl) : "";
      if (sl.tested !== v) { sl.tested = v; persist(); }
    },
    _reset() { current = null; },                 // tests: forget the memory copy, read storage again
  };
  function effective(over) {
    const v = settings.load();
    const o = over && typeof over === "object" ? over : {};
    const id = byId(o.provider) ? o.provider : v.provider;
    const sl = id === v.provider ? v : Object.assign({}, SLOT, current.providers[id] || {});   // another provider: its own slot, never this one's key
    let key = String(("key" in o ? o.key : sl.key) || "").trim();
    const baseUrl = OWN_URL(id) ? String(o.baseUrl || sl.baseUrl || "").trim() : "";
    // `custom`: an address given for one call that is not the stored one never gets the stored key (bound to its address)
    if (id === "custom" && !("key" in o) && o.baseUrl && originOf(o.baseUrl) !== originOf(sl.baseUrl)) key = "";
    const s = { provider: id, model: String(o.model || sl.model || "").trim(), imageModel: String(o.imageModel || sl.imageModel || "").trim(),
      key, baseUrl, temperature: "temperature" in o ? temp(o.temperature) : v.temperature };
    const p = byId(id);
    return Object.assign(s, { p, modelId: s.model || p.defaultModel, imageModelId: s.imageModel || p.defaultImageModel,
      base: (OWN_URL(id) && s.baseUrl ? tidyUrl(s.baseUrl) : p.baseUrl).replace(/\/+$/, "") });   // PA-02: hosted providers use their own address only
  }

  /* ---- transport --------------------------------------------------------------------------------------------------- */
  async function http(s, url, init, signal) {
    const f = COFAI._fetch || G.fetch;
    if (typeof f !== "function") throw new CofAIError(CODES.NETWORK, "fetch is not available here", { provider: s.provider });
    let res;
    try {
      const call = f(url, Object.assign({}, init, { signal }));
      // a fetch that ignores the signal (an old browser, a stub) still stops waiting when the request is abandoned (timeout, Stop)
      res = signal ? await Promise.race([call, new Promise((_, rej) => { const no = () => rej(Object.assign(new Error("aborted"), { name: "AbortError" })); if (signal.aborted) no(); else signal.addEventListener("abort", no, { once: true }); })]) : await call;
    }
    catch (e) {
      if (e && (e.name === "AbortError" || (signal && signal.aborted))) throw new CofAIError(CODES.ABORTED, "cancelled", { provider: s.provider });
      throw new CofAIError(CODES.NETWORK, "network error or CORS refusal", { provider: s.provider, hint: networkHint(s.provider, s.base), hintCode: networkHintCode(s.provider), baseUrl: OWN_URL(s.provider) ? s.base : "" });
    }
    let body = null, text = "";
    s.lastStatus = res.status;
    try { text = await res.text(); body = text ? JSON.parse(text) : null; } catch (e) { body = null; }
    s.lastAnswerChars = text.length;
    if (!res.ok) throw httpError(s, res.status, body, text);
    if (body === null) throw new CofAIError(CODES.SERVER, "the provider answered something that is not JSON", { provider: s.provider, status: res.status });
    return body;
  }
  /* a refusal that names a replacement model (owner's second real try, 15 Nov.: « This model models/gemini-2.5-flash is no longer
     available to new users. Please update your code to use models/gemini-3.8-flash … »): the id, or "" */
  function replacementModel(msg) {
    const m = /\buse\s+(?:the\s+)?(?:model\s+)?[«"'`]?(?:models\/)?([A-Za-z0-9][A-Za-z0-9._:\/-]{1,80}[A-Za-z0-9])[»"'`]?(?:\s+instead)?/i.exec(String(msg || ""));
    if (!m) return "";
    const id = m[1];
    return /[0-9]/.test(id) && /[-.]/.test(id) && !/^(https?|the|a|an|this|your|it)$/i.test(id) ? id : "";
  }
  function httpError(s, status, body, text) {
    const err = body && (body.error || body);
    const msg = scrub((err && (err.message || err.error || (typeof err === "string" ? err : ""))) || text || ("HTTP " + status), s.key);
    const blob = JSON.stringify(body || {}) + " " + (text || "");
    const extra = { provider: s.provider, status };
    const rep = replacementModel(msg); if (rep) extra.suggestModel = rep;   // « … use models/<id> » / « use <id> instead »: the page offers « Utiliser <id> »
    if (status === 401 || /API_KEY_INVALID|API key not valid|API key expired|invalid[_ ]api[_ ]key|invalid x-api-key|authentication_error|Incorrect API key/i.test(blob))   /* A5 (lot 15): Gemini's sentence alone (no « reason » detail) is a key refusal too */
      return new CofAIError(CODES.BAD_KEY, "the key was refused: " + msg, extra);
    if (status === 403) return new CofAIError(CODES.BAD_KEY, "access refused (key without the right to this model or this API): " + msg, extra);
    if (status === 429 || status === 402 || /RESOURCE_EXHAUSTED|insufficient_quota|rate_limit|credit/i.test(blob))
      return new CofAIError(CODES.QUOTA, "quota or rate limit reached: " + msg, extra);
    if (/safety|content[_ ]policy|moderation|blocked/i.test(blob) && status === 400)
      return new CofAIError(CODES.SAFETY, "refused by the provider's safety filter: " + msg, extra);
    if (status >= 500) return new CofAIError(CODES.SERVER, "provider error: " + msg, extra);
    return new CofAIError(CODES.BAD_REQUEST, "request refused: " + msg, extra);
  }
  /* `custom`: a usable address and a model are required before anything is sent (no defaults) */
  const CONFIG_MSG = { "no-url": "no address: type the address of the service (https://…) in the settings",
    "bad-url": "the address of the service is not a web address (https://…)",
    "http-url": "the address must start with https:// (a server on this computer: use « Local model »)",
    "url-credentials": "the address must not contain a user name or a password: put the key in the key field",
    "no-model": "no model: type the name of the model in the settings" };
  /* a model name never holds a space (« gemini 2.5 flash » is refused by the provider with a misleading message): said before any request */
  function modelProblem(name) { const v = String(name == null ? "" : name).trim(); return !v ? "empty" : /\s/.test(v) ? "spaces" : ""; }
  function needConfig(s, image) {
    const m = image ? s.imageModel : s.model;
    if (m && modelProblem(m) === "spaces") throw new CofAIError(CODES.CONFIG, "a model name has no spaces, for example " + ((image ? s.p.defaultImageModel : s.p.defaultModel) || "gemini-3.8-flash"),
      { provider: s.provider, reason: "model-spaces", example: (image ? s.p.defaultImageModel : s.p.defaultModel) || "gemini-3.8-flash" });
    if (s.provider !== "custom") return;
    const reason = customUrlProblem(s.baseUrl) || (s.modelId ? "" : "no-model");
    if (reason) throw new CofAIError(CODES.CONFIG, CONFIG_MSG[reason], { provider: s.provider, reason });
  }
  function needKey(s) {
    if (s.p.needsKey && !s.key) throw new CofAIError(CODES.NO_KEY, "no API key: open the settings and paste your " + s.p.label + " key", { provider: s.provider });
  }

  /* messages: [{role: "user"|"assistant", content, images?}] — roles normalised, empty ones dropped, consecutive same-role merged;
   * for the providers that want a user turn first, a neutral one is put before an opening greeting. Images (vision input) ride on
   * user turns only, at most MAX_IMAGES in the whole request (the latest kept), jpeg / png / webp / gif, each under MAX_IMAGE_B64
   * characters of base64; the page downsizes and re-encodes them before (no metadata leaves). */
  const MAX_IMAGES = 3, MAX_IMAGE_B64 = 1500000, IMG_MIME = /^image\/(jpeg|png|webp|gif)$/;
  function cleanImages(list) {
    return (Array.isArray(list) ? list : []).filter(x => x && typeof x.base64 === "string" && x.base64.length > 0 && x.base64.length <= MAX_IMAGE_B64 &&
      /^[A-Za-z0-9+/=]+$/.test(x.base64) && IMG_MIME.test(String(x.mime || ""))).map(x => ({ mime: x.mime, base64: x.base64 }));
  }
  function normalise(messages, userFirst) {
    const out = [];
    for (const m of messages || []) {
      if (!m || typeof m.content !== "string" || !m.content.trim()) continue;
      const role = m.role === "assistant" || m.role === "model" ? "assistant" : "user";
      const imgs = role === "user" ? cleanImages(m.images) : [];
      if (out.length && out[out.length - 1].role === role) { const o = out[out.length - 1]; o.content += "\n\n" + m.content; if (imgs.length) o.images = (o.images || []).concat(imgs); }
      else out.push(imgs.length ? { role, content: m.content, images: imgs } : { role, content: m.content });
    }
    if (userFirst && out.length && out[0].role === "assistant") out.unshift({ role: "user", content: "(The conversation begins.)" });
    if (!out.length) out.push({ role: "user", content: "(The conversation begins.)" });
    let left = MAX_IMAGES;                         // the cap, from the latest turn backwards
    for (let i = out.length - 1; i >= 0; i--) {
      const im = out[i].images; if (!im) continue;
      const keep = im.slice(Math.max(0, im.length - left)); left -= keep.length;
      if (keep.length) out[i].images = keep; else delete out[i].images;
    }
    return out;
  }
  const imageCount = msgs => msgs.reduce((n, m) => n + (m.images ? m.images.length : 0), 0);
  const JSON_RULE = "Answer with one JSON object only: no prose before or after, no code fence.";

  /* ---- adapters: request shape and response reading, one per provider ---------------------------------------------- */
  /* Models that « think » before they answer count that thinking INSIDE the output limit (Gemini: « max_output_tokens … including
   * thought tokens », gemini-3.8-flash thinks at « medium » by default; OpenAI: max_completion_tokens covers the reasoning tokens).
   * The owner's first real generations (15 Nov. 2026) were cut for that reason: 3 memories kept out of 5–8, a psyche answer lost.
   * So the limit SENT is the caller's limit plus room for the thinking; the caller's number stays the size asked of the visible
   * answer. The connection test stays tiny. Gemini 3.x is also asked to think « low » (cheaper, faster; thinking is billed as output);
   * a provider that refuses that field gets the same request again without it, once, and the model is remembered for the page's life. */
  const room = o => o.kind === "test" ? o.maxTokens : Math.min(65536, o.maxTokens * 2 + 4096);
  const NO_THINK_FIELD = new Set();
  /* Owner's first real call to OpenAI (16 Nov. 2026): « Unsupported value: 'temperature' does not support 0 with this model. Only the
   * default (1) value is supported. » Some models accept no temperature but their own: a request refused for that reason is sent
   * again WITHOUT the field, once, and the provider + model is remembered for the page's life (the log line says so). */
  const NO_TEMP = new Set(), tempKey = s => s.provider + "\u0000" + s.modelId, sendsTemp = s => !NO_TEMP.has(tempKey(s));
  const thinksLow = s => s.provider === "gemini" && /^gemini-3/i.test(s.modelId) && !/image/i.test(s.modelId) && !NO_THINK_FIELD.has(s.modelId);
  const ADAPTERS = {
    gemini: {
      build(s, o) {
        const body = {
          contents: normalise(o.messages, true).map(m => ({ role: m.role === "assistant" ? "model" : "user",
            parts: (m.images || []).map(x => ({ inlineData: { mimeType: x.mime, data: x.base64 } })).concat([{ text: m.content }]) })),
          generationConfig: { ...(sendsTemp(s) ? { temperature: o.temperature } : {}), maxOutputTokens: room(o) },
        };
        if (o.system) body.systemInstruction = { parts: [{ text: o.system }] };
        if (o.json) body.generationConfig.responseMimeType = "application/json";
        if (thinksLow(s)) body.generationConfig.thinkingConfig = { thinkingLevel: "low" };   /* lot 7 (P5): the test too — it ended « MAX_TOKENS · TRUNCATED » */
        return { url: s.base + "/models/" + encodeURIComponent(s.modelId) + ":generateContent",
          init: { method: "POST", headers: { "content-type": "application/json", "x-goog-api-key": s.key }, body: JSON.stringify(body) } };
      },
      read(s, b) {
        if (b.promptFeedback && b.promptFeedback.blockReason) throw new CofAIError(CODES.SAFETY, "refused by the provider's safety filter (" + b.promptFeedback.blockReason + ")", { provider: s.provider });
        const c = (b.candidates || [])[0] || {};
        s.lastFinish = String(c.finishReason || "");
        const text = ((c.content || {}).parts || []).map(p => p.text || "").join("");
        if (!text && /SAFETY|PROHIBITED|BLOCKLIST|SPII|RECITATION/.test(c.finishReason || "")) throw new CofAIError(CODES.SAFETY, "refused by the provider's safety filter (" + c.finishReason + ")", { provider: s.provider });
        const u = b.usageMetadata || {};
        return { text, usage: { input: u.promptTokenCount || 0, output: u.candidatesTokenCount || 0, ...(u.thoughtsTokenCount ? { thinking: u.thoughtsTokenCount } : {}) }, model: b.modelVersion || s.modelId, ...(c.finishReason === "MAX_TOKENS" ? { truncated: true } : {}) };
      },
    },
    openai: {
      build(s, o) {
        const msgs = (o.system ? [{ role: "system", content: o.system }] : []).concat(normalise(o.messages, false).map(m => m.images ? { role: m.role,
          content: [{ type: "text", text: m.content }].concat(m.images.map(x => ({ type: "image_url", image_url: { url: "data:" + x.mime + ";base64," + x.base64 } }))) } : m));
        const body = { model: s.modelId, messages: msgs, ...(sendsTemp(s) ? { temperature: o.temperature } : {}) };
        if (s.provider === "openai") body.max_completion_tokens = room(o); else body.max_tokens = s.provider === "openrouter" ? room(o) : o.maxTokens;
        if (o.json) body.response_format = { type: "json_object" };
        const headers = { "content-type": "application/json" };
        if (s.key) headers.authorization = "Bearer " + s.key;
        if (s.provider === "openrouter") { headers["X-Title"] = "COF player"; }
        return { url: s.base + "/chat/completions", init: { method: "POST", headers, body: JSON.stringify(body) } };
      },
      read(s, b) {
        const c = (b.choices || [])[0] || {};
        const msg = c.message || {};
        s.lastFinish = String(c.finish_reason || "");
        if (msg.refusal) throw new CofAIError(CODES.SAFETY, "refused by the model: " + scrub(msg.refusal, s.key), { provider: s.provider });
        if (c.finish_reason === "content_filter" && !msg.content) throw new CofAIError(CODES.SAFETY, "refused by the provider's content filter", { provider: s.provider });
        const u = b.usage || {}, th = Math.min(u.completion_tokens || 0, ((u.completion_tokens_details || {}).reasoning_tokens) || 0);   // reasoning is counted inside completion_tokens
        return { text: typeof msg.content === "string" ? msg.content : "", usage: { input: u.prompt_tokens || 0, output: (u.completion_tokens || 0) - th, ...(th ? { thinking: th } : {}) }, model: b.model || s.modelId, ...(c.finish_reason === "length" ? { truncated: true } : {}) };
      },
    },
    anthropic: {
      build(s, o) {
        const body = { model: s.modelId, max_tokens: o.maxTokens, ...(sendsTemp(s) ? { temperature: Math.min(1, o.temperature) } : {}), messages: normalise(o.messages, true).map(m => m.images ? { role: m.role,
          content: m.images.map(x => ({ type: "image", source: { type: "base64", media_type: x.mime, data: x.base64 } })).concat([{ type: "text", text: m.content }]) } : m) };
        const sys = [o.system, o.json ? JSON_RULE : ""].filter(Boolean).join("\n\n");
        if (sys) body.system = sys;
        return { url: s.base + "/messages", init: { method: "POST", headers: {
          "content-type": "application/json", "x-api-key": s.key, "anthropic-version": "2023-06-01",
          "anthropic-dangerous-direct-browser-access": "true" }, body: JSON.stringify(body) } };
      },
      read(s, b) {
        const text = (b.content || []).filter(x => x.type === "text").map(x => x.text).join("");
        s.lastFinish = String(b.stop_reason || "");
        if (b.stop_reason === "refusal" && !text) throw new CofAIError(CODES.SAFETY, "refused by the model", { provider: s.provider });
        const u = b.usage || {};
        return { text, usage: { input: u.input_tokens || 0, output: u.output_tokens || 0 }, model: b.model || s.modelId, ...(b.stop_reason === "max_tokens" ? { truncated: true } : {}) };
      },
    },
  };
  ADAPTERS.openrouter = ADAPTERS.openai;
  ADAPTERS.local = ADAPTERS.openai;
  ADAPTERS.custom = ADAPTERS.openai;

  /* ---- JSON reading: provider-native where it exists, then a tolerant parse, then one repair round -------------- */
  function parseJsonLoose(text) {
    let t = String(text || "").trim();
    const fence = t.match(/```(?:json)?\s*([\s\S]*?)```/i);
    if (fence) t = fence[1].trim();
    try { return { ok: true, value: JSON.parse(t) }; } catch (e) { }
    const a = t.search(/[[{]/);
    if (a >= 0) {
      const close = t[a] === "{" ? "}" : "]";
      const b = t.lastIndexOf(close);
      if (b > a) { try { return { ok: true, value: JSON.parse(t.slice(a, b + 1)) }; } catch (e) { } }
    }
    return { ok: false };
  }

  /* ---- the mock provider: deterministic, offline (tests and demos) ------------------------------------------------- */
  function hash(s) { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }
  const MOCK_LINES = [
    "Let me think about that for a second.",
    "That reminds me of something, actually.",
    "Tell me more — I'd like to understand.",
    "Hm. I'd do it differently, but go on.",
  ];
  function mockComplete(o) {
    const msgs = normalise(o.messages, false);
    const lastUser = [...msgs].reverse().find(m => m.role === "user");
    // the last thing said (a group turn: the last paragraph, without the player's turn line nor the speaker's [name])
    const said = lastUser ? (lastUser.content.replace(/\(It is now your turn[^)]*\)/g, "").trim().split(/\n\s*\n/).pop() || "").replace(/^\[[^\]\n]{1,80}\]\s*/, "").replace(/\s+/g, " ").trim() : "";
    if (typeof COFAI.mock.respond === "function") {
      const r = COFAI.mock.respond(o);
      if (r != null && typeof r === "object" && r.__truncated) return { text: String(r.text || ""), truncated: true };   /* a demo / test answer cut at the token limit */
      if (r != null) return typeof r === "string" ? r : JSON.stringify(r);
    }
    if (o.json && /NEXT SPEAKER/.test(o.system || "")) {
      // the player's group mode: who speaks next — the first candidate that did not speak last
      const cands = [...String(o.system).matchAll(/CANDIDATE: ([a-z0-9][a-z0-9.-]*)/g)].map(x => x[1]);
      const last = (String(o.system).match(/LAST SPEAKER: ([a-z0-9][a-z0-9.-]*)/) || [])[1];
      return JSON.stringify({ next: cands.find(c => c !== last) || cands[0] || null });
    }
    if (o.json) {
      // the player's « save what was lived » request: proposals from what the user said (marked by the prompt)
      const transcript = msgs.map(m => m.content).join("\n").match(/^USER: .+$/gm);    // a transcript (USER: / CHARACTER: lines) or the user turns themselves
      const users = (transcript ? transcript.map(l => l.slice(6)) : msgs.filter(m => m.role === "user" && !/^\(The conversation begins/.test(m.content)).map(m => m.content))
        .map(s => s.replace(/\s+/g, " ").trim()).filter(Boolean);
      const today = (o.system.match(/TODAY:\s*(\d{4}-\d{2}-\d{2})/) || [])[1] || "";
      const lang = (o.system.match(/LANGUAGE:\s*([A-Za-z-]+)/) || [])[1] || "en";
      const rev = (o.system.match(/REVISABLE:\s*([a-z0-9.-]+)/) || [])[1] || null;
      // UX-17: a template in the memory's language (the preset's), and a greeting alone (« Bonjour ») is no memory
      const TPL = { fr: ["Pendant notre conversation, on m'a dit : « ", " »"], de: ["In unserem Gespräch hat man mir gesagt: „", "“"], es: ["Durante nuestra conversación me dijeron: «", "»"],
        zh: ["在我们的对话中，有人对我说：“", "”"], ja: ["会話の中で、こう言われた：「", "」"], en: ["During our conversation, I was told: “", "”"] };
      const tpl = TPL[lang.slice(0, 2).toLowerCase()] || TPL.en;
      const worth = users.filter(u => u.length >= 12 || /[\u3040-\u30ff\u3400-\u9fff]{4,}/.test(u));
      const memories = worth.slice(-3).map((u, i) => ({
        gist: tpl[0] + u.slice(0, 160) + tpl[1],
        label: u.slice(0, 50), when: today, salience: 40 + 10 * i,
        felt_then: { set: "everyday", value: i % 2 ? "amused" : "curious", pleasure: 0.3, arousal: 0.4 },
        people: [], places: [], sensitive: /secret|private|privé|intime/i.test(u),
      }));
      const out = { memories };
      if (rev && users.length >= 2) out.revisions = [{ of: rev, gist: (lang.startsWith("fr") ? "Après cette conversation, je nuance : " : "After this conversation, I see it a little differently: ") + users[0].slice(0, 80), strength_delta: -5, reason: "conversation" }];
      const prim = (o.system.match(/PRIMARY_LANGUAGE:\s*([A-Za-z-]+)/) || [])[1];      // a second language asked: a tagged copy stands in for the translation
      if (prim) for (const x of memories.concat(out.revisions || [])) x.gist_primary = "[" + prim + "] " + x.gist;
      return JSON.stringify(out);
    }
    const sys0 = o.system || "";                 // the player's block line « Name: … » (prefixed), else the older « You are playing … »
    // RG-04: a long name is cut, never replaced by a sentence of the rules; nothing readable → « The character »
    const nm = sys0.match(/^\S{0,2}\s?Name: ([^\n]+)$/m), old = sys0.match(/You are playing (\p{Lu}[^\n.,(]{0,59})(?:[\n.,(]|$)/u);   // a name starts with a capital: never « the character… »
    const name = nm ? Array.from(nm[1].trim()).slice(0, 80).join("") : old ? old[1] : "The character";
    const line = MOCK_LINES[hash(said) % MOCK_LINES.length];
    // the player's « memories in images » marker (a memory with media selected for this turn): the demo evokes the first one
    const mk = sys0.match(/\[\[(m\d{1,2})\]\]/);
    const evoke = mk ? ` *Thinking back.* [[${mk[1]}]]` : "";
    return said ? `*${name.trim()} nods.* You said: “${said.slice(0, 140)}”. ${line}${evoke}` : `*${name.trim()} smiles.* ${line}${evoke}`;
  }
  function mockImage(o) {
    const words = String(o.prompt || "").replace(/[<>&"']/g, " ").replace(/\s+/g, " ").trim().slice(0, 60);
    const hue = hash(String(o.prompt || "")) % 360;
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="512" height="384" viewBox="0 0 512 384"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="hsl(${hue},45%,35%)"/><stop offset="1" stop-color="hsl(${(hue + 60) % 360},50%,20%)"/></linearGradient></defs><rect width="512" height="384" fill="url(#g)"/><circle cx="256" cy="160" r="70" fill="rgba(255,255,255,.18)"/><text x="256" y="300" font-family="sans-serif" font-size="16" fill="#fff" text-anchor="middle">${words}</text><text x="256" y="330" font-family="monospace" font-size="12" fill="rgba(255,255,255,.7)" text-anchor="middle">mock image · ${(o.references || []).length} reference(s)</text></svg>`;
    const b64 = typeof G.btoa === "function" ? G.btoa(unescape(encodeURIComponent(svg))) : Buffer.from(svg, "utf-8").toString("base64");
    return { mime: "image/svg+xml", base64: b64, model: "mock-image-1" };
  }

  /* ---- technical log (1.2.3): every call of the page's life, in memory only -------------------------------------------
   * One entry per request: time, provider, model, host of the address, kind, HTTP status, error code and provider message,
   * duration, truncated, finish reason, sizes in characters of the request and the answer, JSON outcome and stage (creation).
   * NEVER the key, never a header value, never a prompt or an answer (only the first 300 characters of an answer whose JSON
   * did not parse). COFAI.logText() scrubs every key the settings hold once more before anything leaves. */
  const LOG = [], LOG_MAX = 300;
  const hostOf = u => { const x = parseUrl(tidyUrl(u)); return x && x.host ? x.host.toLowerCase() : ""; };
  async function logged(s, kind, meta, run) {
    const e = { time: new Date().toISOString(), provider: s.provider, model: kind === "image" ? s.imageModelId : kind === "models" ? "" : s.modelId,
      host: s.provider === "mock" ? "(demo, offline)" : hostOf(s.base), kind, stage: String((meta && meta.stage) || "").slice(0, 80), reqChars: (meta && meta.reqChars) || 0 };
    s.lastStatus = 0; s.lastAnswerChars = 0; s.lastFinish = "";
    LOG.push(e); if (LOG.length > LOG_MAX) LOG.shift();
    if (meta && meta.holder) meta.holder.e = e;
    const t0 = Date.now();
    try {
      const r = await run();
      e.ms = Date.now() - t0; e.status = s.lastStatus || (s.provider === "mock" ? "demo" : 0);
      e.ansChars = s.lastAnswerChars || (r && typeof r.text === "string" ? r.text.length : 0);
      if (r && r.truncated) e.truncated = true;
      if (s.lastFinish) e.finish = s.lastFinish;
      if (r && r.usage) e.tokens = { input: r.usage.input || 0, output: r.usage.output || 0, thinking: r.usage.thinking || 0 };
      return r;
    } catch (err) {
      e.ms = Date.now() - t0; e.status = (err && err.status) || s.lastStatus || 0; e.ansChars = s.lastAnswerChars || 0;
      e.code = (err && err.code) || "error"; e.message = scrub(String((err && err.message) || err), s.key).slice(0, 300);
      throw err;
    }
  }
  function allKeys(extra) {
    const out = [];
    try { const c = current || (settings.load(), current); for (const sl of Object.values((c && c.providers) || {})) if (sl && sl.key) out.push(String(sl.key)); } catch (e) { }
    for (const k of extra || []) if (k) out.push(String(k).trim());
    return out.filter(k => k.length >= 4);
  }
  function logText(opts) {
    const o = opts || {};
    const lines = [(o.page || "COF") + " — technical log / journal technique (COFAI " + COFAI.version + " · page " + COFAI.pageBuild + ")",
      "copied: " + new Date().toISOString() + " · calls recorded: " + LOG.length + " (never the key, never the prompts or the answers)"];
    if (o.provider) lines.push("settings: provider " + o.provider + (o.model ? " · model « " + o.model + " »" : "") + (o.host ? " · host " + o.host : ""));
    LOG.forEach((e, i) => {
      const f = ["#" + (i + 1), e.time, e.provider, "model " + (e.model ? "« " + e.model + " »" : "-"), "host " + (e.host || "-"), e.kind + (e.stage ? " (" + e.stage + ")" : ""),
        "HTTP " + (e.status || "-"), (e.ms != null ? e.ms + " ms" : "pending"), "request " + e.reqChars + " ch", "answer " + (e.ansChars || 0) + " ch"];
      if (e.tokens) f.push("tokens in " + e.tokens.input + " / out " + e.tokens.output + (e.tokens.thinking ? " / thinking " + e.tokens.thinking : ""));
      if (e.finish) f.push("finish " + e.finish);
      if (e.truncated) f.push("TRUNCATED");
      if (e.note) f.push(e.note);
      if (e.json) f.push("json " + e.json);
      if (e.code) f.push("error " + e.code + ": " + e.message);
      lines.push(f.join(" · "));
      if (e.head) lines.push("    answer start (JSON failed): " + e.head);
    });
    if (!LOG.length) lines.push("(no call yet)");
    else { const u = usageOf(LOG); lines.push("total: " + u.requests + " request(s) · tokens in " + u.input + " / out " + u.output + (u.thinking ? " (thinking " + u.thinking + ")" : "") + " · " + u.images + " image(s) — the price depends on your provider"); }
    let text = lines.join("\n");
    for (const k of allKeys(o.keys)) text = text.split(k).join("[key removed]");
    return text;
  }
  /* M5 (lot 5): what a set of calls consumed — requests (text), tokens in / out / thinking (a missing value counts 0), images */
  function usageOf(list) {
    const u = { requests: 0, input: 0, output: 0, thinking: 0, images: 0 };
    for (const e of list || []) {
      if (!e || e.kind === "test" || e.kind === "models" || e.kind === "note") continue;
      if (e.kind === "image") { if (!e.code) u.images++; continue; }
      u.requests++; const t = e.tokens || {}; u.input += t.input || 0; u.output += t.output || 0; u.thinking += t.thinking || 0;
    }
    return u;
  }
  const log = { entries: () => LOG.map(e => Object.assign({}, e)), text: logText,
    /* F2 (lot 15): a line from the page itself (no call), e.g. the build's self-check — never a request in the totals */
    note(stage, code, message) { LOG.push({ time: new Date().toISOString(), provider: "page", model: "", host: "-", kind: "note", stage: String(stage || "").slice(0, 80), reqChars: 0, status: "-", ms: 0, code: String(code || "note").slice(0, 40), message: String(message || "").slice(0, 2000) }); if (LOG.length > LOG_MAX) LOG.shift(); }, clear() { LOG.length = 0; }, usage: usageOf, mark: () => LOG.length ? LOG[LOG.length - 1].time + "#" + LOG.length : "", since: m => { if (!m) return LOG.map(e => Object.assign({}, e)); const n = Number(String(m).split("#")[1]) || 0; return LOG.slice(Math.min(n, LOG.length)).map(e => Object.assign({}, e)); } };

  /* ---- model list (after a test that worked): suggestions under « Modèle »; a failure here is never a test failure ---------- */
  async function listModels(opts) {
    const o = opts || {};
    const s = effective(o.settings);
    if (s.provider === "mock") return { ok: false, code: "demo", models: [] };
    const tm = withTimeout(o.signal, o.timeoutMs || 20000);
    try {
      needConfig(s); needKey(s);
      const h = {}; let url;
      if (s.provider === "gemini") { url = s.base + "/models?pageSize=1000"; h["x-goog-api-key"] = s.key; }
      else if (s.provider === "anthropic") { url = s.base + "/models?limit=1000"; Object.assign(h, { "x-api-key": s.key, "anthropic-version": "2023-06-01", "anthropic-dangerous-direct-browser-access": "true" }); }
      else { url = s.base + "/models"; if (s.key) h.authorization = "Bearer " + s.key; }
      const b = await logged(s, "models", { reqChars: 0 }, () => http(s, url, { method: "GET", headers: h }, tm.signal));
      const raw = Array.isArray(b && b.data) ? b.data : Array.isArray(b && b.models) ? b.models : [];
      const list = raw.map(m => String((m && (m.id || m.name)) || "").replace(/^models\//, "").trim()).filter(x => x && x.length < 200 && !/\s/.test(x));
      /* lot 11 (A7): what the drop-down needs beside the ids — the creation date (OpenAI `created`, seconds; Anthropic `created_at`)
         and Gemini's `supportedGenerationMethods` */
      const meta = {};
      for (const m of raw) { if (!m || typeof m !== "object") continue; const id = String(m.id || m.name || "").replace(/^models\//, "").trim(); if (!id) continue; const o2 = {};
        const c = typeof m.created === "number" ? m.created * 1000 : m.created_at ? Date.parse(m.created_at) : NaN; if (isFinite(c)) o2.created = c;
        if (Array.isArray(m.supportedGenerationMethods)) o2.methods = m.supportedGenerationMethods.map(String).slice(0, 20);
        if (Object.keys(o2).length) meta[id] = o2; }
      return modelsRecord(o, s, { ok: true, models: Array.from(new Set(list)).sort().slice(0, 2000), meta });
    } catch (e) { return modelsRecord(o, s, { ok: false, code: (e && e.code) || "error", models: [], message: e && e.message ? String(e.message).slice(0, 300) : "" }); }
    finally { tm.done(); }
  }
  /* lot 10 (M3): the provider's list read automatically once a key is there — once per provider + key (+ address) per page
     session; the result is kept so a redraw never asks again. A fingerprint of the key, never the key. « Tester la connexion »
     still calls listModels, whose result is recorded the same way. The setting (on by default) lives in localStorage. */
  const MODELS_SEEN = new Map(), AUTO_KEY = "cof-ai-automodels";
  const modelsFp = s => { let h = 2166136261; const x = [s.provider, s.baseUrl || "", s.key || ""].join("\u0000"); for (let i = 0; i < x.length; i++) { h ^= x.charCodeAt(i); h = Math.imul(h, 16777619); } return s.provider + ":" + (h >>> 0).toString(16); };
  function modelsRecord(o, s, r) {
    if (!o.settings) { const st = r.ok ? (r.models.length ? "ok" : "none") : r.code === CODES.BAD_KEY ? "badkey" : "none"; MODELS_SEEN.set(modelsFp(s), { st, models: r.models, meta: r.meta || {}, code: r.code || "", message: r.message || "" }); }
    return r;
  }
  function modelsReady(s) { const p = byId(s.provider); return !!p && s.provider !== "mock" && !(p.needsKey && !s.key) && !(s.provider === "custom" && !s.baseUrl); }
  /* the state for the provider now set: null (nothing asked), {st: "run" | "ok" | "badkey" | "none", models, code, message} */
  function modelsState() { const s = effective(); if (!modelsReady(s)) return null; return MODELS_SEEN.get(modelsFp(s)) || null; }
  /* asks the list when it was never asked for this provider + key: {fresh, promise} — fresh false when known or running */
  function modelsAuto() {
    const s = effective(); if (!modelsReady(s)) return null;
    const fp = modelsFp(s), known = MODELS_SEEN.get(fp);
    if (known) return { fresh: false, promise: known.promise || Promise.resolve(known) };
    const rec = { st: "run", models: [] }; MODELS_SEEN.set(fp, rec);
    rec.promise = listModels().then(() => MODELS_SEEN.get(fp) || { st: "none", models: [] });
    return { fresh: true, promise: rec.promise };
  }
  const autoModels = {
    on() { try { const st = ls(); return !(st && st.getItem(AUTO_KEY) === "0"); } catch (e) { return true; } },
    set(v) { try { const st = ls(); if (st) { if (v) st.removeItem(AUTO_KEY); else st.setItem(AUTO_KEY, "0"); } } catch (e) { } },
    _reset() { MODELS_SEEN.clear(); },
  };
  /* lot 10 (M4): the text model in use against the provider's list — information only. Candidates when absent: ids sharing at
     least one name token with the default (tokens = letters only, digits ignored), no image / embedding / audio models, most shared
     tokens first, then the shorter id; three at most. */
  const MC_SKIP = /image|imagen|embed|tts|audio|whisper|moderation|realtime|transcribe|rerank/i;
  const mcTokens = x => new Set(String(x || "").toLowerCase().split(/[^a-z]+/).filter(Boolean));
  /* lot 11 (A7, owner): the drop-down — TEXT models only (modelCheck's exclusions; for Gemini, generateContent when the field is
     given), no dated duplicate (an id = another listed id + -YYYY-MM-DD / -YYYYMMDD / -MMDD), most recent first (the provider's
     creation date; without one, the version number read in the id, highest first), 15 at most. The current model is always there:
     first, `added: true`, when the rule left it out. */
  const DATED = /^(.+)-(\d{4}-\d{2}-\d{2}|\d{8}|\d{4})$/;
  const verOf = id => { const m = String(id).match(/(\d+(?:\.\d+)*)/); return m ? m[1].split(".").map(Number) : []; };
  const verCmp = (a, b) => { for (let i = 0; i < Math.max(a.length, b.length); i++) { const d = (b[i] || 0) - (a[i] || 0); if (d) return d; } return 0; };
  /* lot 11c (C9): Gemini's copies (-001, -002, -latest, -preview…, -exp…) dropped when their base is listed; the family of the
     provider's default model first (gemini… before gemma…); `cut` = how many text models the 15 left out */
  const VARIANT = /^(.+?)-(\d{3}|latest|preview\b.*|exp\b.*)$/;
  const familyOf = d => { const m = String(d || "").toLowerCase().match(/^[a-z\/]*[a-z]/); return m ? m[0] : ""; };
  function textModels(models, meta, current, max, defaultId) {
    const L = Array.isArray(models) ? models : [], M = meta && typeof meta === "object" ? meta : {}, set = new Set(L);
    let ids = L.filter(x => !MC_SKIP.test(x) && !(M[x] && Array.isArray(M[x].methods) && !M[x].methods.includes("generateContent")));
    ids = ids.filter(x => { const d = x.match(DATED); return !(d && set.has(d[1])); });
    ids = ids.filter(x => { const v = x.match(VARIANT); return !(v && set.has(v[1])); });
    const cr = x => (M[x] && isFinite(M[x].created) ? M[x].created : null), fam = familyOf(defaultId), inFam = x => !!fam && x.toLowerCase().startsWith(fam);
    ids.sort((a, b) => { const fa = inFam(a), fb = inFam(b); if (fa !== fb) return fa ? -1 : 1; const ca = cr(a), cb = cr(b); if (ca != null || cb != null) { if (ca == null) return 1; if (cb == null) return -1; if (cb !== ca) return cb - ca; }
      return verCmp(verOf(a), verOf(b)) || a.length - b.length || (a < b ? -1 : a > b ? 1 : 0); });
    const n = max || 15, cut = Math.max(0, ids.length - n);
    ids = ids.slice(0, n);
    const cur = String(current || "").trim();
    if (cur && !ids.includes(cur)) return { ids: [cur].concat(ids), added: true, cut, max: n };
    return { ids, added: false, cut, max: n };
  }
  function modelCheck(id, models, defaultId) {
    const m = String(id || "").trim(), L = Array.isArray(models) ? models : [];
    if (!m || !L.length || L.includes(m)) return { absent: false, suggest: [] };
    const D = mcTokens(defaultId || m);
    const sc = L.filter(x => !MC_SKIP.test(x)).map(x => { let n = 0; for (const w of mcTokens(x)) if (D.has(w)) n++; return { x, n }; }).filter(o => o.n > 0);
    sc.sort((a, b) => b.n - a.n || a.x.length - b.x.length || (a.x < b.x ? -1 : a.x > b.x ? 1 : 0));
    return { absent: true, suggest: sc.slice(0, 3).map(o => o.x) };
  }

  /* lot 9 (M1): the provider's own list (fetched with the user's key after a test that worked) against the image model in use —
     information only, nothing is changed: absent → up to three ids of the list that look like image models (id contains « image »). */
  function imageModelCheck(id, models) {
    const m = String(id || "").trim(), L = Array.isArray(models) ? models : [];
    if (!m || !L.length || L.includes(m)) return { absent: false, suggest: [] };
    return { absent: true, suggest: L.filter(x => /image/i.test(x)).slice(0, 3) };
  }

  /* ---- complete --------------------------------------------------------------------------------------------------- */
  function withTimeout(signal, ms) {                // one signal for the caller's Stop and the timeout
    ms = Math.floor(Number(ms) || 0);
    if (!(ms > 0) || typeof G.AbortController !== "function") return { signal, timedOut: () => false, done() { } };
    const c = new G.AbortController(); let to = false;
    const timer = setTimeout(() => { to = true; c.abort(); }, ms);
    const onAb = () => c.abort();
    if (signal) { if (signal.aborted) c.abort(); else signal.addEventListener("abort", onAb, { once: true }); }
    return { signal: c.signal, timedOut: () => to, done() { clearTimeout(timer); if (signal) signal.removeEventListener("abort", onAb); } };
  }
  async function complete(opts) {
    const o = Object.assign({ system: "", messages: [], maxTokens: 1024, json: false }, opts || {});
    const s = effective(o.settings);
    const tm = withTimeout(o.signal, o.timeoutMs);
    o.signal = tm.signal;
    try {
      const r = await completeInner(o, s);
      if (!o.settings) settings._mark(s.provider, true);     // a call that worked counts as a test that worked
      return r;
    } catch (e) {
      if (e && e.code === CODES.ABORTED && tm.timedOut()) throw new CofAIError(CODES.TIMEOUT, "no answer after " + Math.round(o.timeoutMs / 1000) + " s", { provider: s.provider, timeoutMs: o.timeoutMs });
      if (e && e.code === CODES.BAD_KEY && !o.settings) settings._mark(s.provider, false);
      throw e;
    } finally { tm.done(); }
  }
  async function test(opts) {                         // « Tester la connexion »: a tiny real call (its result is stored by complete)
    const o = opts || {};
    const s = effective();
    if (s.provider === "mock") return { ok: true, model: s.modelId, demo: true };
    const r = await complete({ kind: "test", system: "", messages: [{ role: "user", content: "Reply with the single word OK." }], maxTokens: 256, temperature: 0, timeoutMs: o.timeoutMs || 30000, signal: o.signal });
    return { ok: true, model: r.model };
  }
  async function completeInner(o, s) {
    o.temperature = o.temperature == null ? s.temperature : Math.min(2, Math.max(0, Number(o.temperature) || 0));
    o.maxTokens = Math.max(16, Math.min(32768, Math.floor(Number(o.maxTokens) || 1024)));
    if (o.json && s.provider !== "anthropic") o.system = [o.system, JSON_RULE].filter(Boolean).join("\n\n");   // OpenAI's json_object wants the word JSON in the prompt
    const holder = {}, kind = o.kind || (o.stage ? "creation" : "text");
    const once = oo => logged(s, kind, { stage: o.stage, holder, reqChars: (oo.system || "").length + (oo.messages || []).reduce((n, m) => n + String((m && m.content) || "").length, 0) }, () => onceInner(oo));
    const onceInner = async (oo) => {
      if (oo.signal && oo.signal.aborted) throw new CofAIError(CODES.ABORTED, "cancelled", { provider: s.provider });
      const nImg = imageCount(normalise(oo.messages, false));
      if (s.provider === "mock") {                     // no vision in the demo: the images are skipped, and the result says so
        const mc = mockComplete(oo), cut = typeof mc === "object" && mc !== null, text = cut ? mc.text : mc;
        return { text, ...(cut ? { truncated: true } : {}), usage: { input: Math.ceil(((oo.system || "") + oo.messages.map(m => m.content).join("")).length / 4), output: Math.ceil(text.length / 4) }, model: s.modelId, ...(nImg ? { imagesSent: 0, imagesSkipped: nImg } : {}) };
      }
      needConfig(s); needKey(s);
      const ad = ADAPTERS[s.provider];
      /* Owner's real call (16 Nov. 2026, gpt-6-luna, a 16-token test): HTTP 400 « Could not finish the message because max_tokens or
         model output limit was reached. Please try again with higher max_tokens. » — the model thought the whole limit away. Such a
         refusal is sent again ONCE with four times the room (1024 at least); the log line says so. */
      let raised = false;
      for (let adapted = 0; ; adapted++) {             // at most three adapted re-sends (the thinking field, the temperature, the limit)
        const { url, init } = ad.build(s, oo);
        try { const r = ad.read(s, await http(s, url, init, oo.signal)); if (nImg) r.imagesSent = nImg; return r; }
        catch (e) {
          const bad = e && e.code === CODES.BAD_REQUEST && adapted < 3, m = (e && e.message) || "";
          if (bad && !raised && /output limit was reached|could not finish the message|higher max_tokens/i.test(m)) {
            raised = true; oo = Object.assign({}, oo, { maxTokens: Math.min(32768, Math.max(1024, oo.maxTokens * 4)) });
            if (holder.e) holder.e.note = [holder.e.note, "limit raised to " + oo.maxTokens + " (the model used the whole limit)"].filter(Boolean).join(" · "); continue;
          }
          if (bad && /think/i.test(m) && thinksLow(s)) { NO_THINK_FIELD.add(s.modelId); continue; }   // this model refuses the thinking field: same request without it
          if (bad && /temperature/i.test(m) && sendsTemp(s)) {                                     // this model refuses the temperature: same request without it
            NO_TEMP.add(tempKey(s)); if (holder.e) holder.e.note = [holder.e.note, "temperature not sent (refused by this model)"].filter(Boolean).join(" · "); continue;
          }                                    // a model without vision refuses the request: said as such
          if (nImg && e && e.code === CODES.BAD_REQUEST && /image|vision|multi.?modal/i.test(m)) throw new CofAIError(CODES.UNSUPPORTED, "this model does not accept images: " + e.message, { provider: s.provider, images: true });
          throw e;
        }
      }
    };
    const r = await once(o);
    if (!o.json) return r;
    let p = parseJsonLoose(r.text);
    const e1 = holder.e;
    if (p.ok) { if (e1) e1.json = "ok"; return Object.assign(r, { json: p.value }); }
    if (e1) { e1.json = "failed"; e1.head = scrub(String(r.text || ""), s.key).slice(0, 300).replace(/\s+/g, " "); }
    if (r.truncated) throw new CofAIError(CODES.BAD_JSON, "the answer was cut at the token limit and is not valid JSON", { provider: s.provider, truncated: true, text: r.text });
    const retry = Object.assign({}, o, { messages: (o.messages || []).concat([{ role: "assistant", content: r.text || "(empty)" },
      { role: "user", content: "Your previous answer was not valid JSON. " + JSON_RULE }]) });
    const r2 = await once(retry);
    p = parseJsonLoose(r2.text);
    const e2 = holder.e;
    if (e2 && e2 !== e1) { e2.json = p.ok ? "ok (after one repair request)" : "failed"; if (!p.ok) e2.head = scrub(String(r2.text || ""), s.key).slice(0, 300).replace(/\s+/g, " "); }
    if (!p.ok) throw new CofAIError(CODES.BAD_JSON, "the model did not answer valid JSON, even after one repair request", { provider: s.provider, truncated: !!r2.truncated, text: (r.text || "").length >= (r2.text || "").length ? r.text : r2.text });
    { const th = (r.usage.thinking || 0) + (r2.usage.thinking || 0); r2.usage = { input: r.usage.input + r2.usage.input, output: r.usage.output + r2.usage.output, ...(th ? { thinking: th } : {}) }; }
    return Object.assign(r2, { json: p.value });
  }

  /* ---- image ------------------------------------------------------------------------------------------------------ */
  function b64ToBytes(b64) {
    if (typeof G.atob === "function") { const bin = G.atob(b64); const u = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i); return u; }
    return new Uint8Array(Buffer.from(b64, "base64"));
  }
  async function image(opts) {
    const o = Object.assign({ prompt: "", references: [], size: "1024x1024" }, opts || {});
    const s = effective(o.settings);
    if (!s.p.supportsImages || !s.imageModelId) throw new CofAIError(CODES.UNSUPPORTED, s.p.label + " does not make images here: choose Gemini or OpenAI (or the demo) for illustrations", { provider: s.provider });
    if (!String(o.prompt).trim()) throw new CofAIError(CODES.BAD_REQUEST, "an image needs a prompt", { provider: s.provider });
    const refs = (o.references || []).filter(r => r && r.base64 && /^image\//.test(r.mime || "")).slice(0, 4);
    if (o.signal && o.signal.aborted) throw new CofAIError(CODES.ABORTED, "cancelled", { provider: s.provider });
    try { return await logged(s, "image", { stage: o.stage, reqChars: String(o.prompt).length }, () => imageInner(o, s, refs)); }
    catch (e) { if (e && typeof e === "object") { e.imageCall = true; if (e.suggestModel) { e.suggestTextModel = e.suggestModel; delete e.suggestModel; } } throw e; }   // M6: the image call is said; a replacement it names is a TEXT model, never offered for the image field
  }
  async function imageInner(o, s, refs) {
    if (s.provider === "mock") return mockImage(Object.assign({}, o, { references: refs }));
    needConfig(s, true); needKey(s);
    if (s.provider === "gemini") {
      const parts = refs.map(r => ({ inlineData: { mimeType: r.mime, data: r.base64 } })).concat([{ text: o.prompt }]);
      const body = { contents: [{ role: "user", parts }], generationConfig: { responseModalities: ["IMAGE", "TEXT"] } };
      const b = await http(s, s.base + "/models/" + encodeURIComponent(s.imageModelId) + ":generateContent",
        { method: "POST", headers: { "content-type": "application/json", "x-goog-api-key": s.key }, body: JSON.stringify(body) }, o.signal);
      if (b.promptFeedback && b.promptFeedback.blockReason) throw new CofAIError(CODES.SAFETY, "refused by the provider's safety filter (" + b.promptFeedback.blockReason + ")", { provider: s.provider });
      const c = (b.candidates || [])[0] || {};
      const img = ((c.content || {}).parts || []).map(p => p.inlineData || p.inline_data).find(Boolean);
      if (!img) throw new CofAIError(/SAFETY|PROHIBITED|IMAGE_SAFETY/.test(c.finishReason || "") ? CODES.SAFETY : CODES.SERVER,
        /SAFETY|PROHIBITED/.test(c.finishReason || "") ? "image refused by the provider's safety filter" : "the provider returned no image", { provider: s.provider });
      return { mime: img.mimeType || img.mime_type || "image/png", base64: img.data, model: s.imageModelId };
    }
    if (s.provider === "openai") {
      let b;
      if (refs.length && typeof G.FormData === "function" && typeof G.Blob === "function") {
        const fd = new G.FormData();
        fd.append("model", s.imageModelId); fd.append("prompt", o.prompt); fd.append("size", o.size); fd.append("n", "1");
        refs.forEach((r, i) => fd.append("image[]", new G.Blob([b64ToBytes(r.base64)], { type: r.mime }), "ref" + i + "." + (r.mime.split("/")[1] || "png")));
        b = await http(s, s.base + "/images/edits", { method: "POST", headers: { authorization: "Bearer " + s.key }, body: fd }, o.signal);
      } else {
        b = await http(s, s.base + "/images/generations", { method: "POST", headers: { "content-type": "application/json", authorization: "Bearer " + s.key },
          body: JSON.stringify({ model: s.imageModelId, prompt: o.prompt, size: o.size, n: 1 }) }, o.signal);
      }
      const d = (b.data || [])[0] || {};
      if (!d.b64_json) throw new CofAIError(CODES.SERVER, "the provider returned no image", { provider: s.provider });
      return { mime: "image/png", base64: d.b64_json, model: s.imageModelId };
    }
    throw new CofAIError(CODES.UNSUPPORTED, "no image support for " + s.p.label, { provider: s.provider });
  }

  /* A6 (lot 15): the provider's own sentence of an error, for the pages to show after their translated one — "" when the message is
     this module's own English (no key, network, settings, timeout, cancel, JSON, unsupported), so a page never doubles its sentence */
  const PROVIDER_CODES = new Set([CODES.BAD_KEY, CODES.QUOTA, CODES.SAFETY, CODES.SERVER, CODES.BAD_REQUEST]);
  function providerText(e) { if (!e || !PROVIDER_CODES.has(e.code) || !e.message) return ""; const m = String(e.message), i = m.indexOf(": "); return (i > 0 && /^[a-z(][^:]*$/.test(m.slice(0, i)) ? m.slice(i + 2) : m).trim(); }
  /* S1 (r30): the address, key and model a direct request must use — the same resolution and checks as complete() (PA-02: hosted
     providers use their own address; custom / local the typed one), refused when the base is not an absolute http(s) address */
  function endpoint(over) {
    const s = effective(over); needConfig(s); needKey(s);
    if (s.provider !== "mock" && !/^https?:\/\/[^\/]/i.test(s.base || "")) throw new CofAIError(CODES.CONFIG, "no address for this provider: open the settings and type the service's address", { provider: s.provider, reason: "no-base" });
    return { provider: s.provider, base: s.base, key: s.key, model: s.modelId, p: s.p };
  }
  const COFAI = { version: "1.2.3.1", pageBuild: "r34", providerText, providers: PROVIDERS.map(p => Object.assign({}, p)), provider: byId, settings, complete, endpoint, test, image, errors, MAX_IMAGES, listModels, imageModelCheck, modelCheck, textModels, modelsAuto, modelsState, autoModels, modelProblem, replacementModel, log,
    parseJsonLoose, customUrlProblem, isLoopback, mock: { respond: null }, _fetch: null, _adapters: ADAPTERS, _normalise: normalise, _scrub: scrub };
  /* H17 (lot 14): the delivered pages' build, one place for the builder and the player (the owner bumps « r » at each delivery; at the release it goes) */
  COFAI.buildTag = "outils " + COFAI.version + (COFAI.pageBuild ? " · page " + COFAI.pageBuild : "");
  return COFAI;
});
