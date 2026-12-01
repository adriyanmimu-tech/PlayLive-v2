/**
 * ============================================================================
 * PLAYLIVE PRO — COMMERCIAL API GATEWAY + TELEGRAM ADMIN BOT (Cloudflare Worker)
 * ============================================================================
 * Secrets / Bindings (Set in Cloudflare Dashboard -> Settings -> Variables & Bindings):
 *   - Secret: TELEGRAM_BOT_TOKEN  (from @BotFather)
 *   - Var/Secret: TELEGRAM_ADMIN_ID (e.g. 5970208104)
 *   - KV Binding: CLIENTS_KV        (stores all buyers, trials, revenue & status instantly)
 *
 * Endpoints:
 *   GET /api/v1/user.json?username=ATV
 *   GET /api/v1/user?username=ATV
 *   GET /v1/status?username=ATV
 *   GET /health
 *   POST /telegram/webhook
 *   GET /telegram/setup?secret=YOUR_ADMIN_ID
 */

const FIRESTORE_PROJECT_ID = "gen-lang-client-0892865695";
const FIRESTORE_DB_ID = "ai-studio-android-masfitan-78ded9dc-f39f-470c-86be-568fc24a8466";
const KV_CLIENTS_KEY = "playlive_clients_registry_v1";
const KV_CLOUD_CATALOG_KEY = "playlive_app_cloud_catalog_v1";
const KV_ADMIN_OTP_KEY = "playlive_admin_otp_v1";

// Obfuscated Upstream & AES-128-CBC Vault (Synced with SecurityVault.kt)
const MASTER_MASK = [0x5A, 0x3C, 0x7E, 0x19, 0xA4, 0x6B, 0xD2, 0x8F, 0x41, 0xE7, 0x23, 0x9C, 0x55, 0xB8, 0x12, 0x77];
function decodeVaultBytes(enc) {
  const out = new Uint8Array(enc.length);
  for (let i = 0; i < enc.length; i++) {
    out[i] = (enc[i] ^ MASTER_MASK[i % MASTER_MASK.length] ^ ((i * 7) & 0xFF)) & 0xFF;
  }
  return out;
}
function decodeVaultStr(enc) {
  return new TextDecoder("utf-8").decode(decodeVaultBytes(enc));
}

const UPSTREAM_DIRECT = decodeVaultStr([50, 79, 4, 124, 203, 114, 215, 145, 9, 185, 7, 179, 101, 154, 10, 113, 68, 46, 46, 239, 64, 151, 56, 1]);
const PX_KEY_BYTES = decodeVaultBytes([57, 65, 65, 56, 234, 27, 140, 213, 55, 232, 84, 129, 87, 166, 69, 105]);
const PX_IV_BYTES = decodeVaultBytes([13, 111, 28, 73, 206, 43, 147, 218, 75, 141, 55, 229, 48, 144, 20, 117]);
const SUB_AES_KEY_BYTES = decodeVaultBytes([56, 20, 65, 102, 213, 36, 205, 208, 18, 236, 29, 228, 106, 212, 0, 80]);
const SUB_AES_IV_BYTES = decodeVaultBytes([107, 15, 30, 65, 211, 112, 149, 240, 76, 147, 9, 228, 74, 175, 71, 114]);
const SUB_AES_KEY2_BYTES = decodeVaultBytes([55, 14, 59, 96, 141, 38, 147, 138, 1, 147, 84, 186, 79, 212, 0, 80]);
const SUB_AES_IV2_BYTES = decodeVaultBytes([49, 14, 59, 56, 214, 5, 192, 211, 50, 180, 43, 157, 54, 143, 65, 43]);
const SUB_SRC = decodeVaultStr([60, 125, 23, 75, 210, 2, 147, 245, 24, 153, 21, 129, 99, 161, 29, 83, 69, 4, 122, 198, 77, 189, 38, 96, 138, 11, 241, 101, 227, 33, 177, 255, 206, 143, 230, 186, 45, 61, 160, 198, 49, 176, 108, 248, 22, 212, 41, 103, 102, 39, 83, 47]);
const SUB_DST = decodeVaultStr([59, 122, 18, 78, 219, 11, 156, 250, 28, 157, 3, 151, 102, 164, 24, 86, 67, 2, 106, 214, 67, 179, 36, 98, 132, 5, 251, 111, 254, 60, 176, 254, 203, 138, 226, 190, 43, 59, 172, 202, 44, 173, 115, 231, 22, 212, 40, 102, 115, 50, 90, 38]);
const CLOUD_STREAM_KEY_BYTES = decodeVaultBytes([10, 87, 68, 117, 244, 121, 142, 141, 90, 142, 81, 164, 77, 151, 73, 39]);
const CLOUD_STREAM_IV_BYTES = decodeVaultBytes([99, 2, 6, 77, 205, 4, 140, 157, 74, 174, 84, 157, 120, 215, 28, 78]);
const PLV2_KEY_BYTES = decodeVaultBytes([116, 63, 135, 130, 110, 134, 207, 25, 237, 11, 163, 233, 56, 61, 47, 39]);
const HMAC_KEY_BYTES = decodeVaultBytes([187, 151, 1, 239, 34, 212, 33, 82, 54, 253, 187, 42, 168, 189, 195, 207, 8, 165, 50, 49, 42, 128, 144, 72, 153, 88, 186, 176, 37, 139, 225, 191]);

async function decryptPlv1Text(rawOrCipher) {
  const s = cleanStr(rawOrCipher);
  if (!s || !s.startsWith("PLV1:")) return s;
  try {
    return await aesCbcDecrypt(base64ToBytes(s.slice(5)), CLOUD_STREAM_KEY_BYTES, CLOUD_STREAM_IV_BYTES);
  } catch (_) {
    return s;
  }
}

const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, DELETE, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization, X-Api-Key, X-Username, X-App-Package, X-Admin-Secret, X-Admin-Session",
  "Content-Type": "application/json; charset=utf-8",
  "Cache-Control": "no-store, no-cache, must-revalidate",
  "X-Content-Type-Options": "nosniff"
};

function jsonResponse(obj, status = 200) {
  return new Response(JSON.stringify(obj, null, 2), { status, headers: CORS_HEADERS });
}

async function aesCbcDecrypt(cipherBytes, keyBytes, ivBytes) {
  const cryptoKey = await crypto.subtle.importKey("raw", keyBytes, { name: "AES-CBC" }, false, ["decrypt"]);
  const decryptedBuf = await crypto.subtle.decrypt({ name: "AES-CBC", iv: ivBytes }, cryptoKey, cipherBytes);
  return new TextDecoder("utf-8").decode(decryptedBuf).trim();
}

function base64ToBytes(b64) {
  const s = atob(b64.trim());
  const out = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
  return out;
}

function bytesToBase64(bytes) {
  const arr = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  let bin = "";
  const chunkSize = 8192;
  for (let i = 0; i < arr.length; i += chunkSize) {
    bin += String.fromCharCode(...arr.subarray(i, i + chunkSize));
  }
  return btoa(bin);
}

function bytesToBase64Url(bytes) {
  return bytesToBase64(bytes).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

function base64UrlToBytes(b64u) {
  let s = String(b64u || "").trim().replace(/-/g, "+").replace(/_/g, "/");
  while (s.length % 4 !== 0) s += "=";
  return base64ToBytes(s);
}

let _plv2AesKeyPromise = null;
let _hmacKeyPromise = null;
function getPlv2AesKey() {
  if (!_plv2AesKeyPromise) {
    _plv2AesKeyPromise = crypto.subtle.importKey("raw", PLV2_KEY_BYTES, { name: "AES-CBC" }, false, ["encrypt", "decrypt"]);
  }
  return _plv2AesKeyPromise;
}
function getEdgeHmacKey() {
  if (!_hmacKeyPromise) {
    _hmacKeyPromise = crypto.subtle.importKey("raw", HMAC_KEY_BYTES, { name: "HMAC", hash: "SHA-256" }, false, ["sign", "verify"]);
  }
  return _hmacKeyPromise;
}

async function aesCbcEncryptRandomIv(plainStr) {
  const iv = crypto.getRandomValues(new Uint8Array(16));
  const key = await getPlv2AesKey();
  const plainBytes = new TextEncoder().encode(plainStr);
  const encBuf = await crypto.subtle.encrypt({ name: "AES-CBC", iv }, key, plainBytes);
  const encBytes = new Uint8Array(encBuf);
  const combined = new Uint8Array(16 + encBytes.length);
  combined.set(iv, 0);
  combined.set(encBytes, 16);
  return combined;
}

async function aesCbcDecryptRandomIv(combinedBytes) {
  if (!combinedBytes || combinedBytes.length < 32) throw new Error("Invalid sealed block");
  const iv = combinedBytes.subarray(0, 16);
  const cipher = combinedBytes.subarray(16);
  const key = await getPlv2AesKey();
  const decBuf = await crypto.subtle.decrypt({ name: "AES-CBC", iv }, key, cipher);
  return new TextDecoder("utf-8").decode(decBuf);
}

async function encryptPlv2Json(obj) {
  const combined = await aesCbcEncryptRandomIv(JSON.stringify(obj));
  return "PLV2:" + bytesToBase64(combined);
}

async function signEdgeToken(payloadObj) {
  const encBytes = await aesCbcEncryptRandomIv(JSON.stringify(payloadObj));
  const hKey = await getEdgeHmacKey();
  const sigBuf = await crypto.subtle.sign("HMAC", hKey, encBytes);
  return `${bytesToBase64Url(encBytes)}.${bytesToBase64Url(new Uint8Array(sigBuf))}`;
}

async function verifyEdgeToken(token) {
  try {
    const clean = String(token || "").trim();
    const dot = clean.indexOf(".");
    if (dot <= 0) return null;
    const encBytes = base64UrlToBytes(clean.slice(0, dot));
    const sigBytes = base64UrlToBytes(clean.slice(dot + 1));
    const hKey = await getEdgeHmacKey();
    const ok = await crypto.subtle.verify("HMAC", hKey, sigBytes, encBytes);
    if (!ok) return null;
    const jsonStr = await aesCbcDecryptRandomIv(encBytes);
    const parsed = safeJsonParse(jsonStr, null);
    if (!parsed || (parsed.exp && Date.now() > parsed.exp)) return null;
    return parsed;
  } catch (_) {
    return null;
  }
}

function hexToBytes(hexStr) {
  const clean = String(hexStr || "").replace(/[^0-9a-fA-F]/g, "");
  if (!clean || clean.length % 2 !== 0) return null;
  const out = new Uint8Array(clean.length / 2);
  for (let i = 0; i < out.length; i++) {
    out[i] = parseInt(clean.slice(i * 2, i * 2 + 2), 16);
  }
  return out;
}

function buildW3cClearKeyResponseObj(clearKeySpec) {
  const keys = [];
  const raw = String(clearKeySpec || "").trim();
  if (raw.startsWith("{")) {
    const j = safeJsonParse(raw, null);
    if (j && Array.isArray(j.keys)) return j;
  }
  for (const part of raw.split(/[,;\n\r]+/)) {
    const p = part.trim();
    const colon = p.indexOf(":");
    if (colon <= 0) continue;
    const kidBytes = hexToBytes(p.slice(0, colon));
    const kBytes = hexToBytes(p.slice(colon + 1));
    if (kidBytes && kBytes && kidBytes.length > 0 && kBytes.length > 0) {
      keys.push({
        kty: "oct",
        kid: bytesToBase64Url(kidBytes),
        k: bytesToBase64Url(kBytes)
      });
    }
  }
  return { keys, type: "temporary" };
}

function isBrowserDirectRequest(request, url, env) {
  if (isAuthorizedAdminRequest(request, url, env)) return false;
  const secDest = (request.headers.get("Sec-Fetch-Dest") || "").toLowerCase();
  const secMode = (request.headers.get("Sec-Fetch-Mode") || "").toLowerCase();
  const accept = (request.headers.get("Accept") || "").toLowerCase();
  const hasApiKeyHdr = Boolean((request.headers.get("X-Api-Key") || "").trim());
  if (secDest === "document" || secMode === "navigate") return true;
  if (accept.includes("text/html") && !hasApiKeyHdr) return true;
  return false;
}

async function decryptPlayzPayload(rawText) {
  const cleaned = (rawText || "").trim();
  if (!cleaned) return null;
  if (cleaned.startsWith("[") || cleaned.startsWith("{")) return cleaned;

  try {
    const b1 = base64ToBytes(cleaned);
    for (let i = 0; i < b1.length - 1; i += 2) {
      const tmp = b1[i];
      b1[i] = b1[i + 1];
      b1[i + 1] = tmp;
    }
    b1.reverse();
    const b2Base64 = new TextDecoder().decode(b1).trim();
    const res = await aesCbcDecrypt(base64ToBytes(b2Base64), PX_KEY_BYTES, PX_IV_BYTES);
    if (res && (res.startsWith("[") || res.startsWith("{"))) return res;
  } catch (_) {}

  try {
    let sub = "";
    for (const ch of cleaned) {
      const idx = SUB_SRC.indexOf(ch);
      sub += idx >= 0 ? SUB_DST[idx] : ch;
    }
    const b1 = base64ToBytes(sub);
    const directStr = new TextDecoder().decode(b1).trim();
    if (directStr.startsWith("[") || directStr.startsWith("{")) return directStr;
    const candidates = [];
    try {
      const d2 = base64ToBytes(directStr);
      if (d2.length && d2.length % 16 === 0) candidates.push(d2);
    } catch (_) {}
    if (b1.length && b1.length % 16 === 0) candidates.push(b1);
    const pairs = [[SUB_AES_KEY_BYTES, SUB_AES_IV_BYTES], [SUB_AES_KEY2_BYTES, SUB_AES_IV2_BYTES], [PX_KEY_BYTES, PX_IV_BYTES]];
    for (const cb of candidates) {
      for (const [k, iv] of pairs) {
        try {
          const res = await aesCbcDecrypt(cb, k, iv);
          if (res && (res.startsWith("[") || res.startsWith("{"))) return res;
        } catch (_) {}
      }
    }
  } catch (_) {}

  try {
    const rawCb = base64ToBytes(cleaned);
    if (rawCb.length && rawCb.length % 16 === 0) {
      for (const [k, iv] of [[SUB_AES_KEY2_BYTES, SUB_AES_IV2_BYTES], [SUB_AES_KEY_BYTES, SUB_AES_IV_BYTES], [PX_KEY_BYTES, PX_IV_BYTES]]) {
        try {
          const res = await aesCbcDecrypt(rawCb, k, iv);
          if (res && (res.startsWith("[") || res.startsWith("{"))) return res;
        } catch (_) {}
      }
    }
  } catch (_) {}

  return null;
}

const UPSTREAM_MEM_CACHE = new Map();

function safeJsonParse(str, fallback) {
  if (!str) return fallback;
  try {
    return JSON.parse(str);
  } catch (_) {
    return fallback;
  }
}

function cleanStr(val) {
  if (val === null || val === undefined) return "";
  const s = String(val).trim();
  return s.toLowerCase() === "null" ? "" : s;
}

function cleanHttpsUrl(val) {
  const s = cleanStr(val);
  if (!s) return "";
  if (s.startsWith("http://")) return "https://" + s.slice(7);
  if (s.startsWith("https://") || s.startsWith("//")) return s;
  return "";
}

const INFLIGHT_UPSTREAM = new Map();

async function fetchUpstreamPath(relPath, ttlMs = 45000) {
  const cleanRel = (relPath || "").replace(/^\/+/, "");
  if (!cleanRel || cleanRel.toLowerCase() === "null") return null;
  const now = Date.now();
  const cached = UPSTREAM_MEM_CACHE.get(cleanRel);
  if (cached && now < cached.exp) {
    return cached.text;
  }
  if (INFLIGHT_UPSTREAM.has(cleanRel)) {
    return await INFLIGHT_UPSTREAM.get(cleanRel);
  }
  const p = (async () => {
    try {
      const r = await fetch(UPSTREAM_DIRECT + cleanRel, {
        headers: { "User-Agent": "okhttp/4.12.0" },
        cf: { cacheTtl: Math.max(20, Math.floor(ttlMs / 1000)), cacheEverything: true }
      });
      if (!r.ok) return null;
      const text = await r.text();
      if (UPSTREAM_MEM_CACHE.size > 160) {
        const firstKey = UPSTREAM_MEM_CACHE.keys().next().value;
        if (firstKey) UPSTREAM_MEM_CACHE.delete(firstKey);
      }
      UPSTREAM_MEM_CACHE.set(cleanRel, { text, exp: Date.now() + ttlMs });
      return text;
    } finally {
      INFLIGHT_UPSTREAM.delete(cleanRel);
    }
  })();
  INFLIGHT_UPSTREAM.set(cleanRel, p);
  return await p;
}

function cleanDisplayBrand(str) {
  return cleanStr(str)
    .replace(/playz\s*tv\s*apps?/gi, "Live TV")
    .replace(/playz\s*tv/gi, "Live TV")
    .replace(/playztv/gi, "Live TV")
    .replace(/\bplayz\b/gi, "Live")
    .replace(/https?:\/\/t\.me\/\S+/gi, "")
    .replace(/@playz\S*/gi, "")
    .replace(/\s{2,}/g, " ")
    .trim();
}

function stableNumericId(keyStr, baseOffset = 100000, span = 799999999) {
  const s = String(keyStr || "default");
  let hash = 2166136261;
  for (let i = 0; i < s.length; i++) {
    hash ^= s.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  const pos = hash >>> 0;
  return baseOffset + (pos % span);
}

function allocUniqueId(usedSet, preferredId) {
  let candidate = Number(preferredId) || 100000;
  while (usedSet.has(candidate)) candidate++;
  usedSet.add(candidate);
  return candidate;
}

async function sanitizeOutputImageUrl(rawUrl, origin, expMs) {
  const cleaned = cleanHttpsUrl(rawUrl);
  if (!cleaned) return "";
  if (/playz/i.test(cleaned)) {
    const imgTok = await signEdgeToken({ u: "img", url: cleaned, exp: expMs });
    return `${origin}/v1/img?t=${encodeURIComponent(imgTok)}`;
  }
  return cleaned;
}

function parsePipeLinkAndHeaders(rawInput, obj = {}) {
  const raw = cleanStr(rawInput);
  const pipeIdx = raw.indexOf("|");
  let base = (pipeIdx >= 0 ? raw.slice(0, pipeIdx) : raw).trim();
  if (base.endsWith("?")) base = base.slice(0, -1).trim();
  if (base.startsWith("http%3A") || base.startsWith("https%3A")) {
    try {
      base = decodeURIComponent(base).trim().replace(/\?$/, "");
    } catch (_) {}
  }
  const pipeStr = pipeIdx >= 0 ? raw.slice(pipeIdx + 1).trim() : "";
  const headers = {};
  if (pipeStr) {
    for (const seg of pipeStr.split(/[|&]/)) {
      const eq = seg.indexOf("=");
      if (eq <= 0) continue;
      const kRaw = seg.slice(0, eq).trim().toLowerCase();
      const vRaw = seg.slice(eq + 1).trim();
      if (!vRaw) continue;
      if (kRaw === "user-agent" || kRaw === "useragent" || kRaw === "ua") headers["User-Agent"] = vRaw;
      else if (kRaw === "referer" || kRaw === "referrer") headers["Referer"] = vRaw;
      else if (kRaw === "origin") headers["Origin"] = vRaw;
      else if (kRaw === "cookie") headers["Cookie"] = vRaw;
    }
  }
  const uaObj = cleanStr(obj.userAgent || obj.user_agent || obj.ua);
  const refObj = cleanStr(obj.referer || obj.referrer);
  const orgObj = cleanStr(obj.origin);
  const ckObj = cleanStr(obj.cookie);
  if (uaObj && !headers["User-Agent"]) headers["User-Agent"] = uaObj;
  if (refObj && !headers["Referer"]) headers["Referer"] = refObj;
  if (orgObj && !headers["Origin"]) headers["Origin"] = orgObj;
  if (ckObj && !headers["Cookie"]) headers["Cookie"] = ckObj;
  const streamUrl = pipeStr && base ? `${base}|${pipeStr}` : base;
  return { cleanUrl: base, streamUrl, headers };
}

function decodeSpShiftedUrl(rawInput) {
  const trimmed = cleanStr(rawInput);
  if (!trimmed) return "";
  if (trimmed.startsWith("http://") || trimmed.startsWith("https://")) return trimmed;
  try {
    const rev = trimmed.split("").reverse().join("");
    const decoded = new TextDecoder().decode(base64ToBytes(rev));
    const pipeIdx = decoded.indexOf("|");
    if (pipeIdx > 0) {
      const shifted = decoded.slice(0, pipeIdx);
      const shift = parseInt(decoded.slice(pipeIdx + 1).trim(), 10);
      if (!Number.isNaN(shift)) {
        let out = "";
        for (let i = 0; i < shifted.length; i++) {
          out += String.fromCharCode(shifted.charCodeAt(i) - shift);
        }
        out = out.trim();
        if (out.startsWith("http://") || out.startsWith("https://")) return out;
      }
    }
  } catch (_) {}
  return "";
}

function decodePercentStreamUrl(raw) {
  const s = cleanStr(raw);
  if (!s) return "";
  const pipeIdx = s.indexOf("|");
  let base = (pipeIdx >= 0 ? s.slice(0, pipeIdx) : s).trim().replace(/\?$/, "");
  const rest = pipeIdx >= 0 ? s.slice(pipeIdx + 1).trim() : "";
  if (base.startsWith("http%3A") || base.startsWith("https%3A")) {
    try {
      base = decodeURIComponent(base).trim().replace(/\?$/, "");
    } catch (_) {}
  }
  return rest && base ? `${base}|${rest}` : base;
}

function isNonMediaJunkUrl(rawUrl) {
  const clean = cleanStr(rawUrl).split("|")[0].trim().toLowerCase();
  if (!clean || (!clean.startsWith("http://") && !clean.startsWith("https://"))) return true;
  if (
    clean.includes("github.com") ||
    clean.includes("gitlab.com") ||
    clean.includes("npmjs.com") ||
    clean.includes("w3.org") ||
    clean.includes("mozilla.org") ||
    clean.includes("creativecommons.org") ||
    clean.includes("core-js") ||
    clean.includes("cdnjs.") ||
    clean.includes("unpkg.com") ||
    clean.includes("jsdelivr.net") ||
    clean.includes("fonts.googleapis") ||
    clean.includes("t.me/") ||
    clean.includes("telegram.me/") ||
    clean.includes("whatsapp.com") ||
    clean.includes("facebook.com") ||
    clean.includes("twitter.com") ||
    clean.includes("instagram.com")
  ) {
    return true;
  }
  const pathOnly = clean.split("?")[0].split("#")[0];
  if (/\.(?:js|mjs|css|png|jpe?g|gif|webp|svg|ico|woff2?|ttf|eot|pdf|txt|apk|zip|html?|xml|json)$/i.test(pathOnly)) {
    return true;
  }
  return false;
}

function isPlayzPromoUrl(rawUrl) {
  const clean = cleanStr(rawUrl).split("|")[0].trim().toLowerCase();
  if (!clean) return false;
  return (
    clean.includes("playztv.pages.dev/sss/") ||
    clean.includes("/sss/index.m3u8") ||
    clean.includes("playztv.pages.dev/intro") ||
    clean.includes("playztv.pages.dev/promo") ||
    clean.includes("playztv.pages.dev/ad")
  );
}

function isDeadOrPlaceholderUrl(rawUrl) {
  const clean = cleanStr(rawUrl).split("|")[0].trim().toLowerCase();
  if (!clean || (!clean.startsWith("http://") && !clean.startsWith("https://"))) return true;
  if (
    clean === "http://no.link" ||
    clean === "https://no.link" ||
    clean.startsWith("http://no.link/") ||
    clean.startsWith("https://no.link/") ||
    clean === "http://error" ||
    clean === "https://error" ||
    clean.includes("://error.m3u8") ||
    clean.includes("workers.dev/?q=") ||
    isPlayzPromoUrl(clean)
  ) {
    return true;
  }
  return isNonMediaJunkUrl(clean);
}

function isEmbedOrWorkerPage(rawUrl) {
  const clean = cleanStr(rawUrl).split("|")[0].trim().toLowerCase();
  if (!clean.startsWith("http://") && !clean.startsWith("https://")) return false;
  if (clean.includes(".m3u8") || clean.includes(".mpd") || clean.includes(".mp4") || clean.includes(".ts")) {
    return false;
  }
  return (
    clean.includes("workers.dev") ||
    clean.includes("soccerfull.") ||
    clean.includes("/play/") ||
    clean.includes("/embed/") ||
    clean.includes("player.")
  );
}

function parseTokenApiObj(tokenApiRaw) {
  if (!tokenApiRaw) return null;
  if (typeof tokenApiRaw === "object") return tokenApiRaw;
  if (typeof tokenApiRaw === "string") {
    const trimmed = tokenApiRaw.trim();
    if (trimmed.startsWith("{")) return safeJsonParse(trimmed, null);
    if (trimmed.startsWith("http://") || trimmed.startsWith("https://")) return { api: trimmed };
  }
  return null;
}

async function resolveAndFilterPlayzWrapper(rawUrl, budgetObj) {
  const clean = cleanStr(rawUrl).split("|")[0].trim();
  if (!clean) return { blocked: true };
  if (isPlayzPromoUrl(clean)) return { blocked: true };
  const lower = clean.toLowerCase();
  const isWrapperCandidate = lower.includes("playz") || (lower.includes(".pages.dev/") && lower.includes(".m3u8"));
  if (!isWrapperCandidate) return { blocked: false, cleanUrl: clean, forceProxy: false };

  const cacheKey = `wrap:${clean}`;
  const cached = UPSTREAM_MEM_CACHE.get(cacheKey);
  if (cached && Date.now() < cached.exp) return cached.data;
  if (!budgetObj || budgetObj.rem <= 0) {
    return { blocked: false, cleanUrl: clean, forceProxy: lower.includes("playz") };
  }
  budgetObj.rem--;
  try {
    const r = await fetch(clean, {
      headers: { "User-Agent": "Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 Chrome/126.0.0.0 Mobile Safari/537.36" }
    });
    if (!r.ok) {
      const res = { blocked: lower.includes("playz"), cleanUrl: clean, forceProxy: true };
      UPSTREAM_MEM_CACHE.set(cacheKey, { data: res, exp: Date.now() + 20000 });
      return res;
    }
    const text = await r.text();
    if (text.includes("#EXT-X-ENDLIST")) {
      const durs = [...text.matchAll(/#EXTINF:([\d.]+)/g)].map((m) => parseFloat(m[1]) || 0);
      const totalSec = durs.reduce((a, b) => a + b, 0);
      if (totalSec > 0 && totalSec < 45) {
        const res = { blocked: true };
        UPSTREAM_MEM_CACHE.set(cacheKey, { data: res, exp: Date.now() + 60000 });
        return res;
      }
    }
    const streamRefs = text
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter((l) => l && !l.startsWith("#") && /^https?:\/\//i.test(l));
    if (text.includes("#EXT-X-STREAM-INF") && streamRefs.length >= 1) {
      const cleanReal = streamRefs.find((u) => !/playz/i.test(u) && !isDeadOrPlaceholderUrl(u));
      if (cleanReal) {
        const res = { blocked: false, cleanUrl: cleanReal, forceProxy: false };
        UPSTREAM_MEM_CACHE.set(cacheKey, { data: res, exp: Date.now() + 20000 });
        return res;
      }
    }
    const res = { blocked: false, cleanUrl: clean, forceProxy: lower.includes("playz") };
    UPSTREAM_MEM_CACHE.set(cacheKey, { data: res, exp: Date.now() + 20000 });
    return res;
  } catch (_) {
    return { blocked: false, cleanUrl: clean, forceProxy: lower.includes("playz") };
  }
}

async function resolveTokenApiStream(tokenApiRaw, budgetObj) {
  const tObj = parseTokenApiObj(tokenApiRaw);
  if (!tObj) return "";
  const endpoint = cleanStr(tObj.api || tObj.url).split("|")[0].replace(/\?$/, "");
  if (!endpoint.startsWith("http://") && !endpoint.startsWith("https://")) return "";

  const cacheKey = `tok:${endpoint}`;
  const cached = UPSTREAM_MEM_CACHE.get(cacheKey);
  if (cached && Date.now() < cached.exp) return cached.text;
  if (budgetObj.rem <= 0) return "";
  budgetObj.rem--;

  try {
    const originMatch = endpoint.match(/^(https?:\/\/[^/]+)/i);
    const hdrs = {
      "User-Agent": "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Mobile Safari/537.36",
      "Accept": "*/*"
    };
    if (originMatch) {
      hdrs["Referer"] = originMatch[1] + "/";
      hdrs["Origin"] = originMatch[1];
    }
    const r = await fetch(endpoint, { headers: hdrs });
    if (!r.ok) return "";
    const ctype = (r.headers.get("content-type") || "").toLowerCase();
    if (ctype.includes("mpegurl") || ctype.includes("video/") || ctype.includes("dash+xml")) {
      UPSTREAM_MEM_CACHE.set(cacheKey, { text: endpoint, exp: Date.now() + 10000 });
      return endpoint;
    }
    const body = (await r.text()).trim();
    if (!body) return "";
    if (body.startsWith("#EXTM3U")) {
      UPSTREAM_MEM_CACHE.set(cacheKey, { text: endpoint, exp: Date.now() + 10000 });
      return endpoint;
    }
    const ytMatch = body.match(/"hlsManifestUrl"\s*:\s*"(https?:[^"]+?\.m3u8[^"]*)"/i);
    if (ytMatch && ytMatch[1]) {
      const resolved = ytMatch[1].replace(/\\\//g, "/").replace(/\\u0026/g, "&");
      if (!isDeadOrPlaceholderUrl(resolved)) {
        UPSTREAM_MEM_CACHE.set(cacheKey, { text: resolved, exp: Date.now() + 10000 });
        return resolved;
      }
    }
    if (body.startsWith("{")) {
      const j = safeJsonParse(body, {});
      const linkKey = cleanStr(tObj.link_key) || "playback_url";
      const rawPlay = cleanStr(j[linkKey] || j.playback_url || j.url || j.file || j.stream);
      const resolved = String(tObj.type || "").toLowerCase() === "sp"
        ? (decodeSpShiftedUrl(rawPlay) || decodePercentStreamUrl(rawPlay))
        : decodePercentStreamUrl(rawPlay);
      if (!isDeadOrPlaceholderUrl(resolved)) {
        UPSTREAM_MEM_CACHE.set(cacheKey, { text: resolved, exp: Date.now() + 10000 });
        return resolved;
      }
    }
    const clappr = body.match(/return\s*\(\s*\[([^\]]+)\]\s*\)\.join\s*\(\s*["']{2}\s*\)/i);
    if (clappr && clappr[1]) {
      const joined = decodePercentStreamUrl(clappr[1].replace(/["',\s\\]/g, "").replace(/\\\//g, "/"));
      if (!isDeadOrPlaceholderUrl(joined)) {
        UPSTREAM_MEM_CACHE.set(cacheKey, { text: joined, exp: Date.now() + 10000 });
        return joined;
      }
    }
    const unesc = body.replace(/\\\//g, "/");
    // 1. Prioritize explicit .m3u8 / .mpd / .mp4 media URLs before JS variable names (prevents matching core-js / github URLs!)
    for (const m of unesc.matchAll(/(https?:\/\/[^\s"'<>\\]+\.(?:m3u8|mp4|mpd)(?:\?[^\s"'<>\\]*)?)/gi)) {
      const cand = decodePercentStreamUrl((m[1] || "").trim());
      if (!isDeadOrPlaceholderUrl(cand)) {
        UPSTREAM_MEM_CACHE.set(cacheKey, { text: cand, exp: Date.now() + 10000 });
        return cand;
      }
    }
    // 2. Fallback to strict stream-specific JS property names (never bare source/src which matches JS polyfill banners)
    for (const m of unesc.matchAll(/(?:m3u8Url|videoUrl|streamUrl|hlsUrl|playback_url|stream_url)\s*[:=]\s*["'](https?:\/\/[^"'\s<>\\]+)["']/gi)) {
      const cand = decodePercentStreamUrl((m[1] || "").trim());
      if (!isDeadOrPlaceholderUrl(cand)) {
        UPSTREAM_MEM_CACHE.set(cacheKey, { text: cand, exp: Date.now() + 10000 });
        return cand;
      }
    }
  } catch (_) {}
  return "";
}

// Initial Seed Clients (stored & updated dynamically in CLIENTS_KV once KV is bound)
const BUILTIN_CLIENTS = {
  ATV: {
    isApiClientLicense: true,
    username: "ATV",
    clientName: "ATV",
    clientAppTitle: "ATV Sports",
    allowedPackage: "*",
    accessMode: "NORMAL",
    planName: "30 Days Plan",
    pricePaid: 0,
    status: "SUSPENDED",
    includeHighlights: true,
    includeChannels: true,
    createdAtEpochMs: Date.UTC(2026, 10, 14, 5, 37, 0),
    expiresAtEpochMs: Date.UTC(2026, 11, 14, 5, 37, 0)
  },
  TRIAL1: {
    isApiClientLicense: true,
    username: "TRIAL1",
    clientName: "Trial Client 1",
    clientAppTitle: "PlayLive 1-Match Trial",
    allowedPackage: "*",
    accessMode: "NORMAL",
    planName: "24 Hours Single-Match Trial",
    pricePaid: 0,
    status: "ACTIVE",
    matchFilter: "brazil",
    maxEvents: 1,
    includeHighlights: false,
    includeChannels: false,
    createdAtEpochMs: Date.UTC(2026, 10, 14, 10, 15, 0),
    expiresAtEpochMs: Date.UTC(2026, 10, 15, 10, 15, 0)
  },
  CRICKET1: {
    isApiClientLicense: true,
    username: "CRICKET1",
    clientName: "Cricket Trial Client",
    clientAppTitle: "PlayLive Cricket Trial",
    allowedPackage: "*",
    accessMode: "NORMAL",
    planName: "24 Hours Cricket 1-Match Trial",
    pricePaid: 0,
    status: "ACTIVE",
    matchFilter: "pakistan india",
    maxEvents: 1,
    includeHighlights: false,
    includeChannels: false,
    createdAtEpochMs: Date.UTC(2026, 10, 14, 10, 27, 0),
    expiresAtEpochMs: Date.UTC(2026, 10, 15, 10, 27, 0)
  }
};

function sanitizeUsername(raw) {
  return (raw || "").trim().replace(/[^a-zA-Z0-9_-]/g, "").toUpperCase();
}

let REG_MEM_CACHE = { data: null, exp: 0 };

async function loadKvRegistry(env, forceFresh = false) {
  if (!env || !env.CLIENTS_KV) return null;
  if (!forceFresh && REG_MEM_CACHE.data && Date.now() < REG_MEM_CACHE.exp) {
    return REG_MEM_CACHE.data;
  }
  const raw = await env.CLIENTS_KV.get(KV_CLIENTS_KEY);
  if (raw) {
    try {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
        REG_MEM_CACHE = { data: parsed, exp: Date.now() + 8000 };
        return parsed;
      }
    } catch (_) {}
  }
  const seeded = JSON.parse(JSON.stringify(BUILTIN_CLIENTS));
  await env.CLIENTS_KV.put(KV_CLIENTS_KEY, JSON.stringify(seeded));
  REG_MEM_CACHE = { data: seeded, exp: Date.now() + 8000 };
  return seeded;
}

async function saveKvRegistry(env, registry) {
  if (!env || !env.CLIENTS_KV) return false;
  await env.CLIENTS_KV.put(KV_CLIENTS_KEY, JSON.stringify(registry));
  REG_MEM_CACHE = { data: registry, exp: Date.now() + 8000 };
  return true;
}

async function loadAppCloudCatalog(env) {
  if (!env || !env.CLIENTS_KV) return {};
  try {
    const raw = await env.CLIENTS_KV.get(KV_CLOUD_CATALOG_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed : {};
  } catch (_) {
    return {};
  }
}

async function saveAppCloudCatalog(env, catalogMap) {
  if (!env || !env.CLIENTS_KV) return false;
  await env.CLIENTS_KV.put(KV_CLOUD_CATALOG_KEY, JSON.stringify(catalogMap));
  return true;
}

function isAuthorizedAdminRequest(request, url, env) {
  const adminId = String((env && env.TELEGRAM_ADMIN_ID) || "5970208104").trim();
  const customSecret = String((env && env.ADMIN_SECRET) || "").trim();
  const qSecret = (url.searchParams.get("admin") || url.searchParams.get("secret") || "").trim();
  const hdrSecret = (request.headers.get("X-Admin-Secret") || "").trim();
  const cookieHeader = request.headers.get("Cookie") || "";
  const hasAdminCookie = cookieHeader.split(";").some((p) => p.trim() === `plv_admin=${adminId}`);
  const matchesSecret = (val) => Boolean(val) && (val === adminId || (customSecret && val === customSecret));
  return hasAdminCookie || matchesSecret(qSecret) || matchesSecret(hdrSecret);
}

function getCookieValue(request, cookieName) {
  const cookieHeader = request.headers.get("Cookie") || "";
  const prefix = `${cookieName}=`;
  for (const part of cookieHeader.split(";")) {
    const trimmed = part.trim();
    if (trimmed.startsWith(prefix)) {
      return trimmed.slice(prefix.length).trim();
    }
  }
  return "";
}

async function isAuthorizedAdminRequestAsync(request, url, env) {
  if (isAuthorizedAdminRequest(request, url, env)) {
    return { authorized: true, mode: "secret" };
  }
  const sessionToken =
    (request.headers.get("X-Admin-Session") || "").trim() ||
    getCookieValue(request, "plv_session");
  if (sessionToken) {
    const verified = await verifyEdgeToken(sessionToken);
    if (verified && verified.role === "admin") {
      return { authorized: true, mode: "otp_session" };
    }
  }
  return { authorized: false, mode: "none" };
}

function validateLicenseRecord(license, reqPackage) {
  if (!license || license.deleted || license.status === "SUSPENDED") {
    return { valid: false, code: 403, error: "API License Suspended by Admin. Please contact support to reactivate." };
  }
  if (license.expiresAtEpochMs && Date.now() > license.expiresAtEpochMs) {
    return { valid: false, code: 403, error: "API Subscription Expired. Please renew your plan." };
  }
  if (license.allowedPackage && license.allowedPackage !== "*" && reqPackage && license.allowedPackage !== reqPackage) {
    return { valid: false, code: 403, error: `API Key is locked to package '${license.allowedPackage}'.` };
  }
  return { valid: true, license };
}

async function verifyClientLicense(env, apiKey, username, reqPackage) {
  if (!apiKey && !username) {
    return { valid: false, code: 401, error: "Missing 'username' or 'api_key' parameter." };
  }

  // 1. Check Cloudflare KV (Instant Telegram Bot Control!)
  if (env && env.CLIENTS_KV) {
    const reg = await loadKvRegistry(env);
    if (reg) {
      const uname = sanitizeUsername(username);
      if (uname && reg[uname]) {
        return validateLicenseRecord(reg[uname], reqPackage);
      }
      if (apiKey) {
        const found = Object.values(reg).find((c) => c.apiKey === apiKey);
        if (found) return validateLicenseRecord(found, reqPackage);
      }
    }
  }

  // 2. Check Firestore (Admin Panel sync fallback)
  const baseDocUrl = `https://firestore.googleapis.com/v1/projects/${FIRESTORE_PROJECT_ID}/databases/${FIRESTORE_DB_ID}/documents/cloud_items`;
  const candidateIds = [];
  if (apiKey && apiKey.startsWith("plv_live_")) {
    candidateIds.push("api_client_" + apiKey.replace(/[^a-zA-Z0-9_-]/g, "_"));
  }
  if (username) {
    const cleanU = username.replace(/[^a-zA-Z0-9_-]/g, "_");
    candidateIds.push("api_client_user_" + cleanU.toUpperCase());
    candidateIds.push("api_client_user_" + cleanU);
  }
  for (const docId of candidateIds) {
    try {
      const resp = await fetch(`${baseDocUrl}/${docId}`);
      if (resp.ok) {
        const doc = await resp.json();
        const payloadStr = doc?.fields?.payloadJson?.stringValue || "{}";
        const license = JSON.parse(payloadStr);
        return validateLicenseRecord(license, reqPackage);
      }
    } catch (_) {}
  }

  // 3. Built-in fallback if KV is not yet bound
  if (username) {
    const upper = sanitizeUsername(username);
    if (BUILTIN_CLIENTS[upper]) {
      return validateLicenseRecord(BUILTIN_CLIENTS[upper], reqPackage);
    }
  }

  return { valid: false, code: 403, error: "User / API Key not found or expired." };
}

function parseUtcEpoch(dateStr, timeStr) {
  try {
    const [dd, mm, yyyy] = (dateStr || "").split("/").map(Number);
    const [hh, min, ss] = (timeStr || "00:00:00").split(":").map(Number);
    return Date.UTC(yyyy, (mm || 1) - 1, dd || 1, hh || 0, min || 0, ss || 0);
  } catch (_) {
    return 0;
  }
}

function fmtUtc(ms) {
  if (!ms) return "";
  const d = new Date(ms);
  const p = (n) => String(n).padStart(2, "0");
  return `${d.getUTCFullYear()}/${p(d.getUTCMonth() + 1)}/${p(d.getUTCDate())} ${p(d.getUTCHours())}:${p(d.getUTCMinutes())}:${p(d.getUTCSeconds())} +0000`;
}

const CREX_ADMIN_TEAM_NAMES = {
  O: "India", P: "South Africa", Q: "Australia", R: "New Zealand", S: "England",
  T: "Sri Lanka", U: "Pakistan", V: "West Indies", VO: "West Indies", VL: "England",
  VN: "South Africa", VK: "Australia", W: "Bangladesh", X: "Zimbabwe", Y: "Afghanistan",
  Z: "Ireland", N: "UAE", "11": "UAE", "12": "Netherlands", "15": "Oman",
  "16": "India Women", "19": "Nepal", "1H": "New Zealand Women", "1I": "Australia Women",
  "1J": "England Women", "1K": "South Africa Women", "1L": "West Indies Women",
  "1M": "Pakistan Women", "1N": "Sri Lanka Women", "1O": "Bangladesh Women",
  "6I": "Zimbabwe Women", "6V": "Kenya", "6W": "Scotland", "6X": "Namibia",
  "70": "Canada", "71": "USA", "73": "Hong Kong", "74": "Malaysia", "75": "Singapore",
  "8X": "Papua New Guinea"
};

const CREX_TEAM_FLAG_ISO = {
  "india": "in", "south africa": "za", "australia": "au", "new zealand": "nz",
  "england": "gb-eng", "sri lanka": "lk", "pakistan": "pk", "bangladesh": "bd",
  "zimbabwe": "zw", "afghanistan": "af", "ireland": "ie", "uae": "ae",
  "netherlands": "nl", "oman": "om", "nepal": "np", "scotland": "gb-sct",
  "namibia": "na", "usa": "us", "canada": "ca", "kenya": "ke"
};

function getCrexFlagUrl(teamName) {
  const base = String(teamName || "").toLowerCase().replace(/\s+women$/i, "").trim();
  const iso = CREX_TEAM_FLAG_ISO[base];
  return iso ? `https://flagcdn.com/w80/${iso}.png` : "";
}

function fmtDhakaParts(epochMs) {
  if (!epochMs || epochMs <= 0) return { timeText: "Live Now", dateText: "" };
  try {
    const d = new Date(epochMs);
    const timeText = d.toLocaleTimeString("en-US", { timeZone: "Asia/Dhaka", hour: "2-digit", minute: "2-digit", hour12: true });
    const dateText = new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Dhaka", day: "2-digit", month: "2-digit", year: "numeric" }).format(d);
    return { timeText, dateText };
  } catch (_) {
    return { timeText: "Live Now", dateText: "" };
  }
}

async function fetchJsonWithTimeout(url, opts = {}, timeoutMs = 4500) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const resp = await fetch(url, { ...opts, signal: ctrl.signal });
    if (!resp.ok) return null;
    return await resp.json();
  } catch (_) {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

async function fetchAdminCrexAndEspnMatches() {
  const espnLeagues = [
    { id: "uefa.champions", name: "UEFA Champions League" },
    { id: "eng.1", name: "English Premier League" },
    { id: "esp.1", name: "LALIGA" },
    { id: "ita.1", name: "Serie A" },
    { id: "ger.1", name: "Bundesliga" },
    { id: "fra.1", name: "Ligue 1" },
    { id: "uefa.europa", name: "UEFA Europa League" },
    { id: "fifa.worldq.uefa", name: "WC Qualifiers UEFA" },
    { id: "fifa.worldq.conmebol", name: "WC Qualifiers CONMEBOL" },
    { id: "fifa.worldq.afc", name: "WC Qualifiers AFC" },
    { id: "fifa.friendly", name: "International Friendly" }
  ];

  const [crexLiveJson, crexSchedJson, ...espnJsons] = await Promise.all([
    fetchJsonWithTimeout("https://api.goscorer.com/api/v3/getLiveMatches", { headers: { Accept: "application/json" } }),
    fetchJsonWithTimeout("https://oc.crickapi.com/oc/getHomeUpcomingMatchesCE", {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify({ type: 1 })
    }),
    ...espnLeagues.map((lg) =>
      fetchJsonWithTimeout(`https://site.api.espn.com/apis/site/v2/sports/soccer/${lg.id}/scoreboard`, { headers: { Accept: "application/json" } })
        .then((j) => ({ lg, j }))
    )
  ]);

  const out = [];
  const seenIds = new Set();

  // 1. CREX Live Matches (dict keyed by matchId, e.g. "10M9" for BAN vs SA Test)
  if (crexLiveJson && typeof crexLiveJson === "object" && !Array.isArray(crexLiveJson)) {
    const nowMs = Date.now();
    for (const [matchKey, obj] of Object.entries(crexLiveJson)) {
      if (!obj || typeof obj !== "object") continue;
      const t1Key = cleanStr(obj.b).replace(/^\^/, "");
      const t2Key = cleanStr(obj.c).replace(/^\^/, "");
      const t1Name = CREX_ADMIN_TEAM_NAMES[t1Key];
      const t2Name = CREX_ADMIN_TEAM_NAMES[t2Key];
      if (!t1Name || !t2Name) continue; // Only known senior international teams matching APK filter

      const ifs = cleanStr(obj.ifs).toUpperCase();
      const resText = cleanStr(obj.res);
      const finishTime = Number(obj.finishTime || 0);
      const dCode = Number(obj.d ?? -1);
      const hasScore = Boolean(cleanStr(obj.j) || cleanStr(obj.k) || cleanStr(obj.l) || cleanStr(obj.m));
      const isCompleted = finishTime > 0 || ifs === "C" || ifs === "F" || /\bwon\b|abandoned|no result|drawn|tied/i.test(resText);
      const startMs = Number(obj.ti || obj.fdst || 0);
      const isNotStarted = !isCompleted && (ifs === "NS" || (dCode === 1 && !hasScore) || (!hasScore && startMs > nowMs));
      const status = isCompleted ? "FINISHED" : (isNotStarted ? "UPCOMING" : "LIVE");

      const format = cleanStr(obj.fo) || "Cricket";
      const board = cleanStr(obj.cb) || "ICC";
      const { timeText, dateText } = fmtDhakaParts(startMs || nowMs);
      seenIds.add(matchKey);
      out.push({
        id: matchKey,
        sport: "CRICKET",
        categoryLabel: "Cricket",
        tournament: `${board} • ${format} Series`,
        eventLogo: "",
        team1Name: t1Name,
        team2Name: t2Name,
        team1FlagUrl: getCrexFlagUrl(t1Name),
        team2FlagUrl: getCrexFlagUrl(t2Name),
        status,
        timeText: resText || timeText,
        dateText,
        matchTime: `${timeText}${dateText ? " | " + dateText : ""}`,
        epochMs: startMs || nowMs,
        provider: "CREX",
        streams: []
      });
    }
  }

  // 2. CREX Upcoming Matches
  if (Array.isArray(crexSchedJson)) {
    const fmtLabelMap = { 1: "ODI", 2: "T20I", 3: "Test", 4: "T10" };
    for (const dayBucket of crexSchedJson.slice(0, 3)) {
      for (const m of dayBucket?.m || []) {
        const t1Key = cleanStr(m.t1f).replace(/^\^/, "");
        const t2Key = cleanStr(m.t2f).replace(/^\^/, "");
        const t1Name = CREX_ADMIN_TEAM_NAMES[t1Key];
        const t2Name = CREX_ADMIN_TEAM_NAMES[t2Key];
        if (!t1Name || !t2Name) continue;
        const mId = cleanStr(m.mf || m.id);
        if (!mId || seenIds.has(mId)) continue;
        seenIds.add(mId);
        const startMs = Number(m.t || 0);
        const fmt = fmtLabelMap[Number(m.ft)] || "Cricket";
        const { timeText, dateText } = fmtDhakaParts(startMs);
        out.push({
          id: mId,
          sport: "CRICKET",
          categoryLabel: "Cricket",
          tournament: `INTERNATIONAL • ${fmt}`,
          eventLogo: "",
          team1Name: t1Name,
          team2Name: t2Name,
          team1FlagUrl: getCrexFlagUrl(t1Name),
          team2FlagUrl: getCrexFlagUrl(t2Name),
          status: startMs > 0 && startMs <= Date.now() ? "LIVE" : "UPCOMING",
          timeText,
          dateText,
          matchTime: `${timeText}${dateText ? " | " + dateText : ""}`,
          epochMs: startMs || Date.now(),
          provider: "CREX",
          streams: []
        });
      }
    }
  }

  // 3. ESPN Top Football Scoreboards
  for (const { lg, j } of espnJsons) {
    for (const ev of j?.events || []) {
      const comp = Array.isArray(ev.competitions) ? ev.competitions[0] : null;
      const comps = Array.isArray(comp?.competitors) ? comp.competitors : [];
      const home = comps.find((c) => c.homeAway === "home") || comps[0];
      const away = comps.find((c) => c.homeAway === "away") || comps[1];
      const t1 = cleanStr(home?.team?.shortDisplayName || home?.team?.displayName);
      const t2 = cleanStr(away?.team?.shortDisplayName || away?.team?.displayName);
      if (!t1 || !t2 || !ev.id) continue;
      const mId = `espn-${ev.id}`;
      if (seenIds.has(mId)) continue;
      seenIds.add(mId);
      const st = cleanStr(comp?.status?.type?.state || ev?.status?.type?.state).toLowerCase();
      const status = st === "in" ? "LIVE" : (st === "post" ? "FINISHED" : "UPCOMING");
      const epochMs = Date.parse(ev.date || "") || Date.now();
      const { timeText, dateText } = fmtDhakaParts(epochMs);
      out.push({
        id: mId,
        sport: "FOOTBALL",
        categoryLabel: "Football",
        tournament: `FOOTBALL | ${lg.name.toUpperCase()}`,
        eventLogo: cleanStr(j?.leagues?.[0]?.logos?.[0]?.href || home?.team?.logo),
        team1Name: t1,
        team2Name: t2,
        team1FlagUrl: cleanStr(home?.team?.logo),
        team2FlagUrl: cleanStr(away?.team?.logo),
        status,
        timeText,
        dateText,
        matchTime: `${timeText}${dateText ? " | " + dateText : ""}`,
        epochMs,
        provider: "ESPN",
        streams: []
      });
    }
  }

  return out;
}

// ============================================================================
// TELEGRAM BOT ADMIN ENGINE
// ============================================================================
async function tgApi(env, method, body) {
  const token = (env.TELEGRAM_BOT_TOKEN || "").trim();
  if (!token) return { ok: false, description: "TELEGRAM_BOT_TOKEN not configured" };
  try {
    const r = await fetch(`https://api.telegram.org/bot${token}/${method}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body || {})
    });
    const rawText = await r.text();
    let parsed = null;
    try {
      parsed = JSON.parse(rawText);
    } catch (_) {
      parsed = { ok: false, status: r.status, description: rawText.slice(0, 200) };
    }
    if (!parsed.ok && method === "sendMessage" && body && body.parse_mode) {
      const plainBody = { ...body };
      delete plainBody.parse_mode;
      const retry = await fetch(`https://api.telegram.org/bot${token}/${method}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(plainBody)
      });
      const retryJson = await retry.json().catch(() => parsed);
      if (retryJson && retryJson.ok) return retryJson;
    }
    if (!parsed.ok) {
      console.error("tgApi error:", method, parsed.description || r.status);
    }
    return parsed;
  } catch (err) {
    console.error("tgApi fetch failed:", method, err && err.message ? err.message : String(err));
    return { ok: false, description: err && err.message ? err.message : "Telegram API request failed" };
  }
}

function escapeHtml(s) {
  return String(s || "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

const KV_TG_PENDING_KEY = "playlive_tg_pending_v1";

async function setTgPending(env, pendingObj) {
  if (!env || !env.CLIENTS_KV) return;
  if (!pendingObj) {
    try {
      const existing = await env.CLIENTS_KV.get(KV_TG_PENDING_KEY);
      if (!existing) return;
      await env.CLIENTS_KV.delete(KV_TG_PENDING_KEY);
    } catch (_) {}
  } else {
    await env.CLIENTS_KV.put(KV_TG_PENDING_KEY, JSON.stringify({ ...pendingObj, at: Date.now() }));
  }
}

async function getTgPending(env) {
  if (!env || !env.CLIENTS_KV) return null;
  const raw = await env.CLIENTS_KV.get(KV_TG_PENDING_KEY);
  const parsed = safeJsonParse(raw, null);
  if (!parsed || Date.now() - (parsed.at || 0) > 600000) return null;
  return parsed;
}

function resolveEffectiveAccessMode(c) {
  const raw = String((c && c.accessMode) || "NORMAL").toUpperCase();
  if (raw === "MASKED_PROXY") return "MASKED_PROXY";
  if (raw === "SEALED" && c && c.explicitAccessMode === true) return "SEALED";
  return "NORMAL";
}

function formatClientSummaryLine(c, nowMs) {
  const isSusp = c.status === "SUSPENDED";
  const isUnlim = !c.expiresAtEpochMs;
  const isExp = !isUnlim && nowMs > c.expiresAtEpochMs;
  const icon = isSusp ? "🔴" : isExp ? "🟡" : isUnlim ? "♾️" : "🟢";
  const remMs = isUnlim ? 0 : Math.max(0, c.expiresAtEpochMs - nowMs);
  const remDays = isUnlim ? 9999 : Math.ceil(remMs / 86400000);
  const remHours = isUnlim ? 9999 : Math.ceil(remMs / 3600000);
  const remTxt = isSusp ? "OFF" : isUnlim ? "Unlimited" : isExp ? "Expired" : (remHours <= 48 ? `${remHours}h left` : `${remDays}d left`);
  const priceTxt = c.pricePaid ? ` • ৳${c.pricePaid}` : "";
  const filterTxt = c.matchFilter ? ` 🎯[${c.matchFilter}]` : "";
  const mode = resolveEffectiveAccessMode(c);
  const secBadge = mode === "MASKED_PROXY" ? " 🛡️[PROXY]" : mode === "SEALED" ? " 🔒[SEALED]" : "";
  return `${icon} <code>${escapeHtml(c.username)}</code> — ${escapeHtml(c.planName || "Plan")} (${remTxt})${priceTxt}${secBadge}${escapeHtml(filterTxt)}`;
}

function buildClientForwardMessage(origin, c) {
  const base = origin.replace(/\/+$/, "");
  const u = c.username;
  const expStr = c.expiresAtEpochMs ? new Date(c.expiresAtEpochMs).toISOString().slice(0, 10) : "♾️ Unlimited (Lifetime)";
  const mode = resolveEffectiveAccessMode(c);
  const modeLabel = mode === "MASKED_PROXY"
    ? "🛡️ MASKED PROXY (CDN/Key Hidden + Anti-Browser)"
    : mode === "SEALED"
    ? "🔒 SEALED PLV2 (Encrypted App-Only)"
    : "🟢 NORMAL JSON (All Apps, Websites & Players)";
  return [
    `✅ <b>Your Live Sports API is Ready!</b>`,
    ``,
    `🔑 <b>Username:</b> <code>${escapeHtml(u)}</code>`,
    `📦 <b>Plan:</b> ${escapeHtml(c.planName || "30 Days Plan")}`,
    `⚡ <b>Mode:</b> ${modeLabel}`,
    `📅 <b>Valid Until:</b> ${expStr}`,
    `🟢 <b>Status:</b> ${c.status === "SUSPENDED" ? "🔴 OFF (Suspended)" : "🟢 ACTIVE"}`,
    c.matchFilter ? `🎯 <b>Match Only:</b> ${escapeHtml(c.matchFilter)}` : ``,
    ``,
    `🌐 <b>API Link (Copy & Paste):</b>`,
    `<code>${base}/api/v1/user.json?username=${escapeHtml(u)}</code>`,
    ``,
    `📱 <b>Alt Endpoint:</b>`,
    `<code>${base}/api/v1/user?username=${escapeHtml(u)}</code>`
  ].filter(Boolean).join("\n");
}

function adminMainKeyboard() {
  return {
    inline_keyboard: [
      [
        { text: "📋 সব ক্লায়েন্ট (ON/OFF)", callback_data: "cmd:list:0" },
        { text: "📊 আয় ও হিসাব", callback_data: "cmd:stats" }
      ],
      [
        { text: "➕ নতুন ৩০ দিন", callback_data: "cmd:ask_new30" },
        { text: "♾️ নতুন আনলিমিটেড", callback_data: "cmd:ask_unlim" }
      ],
      [
        { text: "🎁 ২৪ঘণ্টা ট্রায়াল", callback_data: "cmd:ask_trial" },
        { text: "⚡ কমান্ড গাইড", callback_data: "cmd:help_new" }
      ]
    ]
  };
}

function clientActionKeyboard(c) {
  const u = c.username;
  const isSusp = c.status === "SUSPENDED";
  const curMode = resolveEffectiveAccessMode(c);
  const modeRow = curMode === "NORMAL"
    ? [
        { text: "🔒 SEALED", callback_data: `seal:${u}` },
        { text: "🛡️ PROXY", callback_data: `proxy:${u}` }
      ]
    : [
        { text: "🟢 NORMAL (সহজ)", callback_data: `normal:${u}` },
        { text: curMode === "SEALED" ? "🛡️ PROXY" : "🔒 SEALED", callback_data: `${curMode === "SEALED" ? "proxy" : "seal"}:${u}` }
      ];
  return {
    inline_keyboard: [
      [
        { text: isSusp ? "▶ চালু করুন (ON)" : "⛔ বন্ধ করুন (OFF)", callback_data: `${isSusp ? "on" : "off"}:${u}` },
        { text: "♾️ আনলিমিটেড করুন", callback_data: `unlim:${u}` }
      ],
      modeRow,
      [
        { text: "🔄 +৩০ দিন", callback_data: `renew30:${u}` },
        { text: "📅 +৭ দিন", callback_data: `renew7:${u}` }
      ],
      [
        { text: "🔓 ফুল প্যাক (সব ম্যাচ)", callback_data: `full:${u}` },
        { text: "🎁 ২৪ঘণ্টা ট্রায়াল", callback_data: `trial24:${u}` }
      ],
      [
        { text: "📦 কপি করার লিংক", callback_data: `msg:${u}` },
        { text: "🗑 ডিলিট", callback_data: `del:${u}` }
      ],
      [
        { text: "⬅️ সব ক্লায়েন্ট লিস্ট", callback_data: "cmd:list:0" },
        { text: "🏠 মেইন মেনু", callback_data: "cmd:menu" }
      ]
    ]
  };
}

function buildListKeyboard(list, page = 0) {
  const pageSize = 8;
  const totalPages = Math.max(1, Math.ceil(list.length / pageSize));
  const safePage = Math.max(0, Math.min(page, totalPages - 1));
  const slice = list.slice(safePage * pageSize, (safePage + 1) * pageSize);
  const rows = slice.map((c) => {
    const icon = c.status === "SUSPENDED" ? "🔴" : !c.expiresAtEpochMs ? "♾️" : "🟢";
    return [
      { text: `${icon} ${c.username}`, callback_data: `info:${c.username}` },
      { text: c.status === "SUSPENDED" ? "▶ ON" : "⛔ OFF", callback_data: `${c.status === "SUSPENDED" ? "on" : "off"}:${c.username}` },
      { text: "♾️", callback_data: `unlim:${c.username}` },
      { text: "+30d", callback_data: `renew30:${c.username}` }
    ];
  });
  const navRow = [];
  if (safePage > 0) navRow.push({ text: "⬅️ আগের", callback_data: `cmd:list:${safePage - 1}` });
  navRow.push({ text: "➕ ৩০ দিন", callback_data: "cmd:ask_new30" });
  navRow.push({ text: "♾️ আনলিমিটেড", callback_data: "cmd:ask_unlim" });
  if (safePage + 1 < totalPages) navRow.push({ text: "পরের ➡️", callback_data: `cmd:list:${safePage + 1}` });
  rows.push(navRow);
  rows.push([{ text: "🏠 মেইন মেনু", callback_data: "cmd:menu" }]);
  return { inline_keyboard: rows, safePage, totalPages };
}

function createClientRecord(uname, days, pricePaid, filter = "", isTrial = false, accessMode = "NORMAL") {
  const nowMs = Date.now();
  const isUnlimited = (days === 0 || days === null);
  const randBytes = crypto.getRandomValues(new Uint8Array(10));
  const apiKey = "plv_live_" + Array.from(randBytes).map((b) => b.toString(16).padStart(2, "0")).join("");
  const normMode = accessMode === "MASKED_PROXY" ? "MASKED_PROXY" : accessMode === "SEALED" ? "SEALED" : "NORMAL";
  return {
    isApiClientLicense: true,
    apiKey,
    username: uname,
    clientName: uname,
    clientAppTitle: isTrial ? `${uname} Trial` : `${uname} Sports`,
    allowedPackage: "*",
    accessMode: normMode,
    explicitAccessMode: normMode !== "NORMAL",
    planName: isUnlimited
      ? "Unlimited Plan (Lifetime)"
      : isTrial
      ? (filter ? "24 Hours Single-Match Trial" : "24 Hours Trial")
      : `${days} Days Plan`,
    pricePaid: Math.max(0, Number(pricePaid) || 0),
    status: "ACTIVE",
    matchFilter: filter || "",
    maxEvents: filter ? 1 : 0,
    includeHighlights: !filter,
    includeChannels: !filter,
    createdAtEpochMs: nowMs,
    expiresAtEpochMs: isUnlimited ? null : nowMs + days * 86400000
  };
}

function generateAutoUsername(prefix, reg) {
  for (let i = 1; i <= 999; i++) {
    const candidate = `${prefix}${i}`;
    if (!reg[candidate]) return candidate;
  }
  return `${prefix}${Date.now().toString().slice(-4)}`;
}

async function handleTelegramUpdate(update, env, origin) {
  const adminId = String(env.TELEGRAM_ADMIN_ID || "5970208104").trim();

  if (update.callback_query) {
    const cb = update.callback_query;
    const fromId = String(cb.from?.id || "");
    const chatId = String(cb.message?.chat?.id || "");
    if (fromId !== adminId && chatId !== adminId) {
      await tgApi(env, "answerCallbackQuery", { callback_query_id: cb.id, text: "Unauthorized", show_alert: true });
      return;
    }

    const data = cb.data || "";
    await tgApi(env, "answerCallbackQuery", { callback_query_id: cb.id });

    if (!env.CLIENTS_KV) {
      await tgApi(env, "sendMessage", {
        chat_id: chatId,
        text: "⚠️ Cloudflare-এ <b>CLIENTS_KV</b> bind করা হয়নি। Cloudflare Dashboard → masfi-tanha → Settings → Bindings → Add → KV Namespace → Variable name: <code>CLIENTS_KV</code> দিন।",
        parse_mode: "HTML"
      });
      return;
    }

    const reg = await loadKvRegistry(env, true);
    const nowMs = Date.now();

    if (data === "cmd:menu") {
      await setTgPending(env, null);
      const list = Object.values(reg);
      const activeCount = list.filter((c) => c.status === "ACTIVE" && (!c.expiresAtEpochMs || nowMs <= c.expiresAtEpochMs)).length;
      const totalRev = list.reduce((s, c) => s + (Number(c.pricePaid) || 0), 0);
      await tgApi(env, "sendMessage", {
        chat_id: chatId,
        text: `⚡ <b>PlayLive Admin Control Panel</b>\n🟢 চালু: <b>${activeCount}</b> / মোট <b>${list.length}</b> জন • 💰 মোট বিক্রি: <b>৳${totalRev}</b>\n\nনিচের যেকোনো বাটনে চাপ দাও:`,
        parse_mode: "HTML",
        reply_markup: adminMainKeyboard()
      });
      return;
    }

    if (data === "cmd:cancel") {
      await setTgPending(env, null);
      await tgApi(env, "sendMessage", {
        chat_id: chatId,
        text: "❌ বাতিল করা হয়েছে।",
        parse_mode: "HTML",
        reply_markup: adminMainKeyboard()
      });
      return;
    }

    if (data === "cmd:ask_new30") {
      await setTgPending(env, { mode: "new30" });
      await tgApi(env, "sendMessage", {
        chat_id: chatId,
        text: [
          `➕ <b>নতুন ৩০ দিনের ক্লায়েন্ট তৈরি</b>`,
          ``,
          `কাস্টমারের <b>নাম</b> (আর চাইলে <b>টাকা</b>) লিখে পাঠাও:`,
          `যেমন: <code>RAHIM 1200</code> অথবা শুধু <code>RAHIM</code>`,
          ``,
          `অথবা ১ ক্লিকে অটো নাম দিয়ে বানাতে নিচের বাটনে চাপ দাও:`
        ].join("\n"),
        parse_mode: "HTML",
        reply_markup: {
          inline_keyboard: [
            [{ text: "⚡ ১-ক্লিকে অটো ৩০ দিন বানাও", callback_data: "quick:new30" }],
            [{ text: "❌ বাতিল", callback_data: "cmd:cancel" }]
          ]
        }
      });
      return;
    }

    if (data === "cmd:ask_unlim") {
      await setTgPending(env, { mode: "unlim" });
      await tgApi(env, "sendMessage", {
        chat_id: chatId,
        text: [
          `♾️ <b>নতুন আনলিমিটেড (Lifetime) ক্লায়েন্ট তৈরি</b>`,
          ``,
          `কাস্টমারের <b>নাম</b> (আর চাইলে <b>টাকা</b>) লিখে পাঠাও:`,
          `যেমন: <code>VIP1 5000</code> অথবা শুধু <code>VIP1</code>`,
          ``,
          `অথবা ১ ক্লিকে অটো বানাতে নিচের বাটনে চাপ দাও:`
        ].join("\n"),
        parse_mode: "HTML",
        reply_markup: {
          inline_keyboard: [
            [{ text: "♾️ ১-ক্লিকে অটো আনলিমিটেড বানাও", callback_data: "quick:unlim" }],
            [{ text: "❌ বাতিল", callback_data: "cmd:cancel" }]
          ]
        }
      });
      return;
    }

    if (data === "cmd:ask_trial") {
      await setTgPending(env, { mode: "trial" });
      await tgApi(env, "sendMessage", {
        chat_id: chatId,
        text: [
          `🎁 <b>২৪ ঘণ্টার ফ্রি ট্রায়াল তৈরি</b>`,
          ``,
          `নাম (আর চাইলে ১ ম্যাচ ফিল্টার) লিখে পাঠাও:`,
          `• সব ম্যাচ ২৪ঘণ্টা: <code>TEST1</code>`,
          `• শুধু ১টা নির্দিষ্ট ম্যাচ: <code>TEST1 brazil</code>`,
          ``,
          `অথবা ১ ক্লিকে অটো ট্রায়াল বানাও:`
        ].join("\n"),
        parse_mode: "HTML",
        reply_markup: {
          inline_keyboard: [
            [{ text: "🎁 অটো সব ম্যাচ ট্রায়াল (24h)", callback_data: "quick:trial_all" }],
            [{ text: "🇧🇷 অটো ব্রাজিল/১-ম্যাচ ট্রায়াল", callback_data: "quick:trial_match" }],
            [{ text: "❌ বাতিল", callback_data: "cmd:cancel" }]
          ]
        }
      });
      return;
    }

    if (data.startsWith("quick:")) {
      await setTgPending(env, null);
      const qType = data.split(":")[1];
      let client;
      if (qType === "new30") {
        const uname = generateAutoUsername("USER", reg);
        client = createClientRecord(uname, 30, 0, "", false);
      } else if (qType === "unlim") {
        const uname = generateAutoUsername("VIP", reg);
        client = createClientRecord(uname, 0, 0, "", false);
      } else if (qType === "trial_match") {
        const uname = generateAutoUsername("TRIAL", reg);
        client = createClientRecord(uname, 1, 0, "brazil", true);
      } else {
        const uname = generateAutoUsername("DEMO", reg);
        client = createClientRecord(uname, 1, 0, "", true);
      }
      reg[client.username] = client;
      await saveKvRegistry(env, reg);
      await tgApi(env, "sendMessage", {
        chat_id: chatId,
        text: buildClientForwardMessage(origin, client),
        parse_mode: "HTML",
        reply_markup: clientActionKeyboard(client)
      });
      return;
    }

    if (data === "cmd:list" || data.startsWith("cmd:list:")) {
      const page = parseInt(data.split(":")[2] || "0", 10) || 0;
      const list = Object.values(reg);
      const lines = list.slice(page * 8, (page + 1) * 8).map((c) => formatClientSummaryLine(c, nowMs));
      const kb = buildListKeyboard(list, page);
      await tgApi(env, "sendMessage", {
        chat_id: chatId,
        text: `📋 <b>মোট ক্লায়েন্ট: ${list.length} জন</b> (পেজ ${kb.safePage + 1}/${kb.totalPages})\n\n${lines.join("\n") || "কোনো ক্লায়েন্ট নেই"}`,
        parse_mode: "HTML",
        reply_markup: { inline_keyboard: kb.inline_keyboard }
      });
      return;
    }

    if (data === "cmd:stats") {
      const list = Object.values(reg);
      const activePaid = list.filter((c) => c.status === "ACTIVE" && (!c.expiresAtEpochMs || nowMs <= c.expiresAtEpochMs) && !c.matchFilter && (c.pricePaid > 0 || !String(c.planName || "").toLowerCase().includes("trial")));
      const activeTrial = list.filter((c) => c.status === "ACTIVE" && (!c.expiresAtEpochMs || nowMs <= c.expiresAtEpochMs) && (c.matchFilter || String(c.planName || "").toLowerCase().includes("trial")));
      const unlimCount = list.filter((c) => c.status === "ACTIVE" && !c.expiresAtEpochMs).length;
      const suspended = list.filter((c) => c.status === "SUSPENDED");
      const expired = list.filter((c) => c.status === "ACTIVE" && c.expiresAtEpochMs && nowMs > c.expiresAtEpochMs);
      const totalRevenue = list.reduce((sum, c) => sum + (Number(c.pricePaid) || 0), 0);
      await tgApi(env, "sendMessage", {
        chat_id: chatId,
        text: [
          `📊 <b>PlayLive ব্যবসা রিপোর্ট</b>`,
          ``,
          `👥 <b>মোট ক্লায়েন্ট:</b> ${list.length} জন`,
          `💎 <b>চালু পেইড ক্লায়েন্ট:</b> ${activePaid.length} জন (♾️ আনলিমিটেড: ${unlimCount})`,
          `🎁 <b>চালু ট্রায়াল:</b> ${activeTrial.length} জন`,
          `⛔ <b>বন্ধ (Suspended):</b> ${suspended.length} জন`,
          `⌛ <b>মেয়াদ শেষ (Expired):</b> ${expired.length} জন`,
          `💰 <b>মোট বিক্রি হিসাব:</b> ৳${totalRevenue}`
        ].join("\n"),
        parse_mode: "HTML",
        reply_markup: adminMainKeyboard()
      });
      return;
    }

    if (data === "cmd:help_trial" || data === "cmd:help_new") {
      await tgApi(env, "sendMessage", {
        chat_id: chatId,
        text: [
          `⚡ <b>সব কমান্ড (হাতে লিখে বা বাটন চেপে):</b>`,
          ``,
          `• <b>৩০ দিন:</b> <code>/new RAHIM 30 1200</code>`,
          `• <b>আনলিমিটেড (Lifetime):</b> <code>/unlimited VIP1 5000</code>`,
          `• <b>৭ দিন:</b> <code>/new KARIM 7 400</code>`,
          `• <b>২৪ঘণ্টা ট্রায়াল:</b> <code>/trial TEST1</code>`,
          `• <b>১ ম্যাচ ট্রায়াল:</b> <code>/trial TEST1 brazil</code>`,
          `• <b>বন্ধ / চালু:</b> <code>/off RAHIM</code> | <code>/on RAHIM</code>`,
          `• <b>সিকিউরিটি মোড:</b> <code>/seal RAHIM</code> (১০০% এনক্রিপ্টেড) | <code>/proxy RAHIM</code> (CDN মাস্কড প্রক্সি)`,
          `• <b>+৩০ দিন রিনিউ:</b> <code>/renew RAHIM 30 1200</code>`,
          `• <b>ক্লায়েন্ট ডিটেইলস:</b> <code>/info RAHIM</code>`
        ].join("\n"),
        parse_mode: "HTML",
        reply_markup: adminMainKeyboard()
      });
      return;
    }

    const [act, unameRaw] = data.split(":");
    const uname = sanitizeUsername(unameRaw);
    const client = reg[uname];
    if (!client) {
      await tgApi(env, "sendMessage", { chat_id: chatId, text: `❌ ক্লায়েন্ট <code>${escapeHtml(uname)}</code> পাওয়া যায়নি।`, parse_mode: "HTML", reply_markup: adminMainKeyboard() });
      return;
    }

    if (act === "info") {
      await tgApi(env, "sendMessage", {
        chat_id: chatId,
        text: formatClientSummaryLine(client, nowMs) + `\n\n` + buildClientForwardMessage(origin, client),
        parse_mode: "HTML",
        reply_markup: clientActionKeyboard(client)
      });
    } else if (act === "off") {
      client.status = "SUSPENDED";
      await saveKvRegistry(env, reg);
      await tgApi(env, "sendMessage", {
        chat_id: chatId,
        text: `⛔ <code>${escapeHtml(uname)}</code> সাথে সাথে <b>বন্ধ (OFF)</b> করা হয়েছে!`,
        parse_mode: "HTML",
        reply_markup: clientActionKeyboard(client)
      });
    } else if (act === "on") {
      client.status = "ACTIVE";
      await saveKvRegistry(env, reg);
      await tgApi(env, "sendMessage", {
        chat_id: chatId,
        text: `▶ <code>${escapeHtml(uname)}</code> আবার <b>চালু (ON)</b> করা হয়েছে!`,
        parse_mode: "HTML",
        reply_markup: clientActionKeyboard(client)
      });
    } else if (act === "unlim") {
      client.status = "ACTIVE";
      client.planName = "Unlimited Plan (Lifetime)";
      client.matchFilter = "";
      client.maxEvents = 0;
      client.includeHighlights = true;
      client.includeChannels = true;
      client.expiresAtEpochMs = null;
      await saveKvRegistry(env, reg);
      await tgApi(env, "sendMessage", {
        chat_id: chatId,
        text: `♾️ <code>${escapeHtml(uname)}</code> এখন <b>আনলিমিটেড (Lifetime) + ফুল প্যাক</b> করা হয়েছে!\n\n${buildClientForwardMessage(origin, client)}`,
        parse_mode: "HTML",
        reply_markup: clientActionKeyboard(client)
      });
    } else if (act === "renew30" || act === "renew7") {
      const addDays = act === "renew7" ? 7 : 30;
      const baseMs = Math.max(nowMs, client.expiresAtEpochMs || nowMs);
      client.status = "ACTIVE";
      client.planName = `${addDays} Days Plan`;
      client.matchFilter = "";
      client.maxEvents = 0;
      client.includeHighlights = true;
      client.includeChannels = true;
      client.expiresAtEpochMs = baseMs + addDays * 86400000;
      await saveKvRegistry(env, reg);
      await tgApi(env, "sendMessage", {
        chat_id: chatId,
        text: `✅ <code>${escapeHtml(uname)}</code> <b>+${addDays} দিন ফুল প্যাক</b> রিনিউ করা হয়েছে!\n\n${buildClientForwardMessage(origin, client)}`,
        parse_mode: "HTML",
        reply_markup: clientActionKeyboard(client)
      });
    } else if (act === "full") {
      client.status = "ACTIVE";
      client.matchFilter = "";
      client.maxEvents = 0;
      client.includeHighlights = true;
      client.includeChannels = true;
      await saveKvRegistry(env, reg);
      await tgApi(env, "sendMessage", {
        chat_id: chatId,
        text: `🔓 <code>${escapeHtml(uname)}</code>-এর জন্য <b>সব ম্যাচ + হাইলাইটস + চ্যানেল (ফুল অ্যাক্সেস)</b> চালু করা হয়েছে!`,
        parse_mode: "HTML",
        reply_markup: clientActionKeyboard(client)
      });
    } else if (act === "trial24") {
      client.status = "ACTIVE";
      client.planName = "24 Hours Trial";
      client.expiresAtEpochMs = nowMs + 86400000;
      await saveKvRegistry(env, reg);
      await tgApi(env, "sendMessage", {
        chat_id: chatId,
        text: `🎁 <code>${escapeHtml(uname)}</code> ২৪ ঘণ্টার ট্রায়ালে সেট করা হয়েছে!`,
        parse_mode: "HTML",
        reply_markup: clientActionKeyboard(client)
      });
    } else if (act === "normal") {
      client.accessMode = "NORMAL";
      client.explicitAccessMode = true;
      await saveKvRegistry(env, reg);
      await tgApi(env, "sendMessage", {
        chat_id: chatId,
        text: `🟢 <code>${escapeHtml(uname)}</code> এখন <b>NORMAL JSON (সহজ মোড)</b>-এ সেট করা হয়েছে! সব ওয়েবসাইট, ব্রাউজার, APK এবং প্লেয়ারে সহজে চলবে।\n\n${buildClientForwardMessage(origin, client)}`,
        parse_mode: "HTML",
        reply_markup: clientActionKeyboard(client)
      });
    } else if (act === "seal") {
      client.accessMode = "SEALED";
      client.explicitAccessMode = true;
      await saveKvRegistry(env, reg);
      await tgApi(env, "sendMessage", {
        chat_id: chatId,
        text: `🔒 <code>${escapeHtml(uname)}</code> এখন <b>SEALED (PLV2 Encrypted)</b> মোডে সেট করা হয়েছে!`,
        parse_mode: "HTML",
        reply_markup: clientActionKeyboard(client)
      });
    } else if (act === "proxy") {
      client.accessMode = "MASKED_PROXY";
      client.explicitAccessMode = true;
      await saveKvRegistry(env, reg);
      await tgApi(env, "sendMessage", {
        chat_id: chatId,
        text: `🛡️ <code>${escapeHtml(uname)}</code> এখন <b>MASKED PROXY</b> মোডে সেট করা হয়েছে!`,
        parse_mode: "HTML",
        reply_markup: clientActionKeyboard(client)
      });
    } else if (act === "msg") {
      await tgApi(env, "sendMessage", {
        chat_id: chatId,
        text: buildClientForwardMessage(origin, client),
        parse_mode: "HTML"
      });
    } else if (act === "del") {
      delete reg[uname];
      await saveKvRegistry(env, reg);
      await tgApi(env, "sendMessage", {
        chat_id: chatId,
        text: `🗑 ক্লায়েন্ট <code>${escapeHtml(uname)}</code> ডিলিট করা হয়েছে।`,
        parse_mode: "HTML",
        reply_markup: adminMainKeyboard()
      });
    }
    return;
  }

  const msg = update.message;
  if (!msg || !msg.text) return;
  const chatId = String(msg.chat?.id || "");
  const fromId = String(msg.from?.id || "");
  const text = msg.text.trim();

  // Public visitor (Non-Admin)
  if (fromId !== adminId && chatId !== adminId) {
    await tgApi(env, "sendMessage", {
      chat_id: chatId,
      text: `👋 <b>Welcome to PlayLive Sports API!</b>\n\n🔑 API বা Free Trial নিতে অ্যাডমিনের সাথে যোগাযোগ করুন: @jaforahmed_0`,
      parse_mode: "HTML"
    });
    const visitorTag = msg.from?.username ? `@${msg.from.username}` : (msg.from?.first_name || "User");
    await tgApi(env, "sendMessage", {
      chat_id: adminId,
      text: `🔔 <b>নতুন ভিজিটর বটে মেসেজ দিয়েছে:</b>\n👤 ${escapeHtml(visitorTag)} (ID: <code>${escapeHtml(fromId)}</code>)\n💬 মেসেজ: <i>${escapeHtml(text.slice(0, 120))}</i>`,
      parse_mode: "HTML"
    });
    return;
  }

  // Admin Commands
  if (!env.CLIENTS_KV) {
    await tgApi(env, "sendMessage", {
      chat_id: chatId,
      text: "⚠️ <b>CLIENTS_KV যুক্ত নেই!</b>\nCloudflare Dashboard → <code>masfi-tanha</code> → Settings → Bindings → Add → KV Namespace → Variable name: <code>CLIENTS_KV</code> দিন।",
      parse_mode: "HTML"
    });
    return;
  }

  const reg = await loadKvRegistry(env, true);
  const nowMs = Date.now();
  const parts = text.split(/\s+/);
  const isSlash = text.startsWith("/");
  const cmd = isSlash ? parts[0].split("@")[0].toLowerCase() : "";

  if (!isSlash) {
    const pending = await getTgPending(env);
    if (pending) {
      await setTgPending(env, null);
      const uname = sanitizeUsername(parts[0]);
      if (!uname) {
        await tgApi(env, "sendMessage", { chat_id: chatId, text: "❌ সঠিক ইংরেজি নাম লিখো (যেমন: <code>RAHIM 1200</code>)।", parse_mode: "HTML", reply_markup: adminMainKeyboard() });
        return;
      }
      if (pending.mode === "new30") {
        const pricePaid = Math.max(0, parseInt(parts[1] || "0", 10) || 0);
        const client = createClientRecord(uname, 30, pricePaid, "", false);
        reg[uname] = client;
        await saveKvRegistry(env, reg);
        await tgApi(env, "sendMessage", { chat_id: chatId, text: buildClientForwardMessage(origin, client), parse_mode: "HTML", reply_markup: clientActionKeyboard(client) });
        return;
      }
      if (pending.mode === "unlim") {
        const pricePaid = Math.max(0, parseInt(parts[1] || "0", 10) || 0);
        const client = createClientRecord(uname, 0, pricePaid, "", false);
        reg[uname] = client;
        await saveKvRegistry(env, reg);
        await tgApi(env, "sendMessage", { chat_id: chatId, text: buildClientForwardMessage(origin, client), parse_mode: "HTML", reply_markup: clientActionKeyboard(client) });
        return;
      }
      if (pending.mode === "trial") {
        const filter = parts.slice(1).join(" ").trim();
        const client = createClientRecord(uname, 1, 0, filter, true);
        reg[uname] = client;
        await saveKvRegistry(env, reg);
        await tgApi(env, "sendMessage", { chat_id: chatId, text: buildClientForwardMessage(origin, client), parse_mode: "HTML", reply_markup: clientActionKeyboard(client) });
        return;
      }
    }
  } else {
    await setTgPending(env, null);
  }

  if (cmd === "/start" || cmd === "/menu" || cmd === "/help") {
    const list = Object.values(reg);
    const activeCount = list.filter((c) => c.status === "ACTIVE" && (!c.expiresAtEpochMs || nowMs <= c.expiresAtEpochMs)).length;
    const totalRev = list.reduce((s, c) => s + (Number(c.pricePaid) || 0), 0);
    await tgApi(env, "sendMessage", {
      chat_id: chatId,
      text: [
        `⚡ <b>PlayLive Admin Control Bot</b>`,
        `🟢 চালু ক্লায়েন্ট: <b>${activeCount}</b> / মোট <b>${list.length}</b> • 💰 মোট বিক্রি: <b>৳${totalRev}</b>`,
        ``,
        `নিচের <b>বাটন</b> চেপে সবকিছু নিয়ন্ত্রণ করো (ON/OFF, ৩০ দিন, আনলিমিটেড, ট্রায়াল, ডিলিট) অথবা কমান্ড লেখো:`
      ].join("\n"),
      parse_mode: "HTML",
      reply_markup: adminMainKeyboard()
    });
    return;
  }

  if (cmd === "/list") {
    const list = Object.values(reg);
    const lines = list.slice(0, 8).map((c) => formatClientSummaryLine(c, nowMs));
    const kb = buildListKeyboard(list, 0);
    await tgApi(env, "sendMessage", {
      chat_id: chatId,
      text: `📋 <b>মোট ক্লায়েন্ট: ${list.length} জন</b> (পেজ 1/${kb.totalPages})\n\n${lines.join("\n") || "কোনো ক্লায়েন্ট নেই"}`,
      parse_mode: "HTML",
      reply_markup: { inline_keyboard: kb.inline_keyboard }
    });
    return;
  }

  if (cmd === "/stats") {
    const list = Object.values(reg);
    const activePaid = list.filter((c) => c.status === "ACTIVE" && (!c.expiresAtEpochMs || nowMs <= c.expiresAtEpochMs) && !c.matchFilter && (c.pricePaid > 0 || !String(c.planName || "").toLowerCase().includes("trial")));
    const activeTrial = list.filter((c) => c.status === "ACTIVE" && (!c.expiresAtEpochMs || nowMs <= c.expiresAtEpochMs) && (c.matchFilter || String(c.planName || "").toLowerCase().includes("trial")));
    const unlimCount = list.filter((c) => c.status === "ACTIVE" && !c.expiresAtEpochMs).length;
    const suspended = list.filter((c) => c.status === "SUSPENDED");
    const expired = list.filter((c) => c.status === "ACTIVE" && c.expiresAtEpochMs && nowMs > c.expiresAtEpochMs);
    const totalRevenue = list.reduce((sum, c) => sum + (Number(c.pricePaid) || 0), 0);
    await tgApi(env, "sendMessage", {
      chat_id: chatId,
      text: [
        `📊 <b>PlayLive ব্যবসা রিপোর্ট</b>`,
        ``,
        `👥 <b>মোট ক্লায়েন্ট:</b> ${list.length} জন`,
        `💎 <b>চালু পেইড ক্লায়েন্ট:</b> ${activePaid.length} জন (♾️ আনলিমিটেড: ${unlimCount})`,
        `🎁 <b>চালু ট্রায়াল:</b> ${activeTrial.length} জন`,
        `⛔ <b>বন্ধ (Suspended):</b> ${suspended.length} জন`,
        `⌛ <b>মেয়াদ শেষ (Expired):</b> ${expired.length} জন`,
        `💰 <b>মোট বিক্রি হিসাব:</b> ৳${totalRevenue}`
      ].join("\n"),
      parse_mode: "HTML",
      reply_markup: adminMainKeyboard()
    });
    return;
  }

  if (cmd === "/new" || cmd === "/unlimited" || cmd === "/unlim" || cmd === "/lifetime") {
    const uname = sanitizeUsername(parts[1]);
    if (!uname) {
      await tgApi(env, "sendMessage", {
        chat_id: chatId,
        text: cmd === "/new"
          ? "ব্যবহার: <code>/new RAHIM 30 1200</code> অথবা <code>/new VIP1 unlimited 5000</code>"
          : "ব্যবহার: <code>/unlimited VIP1 5000</code>",
        parse_mode: "HTML",
        reply_markup: adminMainKeyboard()
      });
      return;
    }
    let days = 30;
    let pricePaid = 0;
    let filter = "";
    if (cmd === "/unlimited" || cmd === "/unlim" || cmd === "/lifetime") {
      days = 0;
      pricePaid = Math.max(0, parseInt(parts[2] || "0", 10) || 0);
      filter = parts.slice(3).join(" ").trim();
    } else {
      const rawDays = (parts[2] || "30").toLowerCase();
      if (rawDays === "0" || rawDays === "unlimited" || rawDays === "unlim" || rawDays === "lifetime" || rawDays === "inf") {
        days = 0;
      } else {
        days = Math.max(1, parseInt(rawDays, 10) || 30);
      }
      pricePaid = Math.max(0, parseInt(parts[3] || "0", 10) || 0);
      filter = parts.slice(4).join(" ").trim();
    }
    const client = createClientRecord(uname, days, pricePaid, filter, days === 1 && !pricePaid);
    reg[uname] = client;
    await saveKvRegistry(env, reg);
    await tgApi(env, "sendMessage", {
      chat_id: chatId,
      text: buildClientForwardMessage(origin, client),
      parse_mode: "HTML",
      reply_markup: clientActionKeyboard(client)
    });
    return;
  }

  if (cmd === "/trial") {
    const uname = sanitizeUsername(parts[1]);
    if (!uname) {
      await tgApi(env, "sendMessage", { chat_id: chatId, text: "ব্যবহার: <code>/trial TEST1 brazil</code> অথবা <code>/trial INDPAK pakistan india</code>", parse_mode: "HTML", reply_markup: adminMainKeyboard() });
      return;
    }
    const filter = parts.slice(2).join(" ").trim();
    const client = createClientRecord(uname, 1, 0, filter, true);
    reg[uname] = client;
    await saveKvRegistry(env, reg);
    await tgApi(env, "sendMessage", {
      chat_id: chatId,
      text: buildClientForwardMessage(origin, client),
      parse_mode: "HTML",
      reply_markup: clientActionKeyboard(client)
    });
    return;
  }

  if (cmd === "/off" || cmd === "/suspend") {
    const uname = sanitizeUsername(parts[1]);
    if (!uname || !reg[uname]) {
      await tgApi(env, "sendMessage", { chat_id: chatId, text: `❌ ক্লায়েন্ট পাওয়া যায়নি। <code>/list</code> দেখে নাম দিন।`, parse_mode: "HTML", reply_markup: adminMainKeyboard() });
      return;
    }
    reg[uname].status = "SUSPENDED";
    await saveKvRegistry(env, reg);
    await tgApi(env, "sendMessage", {
      chat_id: chatId,
      text: `⛔ <code>${escapeHtml(uname)}</code> সাথে সাথে <b>বন্ধ (OFF)</b> করা হয়েছে!`,
      parse_mode: "HTML",
      reply_markup: clientActionKeyboard(reg[uname])
    });
    return;
  }

  if (cmd === "/on" || cmd === "/activate") {
    const uname = sanitizeUsername(parts[1]);
    if (!uname || !reg[uname]) {
      await tgApi(env, "sendMessage", { chat_id: chatId, text: `❌ ক্লায়েন্ট পাওয়া যায়নি। <code>/list</code> দেখে নাম দিন।`, parse_mode: "HTML", reply_markup: adminMainKeyboard() });
      return;
    }
    reg[uname].status = "ACTIVE";
    await saveKvRegistry(env, reg);
    await tgApi(env, "sendMessage", {
      chat_id: chatId,
      text: `▶ <code>${escapeHtml(uname)}</code> আবার <b>চালু (ON)</b> করা হয়েছে!`,
      parse_mode: "HTML",
      reply_markup: clientActionKeyboard(reg[uname])
    });
    return;
  }

  if (cmd === "/renew") {
    const uname = sanitizeUsername(parts[1]);
    if (!uname || !reg[uname]) {
      await tgApi(env, "sendMessage", { chat_id: chatId, text: `❌ ক্লায়েন্ট পাওয়া যায়নি। ব্যবহার: <code>/renew ATV 30 1200</code>`, parse_mode: "HTML", reply_markup: adminMainKeyboard() });
      return;
    }
    const rawDays = (parts[2] || "30").toLowerCase();
    const isUnlim = (rawDays === "0" || rawDays === "unlimited" || rawDays === "unlim" || rawDays === "lifetime");
    const days = isUnlim ? 0 : Math.max(1, parseInt(rawDays, 10) || 30);
    const addPrice = Math.max(0, parseInt(parts[3] || "0", 10) || 0);
    const c = reg[uname];
    c.status = "ACTIVE";
    c.planName = isUnlim ? "Unlimited Plan (Lifetime)" : `${days} Days Plan`;
    c.matchFilter = "";
    c.maxEvents = 0;
    c.includeHighlights = true;
    c.includeChannels = true;
    c.pricePaid = (Number(c.pricePaid) || 0) + addPrice;
    if (isUnlim) {
      c.expiresAtEpochMs = null;
    } else {
      const baseMs = Math.max(nowMs, c.expiresAtEpochMs || nowMs);
      c.expiresAtEpochMs = baseMs + days * 86400000;
    }
    await saveKvRegistry(env, reg);
    await tgApi(env, "sendMessage", {
      chat_id: chatId,
      text: `✅ <code>${escapeHtml(uname)}</code> ${isUnlim ? "♾️ আনলিমিটেড" : `+${days} দিন`} রিনিউ হয়েছে!${addPrice ? ` (+৳${addPrice})` : ""}\n\n${buildClientForwardMessage(origin, c)}`,
      parse_mode: "HTML",
      reply_markup: clientActionKeyboard(c)
    });
    return;
  }

  if (cmd === "/info") {
    const uname = sanitizeUsername(parts[1]);
    if (!uname || !reg[uname]) {
      await tgApi(env, "sendMessage", { chat_id: chatId, text: `❌ ক্লায়েন্ট পাওয়া যায়নি।`, parse_mode: "HTML", reply_markup: adminMainKeyboard() });
      return;
    }
    await tgApi(env, "sendMessage", {
      chat_id: chatId,
      text: formatClientSummaryLine(reg[uname], nowMs) + `\n\n` + buildClientForwardMessage(origin, reg[uname]),
      parse_mode: "HTML",
      reply_markup: clientActionKeyboard(reg[uname])
    });
    return;
  }

  if (cmd === "/normal" || cmd === "/seal" || cmd === "/proxy") {
    const uname = sanitizeUsername(parts[1]);
    if (!uname || !reg[uname]) {
      await tgApi(env, "sendMessage", { chat_id: chatId, text: `❌ ক্লায়েন্ট পাওয়া যায়নি। ব্যবহার: <code>${cmd} TRIAL1</code>`, parse_mode: "HTML", reply_markup: adminMainKeyboard() });
      return;
    }
    const mode = cmd === "/proxy" ? "MASKED_PROXY" : cmd === "/seal" ? "SEALED" : "NORMAL";
    reg[uname].accessMode = mode;
    reg[uname].explicitAccessMode = true;
    await saveKvRegistry(env, reg);
    await tgApi(env, "sendMessage", {
      chat_id: chatId,
      text: mode === "NORMAL"
        ? `🟢 <code>${escapeHtml(uname)}</code> এখন <b>NORMAL JSON</b> মোডে আছে (সব জায়গায় চলবে)!`
        : mode === "SEALED"
        ? `🔒 <code>${escapeHtml(uname)}</code> এখন <b>SEALED (Encrypted PLV2)</b> মোডে আছে!`
        : `🛡️ <code>${escapeHtml(uname)}</code> এখন <b>MASKED PROXY</b> মোডে আছে!`,
      parse_mode: "HTML",
      reply_markup: clientActionKeyboard(reg[uname])
    });
    return;
  }

  if (cmd === "/del" || cmd === "/delete") {
    const uname = sanitizeUsername(parts[1]);
    if (!uname || !reg[uname]) {
      await tgApi(env, "sendMessage", { chat_id: chatId, text: `❌ ক্লায়েন্ট পাওয়া যায়নি।`, parse_mode: "HTML", reply_markup: adminMainKeyboard() });
      return;
    }
    delete reg[uname];
    await saveKvRegistry(env, reg);
    await tgApi(env, "sendMessage", {
      chat_id: chatId,
      text: `🗑 ক্লায়েন্ট <code>${escapeHtml(uname)}</code> ডিলিট করা হয়েছে।`,
      parse_mode: "HTML",
      reply_markup: adminMainKeyboard()
    });
    return;
  }

  await tgApi(env, "sendMessage", {
    chat_id: chatId,
    text: `অজানা কমান্ড! নিচের বাটন থেকে যেকোনো অপশন বেছে নিন অথবা <code>/menu</code> লিখুন:`,
    parse_mode: "HTML",
    reply_markup: adminMainKeyboard()
  });
}

// ============================================================================
// WORKER HTTP FETCH ROUTER
// ============================================================================
export default {
  async fetch(request, env) {
    if (request.method === "OPTIONS") {
      return new Response(null, { status: 204, headers: CORS_HEADERS });
    }
    const url = new URL(request.url);

    if (url.pathname === "/health") {
      return jsonResponse({
        ok: true,
        service: "PlayLive Private Worker + Telegram Bot",
        kvConnected: Boolean(env && env.CLIENTS_KV),
        telegramTokenConfigured: Boolean(env && env.TELEGRAM_BOT_TOKEN)
      });
    }

    // One-tap Telegram Webhook Registration (open in browser once after adding Secrets)
    if (url.pathname === "/telegram/setup") {
      const adminId = String((env && env.TELEGRAM_ADMIN_ID) || "5970208104").trim();
      const secret = (url.searchParams.get("secret") || "").trim();
      if (secret !== adminId) {
        return jsonResponse({ ok: false, error: "Invalid secret parameter" }, 403);
      }
      if (!env || !env.TELEGRAM_BOT_TOKEN) {
        return jsonResponse({ ok: false, error: "TELEGRAM_BOT_TOKEN secret missing in Cloudflare Worker settings." }, 400);
      }
      const webhookUrl = `${url.origin}/telegram/webhook`;
      const tgRes = await tgApi(env, "setWebhook", { url: webhookUrl, drop_pending_updates: true });
      return jsonResponse({
        ok: Boolean(tgRes.ok),
        webhookUrl,
        kvConnected: Boolean(env.CLIENTS_KV),
        telegramResponse: tgRes
      });
    }

    // Read-only Telegram Webhook Diagnostic (check URL, pending updates, and last_error_message)
    if (url.pathname === "/telegram/status") {
      const adminId = String((env && env.TELEGRAM_ADMIN_ID) || "5970208104").trim();
      const secret = (url.searchParams.get("secret") || "").trim();
      if (secret !== adminId) {
        return jsonResponse({ ok: false, error: "Invalid secret parameter" }, 403);
      }
      if (!env || !env.TELEGRAM_BOT_TOKEN) {
        return jsonResponse({ ok: false, error: "TELEGRAM_BOT_TOKEN secret missing in Cloudflare Worker settings." }, 400);
      }
      const webhookInfo = await tgApi(env, "getWebhookInfo", {});
      return jsonResponse({
        ok: Boolean(webhookInfo && webhookInfo.ok),
        expectedWebhookUrl: `${url.origin}/telegram/webhook`,
        kvConnected: Boolean(env.CLIENTS_KV),
        telegramTokenConfigured: Boolean(env.TELEGRAM_BOT_TOKEN),
        webhookInfo
      });
    }

    // Telegram Webhook Endpoint
    if (url.pathname === "/telegram/webhook" && request.method === "POST") {
      let update = null;
      try {
        update = await request.json();
        await handleTelegramUpdate(update, env || {}, url.origin);
      } catch (err) {
        const errMsg = err && err.message ? err.message : String(err || "Unknown error");
        console.error("Telegram webhook error:", errMsg);
        try {
          const adminId = String((env && env.TELEGRAM_ADMIN_ID) || "5970208104").trim();
          const msgObj = update && (update.message || (update.callback_query && update.callback_query.message));
          const fromObj = update && (update.message ? update.message.from : update.callback_query ? update.callback_query.from : null);
          const chatId = String((msgObj && msgObj.chat && msgObj.chat.id) || "");
          const fromId = String((fromObj && fromObj.id) || "");
          if ((chatId === adminId || fromId === adminId) && env && env.TELEGRAM_BOT_TOKEN) {
            const isKvLimit = /limit|quota|exceeded|put|delete/i.test(errMsg);
            const hint = isKvLimit
              ? "\n\n💡 Cloudflare Free প্ল্যানে দৈনিক ১,০০০ KV write লিমিট পূর্ণ হয়ে থাকতে পারে (UTC 00:00-এ রিসেট হয়) অথবা CLIENTS_KV বাইন্ডিং চেক করুন।"
              : "";
            await tgApi(env, "sendMessage", {
              chat_id: adminId,
              text: `⚠️ <b>Bot Error:</b> <code>${escapeHtml(errMsg.slice(0, 250))}</code>${hint}`,
              parse_mode: "HTML"
            });
          }
        } catch (_) {}
      }
      return jsonResponse({ ok: true });
    }

    if (!url.pathname.startsWith("/api/") && !url.pathname.startsWith("/v1") && env && env.ASSETS) {
      const adminId = String((env && env.TELEGRAM_ADMIN_ID) || "5970208104").trim();
      const qAdmin = (url.searchParams.get("admin") || "").trim();
      const cookieHeader = request.headers.get("Cookie") || "";
      const hasAdminCookie = cookieHeader.split(";").some((p) => p.trim() === `plv_admin=${adminId}`);
      const isAdminPagePath =
        url.pathname === "/PlayLive-Admin-Panel.html" ||
        url.pathname === "/admin" ||
        url.pathname === "/admin/" ||
        url.pathname === "/index.html";
      if (qAdmin === adminId || hasAdminCookie || isAdminPagePath) {
        const assetUrl = new URL(request.url);
        if (assetUrl.pathname === "/PlayLive-Admin-Panel.html" || assetUrl.pathname === "/admin" || assetUrl.pathname === "/admin/") {
          assetUrl.pathname = "/index.html";
        }
        const assetResp = await env.ASSETS.fetch(new Request(assetUrl.toString(), request));
        if (qAdmin === adminId) {
          const h = new Headers(assetResp.headers);
          h.append("Set-Cookie", `plv_admin=${adminId}; Path=/; HttpOnly; SameSite=Lax; Secure`);
          return new Response(assetResp.body, { status: assetResp.status, statusText: assetResp.statusText, headers: h });
        }
        return assetResp;
      }
      if (url.pathname !== "/") {
        return jsonResponse({ status: "error", message: "Forbidden" }, 403);
      }
    }

    // Public APK Cloud Sync Endpoint (Reads live Admin Panel overrides, Hero banners, Channels & Settings from KV)
    if (url.pathname === "/api/v1/app-cloud-sync" || url.pathname === "/v1/app-cloud-sync") {
      const catalog = await loadAppCloudCatalog(env);
      const items = Object.values(catalog).sort((a, b) => (b.updatedAtEpochMs || 0) - (a.updatedAtEpochMs || 0));
      const payloadObj = { ok: true, count: items.length, items };
      return new Response(JSON.stringify(payloadObj), {
        status: 200,
        headers: {
          ...CORS_HEADERS,
          "Cache-Control": "public, max-age=10"
        }
      });
    }

    // Admin Panel Authentication (Telegram 6-Digit OTP + Signed Session Token) & API Endpoints
    if (url.pathname === "/api/admin/auth/status" && request.method === "GET") {
      const authState = await isAuthorizedAdminRequestAsync(request, url, env);
      return jsonResponse({
        ok: true,
        authenticated: authState.authorized,
        authMode: authState.mode,
        otpAvailable: Boolean(env && env.TELEGRAM_BOT_TOKEN && env.CLIENTS_KV)
      });
    }

    if (url.pathname === "/api/admin/auth/request-otp" && request.method === "POST") {
      if (!env || !env.CLIENTS_KV) {
        return jsonResponse({ ok: false, error: "CLIENTS_KV is not bound on Cloudflare Worker." }, 500);
      }
      if (!env.TELEGRAM_BOT_TOKEN) {
        return jsonResponse({ ok: false, error: "TELEGRAM_BOT_TOKEN secret missing in Worker." }, 400);
      }
      const adminId = String((env && env.TELEGRAM_ADMIN_ID) || "5970208104").trim();
      const existingRaw = await env.CLIENTS_KV.get(KV_ADMIN_OTP_KEY).catch(() => null);
      const existingOtp = safeJsonParse(existingRaw, null);
      const now = Date.now();
      if (existingOtp && existingOtp.sentAt && now - existingOtp.sentAt < 15000) {
        const waitSec = Math.ceil((15000 - (now - existingOtp.sentAt)) / 1000);
        return jsonResponse({ ok: false, error: `Please wait ${waitSec}s before requesting another OTP.` }, 429);
      }
      const randBytes = new Uint32Array(1);
      crypto.getRandomValues(randBytes);
      const code = String(100000 + (randBytes[0] % 900000));
      await env.CLIENTS_KV.put(
        KV_ADMIN_OTP_KEY,
        JSON.stringify({ code, sentAt: now, exp: now + 5 * 60_000, attempts: 0 }),
        { expirationTtl: 360 }
      );
      const tgRes = await tgApi(env, "sendMessage", {
        chat_id: adminId,
        text: `🔐 <b>PlayLive Admin Panel Login OTP</b>\n\nCode: <code>${code}</code>\nValid for <b>5 minutes</b>.\n\n⚠️ If you did not request this login, ignore it.`,
        parse_mode: "HTML"
      });
      if (!tgRes || !tgRes.ok) {
        return jsonResponse({ ok: false, error: "Failed to send OTP via Telegram Bot." }, 502);
      }
      return jsonResponse({ ok: true, message: "6-digit OTP sent to your Telegram Admin chat." });
    }

    if (url.pathname === "/api/admin/auth/verify-otp" && request.method === "POST") {
      if (!env || !env.CLIENTS_KV) {
        return jsonResponse({ ok: false, error: "CLIENTS_KV is not bound on Cloudflare Worker." }, 500);
      }
      const adminId = String((env && env.TELEGRAM_ADMIN_ID) || "5970208104").trim();
      const body = await request.json().catch(() => null);
      const inputCode = cleanStr(body && (body.otp || body.code)).replace(/\s+/g, "");
      if (!/^\d{6}$/.test(inputCode)) {
        return jsonResponse({ ok: false, error: "Enter a valid 6-digit OTP code." }, 400);
      }
      const storedRaw = await env.CLIENTS_KV.get(KV_ADMIN_OTP_KEY).catch(() => null);
      const storedOtp = safeJsonParse(storedRaw, null);
      const now = Date.now();
      if (!storedOtp || !storedOtp.code || (storedOtp.exp && now > storedOtp.exp)) {
        return jsonResponse({ ok: false, error: "OTP expired or not requested. Request a new OTP." }, 401);
      }
      if ((storedOtp.attempts || 0) >= 5) {
        await env.CLIENTS_KV.delete(KV_ADMIN_OTP_KEY).catch(() => {});
        return jsonResponse({ ok: false, error: "Too many wrong OTP attempts. Request a new code." }, 429);
      }
      if (inputCode !== storedOtp.code) {
        storedOtp.attempts = (storedOtp.attempts || 0) + 1;
        await env.CLIENTS_KV.put(KV_ADMIN_OTP_KEY, JSON.stringify(storedOtp), { expirationTtl: 300 }).catch(() => {});
        if (env.TELEGRAM_BOT_TOKEN) {
          await tgApi(env, "sendMessage", {
            chat_id: adminId,
            text: `🚨 <b>Security Alert:</b> Wrong Admin OTP entered (${storedOtp.attempts}/5) from IP ${escapeHtml(request.headers.get("CF-Connecting-IP") || "unknown")}.`,
            parse_mode: "HTML"
          }).catch(() => {});
        }
        return jsonResponse({ ok: false, error: "Incorrect OTP code." }, 401);
      }
      await env.CLIENTS_KV.delete(KV_ADMIN_OTP_KEY).catch(() => {});
      const expMs = now + 7 * 24 * 3600 * 1000;
      const sessionToken = await signEdgeToken({ role: "admin", adminId, iat: now, exp: expMs });
      const headers = new Headers(CORS_HEADERS);
      headers.append("Set-Cookie", `plv_session=${sessionToken}; Path=/; HttpOnly; SameSite=Lax; Secure; Max-Age=${7 * 86400}`);
      return new Response(JSON.stringify({ ok: true, sessionToken, expiresAtEpochMs: expMs }), {
        status: 200,
        headers
      });
    }

    if (url.pathname === "/api/admin/auth/logout" && request.method === "POST") {
      const headers = new Headers(CORS_HEADERS);
      headers.append("Set-Cookie", "plv_session=; Path=/; HttpOnly; SameSite=Lax; Secure; Max-Age=0");
      headers.append("Set-Cookie", "plv_admin=; Path=/; HttpOnly; SameSite=Lax; Secure; Max-Age=0");
      return new Response(JSON.stringify({ ok: true }), { status: 200, headers });
    }

    // Admin Panel API Endpoints (Authenticated via plv_session, X-Admin-Session, plv_admin cookie, or X-Admin-Secret)
    if (url.pathname.startsWith("/api/admin/")) {
      const adminAuth = await isAuthorizedAdminRequestAsync(request, url, env);
      if (!adminAuth.authorized) {
        return jsonResponse({ ok: false, error: "Unauthorized Admin Request" }, 401);
      }
      if (url.pathname === "/api/admin/cloud-items" && request.method === "GET") {
        const catalog = await loadAppCloudCatalog(env);
        const reg = (await loadKvRegistry(env)) || {};
        return jsonResponse({
          ok: true,
          kvConnected: Boolean(env && env.CLIENTS_KV),
          items: Object.values(catalog).sort((a, b) => (b.updatedAtEpochMs || 0) - (a.updatedAtEpochMs || 0)),
          clients: Object.values(reg).sort((a, b) => (b.createdAtEpochMs || 0) - (a.createdAtEpochMs || 0))
        });
      }
      if (url.pathname === "/api/admin/cloud-item" && request.method === "POST") {
        if (!env || !env.CLIENTS_KV) {
          return jsonResponse({ ok: false, error: "CLIENTS_KV not bound on Cloudflare Worker" }, 500);
        }
        const body = await request.json().catch(() => null);
        const id = cleanStr(body && body.id).replace(/[^a-zA-Z0-9_-]/g, "_").slice(0, 128);
        const itemType = cleanStr(body && body.itemType);
        const title = cleanStr(body && body.title).slice(0, 300) || id;
        const payloadJson = typeof (body && body.payloadJson) === "string"
          ? body.payloadJson
          : JSON.stringify((body && body.payload) || {});
        if (!id || !["match", "channel", "config"].includes(itemType)) {
          return jsonResponse({ ok: false, error: "Invalid id or itemType" }, 400);
        }
        const catalog = await loadAppCloudCatalog(env);
        const now = Date.now();
        const prev = catalog[id] || {};
        catalog[id] = {
          id,
          ownerId: "admin_kv",
          itemType,
          visibility: "public",
          title,
          payloadJson,
          createdAtEpochMs: prev.createdAtEpochMs || now,
          updatedAtEpochMs: now
        };
        await saveAppCloudCatalog(env, catalog);
        return jsonResponse({ ok: true, item: catalog[id] });
      }
      if ((url.pathname === "/api/admin/cloud-item/delete" && request.method === "POST") ||
          (url.pathname === "/api/admin/cloud-item" && request.method === "DELETE")) {
        if (!env || !env.CLIENTS_KV) {
          return jsonResponse({ ok: false, error: "CLIENTS_KV not bound on Cloudflare Worker" }, 500);
        }
        let delId = cleanStr(url.searchParams.get("id"));
        if (!delId && request.method === "POST") {
          const body = await request.json().catch(() => null);
          delId = cleanStr(body && body.id);
        }
        delId = delId.replace(/[^a-zA-Z0-9_-]/g, "_");
        if (!delId) return jsonResponse({ ok: false, error: "Missing id" }, 400);
        const catalog = await loadAppCloudCatalog(env);
        delete catalog[delId];
        await saveAppCloudCatalog(env, catalog);
        return jsonResponse({ ok: true, deletedId: delId });
      }
      if (url.pathname === "/api/admin/client-license" && request.method === "POST") {
        if (!env || !env.CLIENTS_KV) {
          return jsonResponse({ ok: false, error: "CLIENTS_KV not bound on Cloudflare Worker" }, 500);
        }
        const body = await request.json().catch(() => null);
        const action = cleanStr(body && body.action).toLowerCase() || "upsert";
        const reg = (await loadKvRegistry(env, true)) || {};
        const uname = sanitizeUsername((body && (body.username || body.clientName)) || "");
        if (!uname) return jsonResponse({ ok: false, error: "Missing username" }, 400);
        if (action === "delete") {
          delete reg[uname];
          await saveKvRegistry(env, reg);
          return jsonResponse({ ok: true, deletedUsername: uname });
        }
        const incoming = body && body.license ? body.license : body;
        reg[uname] = {
          ...(reg[uname] || {}),
          ...incoming,
          username: uname
        };
        await saveKvRegistry(env, reg);
        return jsonResponse({ ok: true, license: reg[uname] });
      }
      if (url.pathname === "/api/admin/live-feed" && request.method === "GET") {
        const [evRaw, hlRaw, chRaw, extraMatches] = await Promise.all([
          fetchUpstreamPath("events.txt", 30000),
          fetchUpstreamPath("highlights.txt", 60000),
          fetchUpstreamPath("categories.txt", 60000),
          fetchAdminCrexAndEspnMatches().catch(() => [])
        ]);
        const [evStr, hlStr, chStr] = await Promise.all([
          decryptPlayzPayload(evRaw),
          decryptPlayzPayload(hlRaw),
          decryptPlayzPayload(chRaw)
        ]);
        const eventsArr = safeJsonParse(evStr, []);
        const highlightsArr = safeJsonParse(hlStr, []);
        const channelsArr = safeJsonParse(chStr, []);
        return jsonResponse({
          ok: true,
          events: Array.isArray(eventsArr) ? eventsArr : [],
          extraMatches: Array.isArray(extraMatches) ? extraMatches : [],
          highlights: Array.isArray(highlightsArr) ? highlightsArr : [],
          channels: Array.isArray(channelsArr) ? channelsArr : []
        });
      }
      if (url.pathname === "/api/admin/match-streams" && request.method === "GET") {
        const linksPtr = cleanStr(url.searchParams.get("links")).replace(/^\/+/, "");
        if (!linksPtr) return jsonResponse({ ok: true, streams: [] });
        const sRaw = await fetchUpstreamPath(linksPtr, 45000);
        const sDec = await decryptPlayzPayload(sRaw);
        const arr = safeJsonParse(sDec, []);
        const isHlPtr = linksPtr.toLowerCase().includes("high");
        const tokenBudget = { rem: 8 };
        const streams = (await Promise.all((Array.isArray(arr) ? arr : []).map(async (item, sIdx) => {
          let obj = item;
          if (item && typeof item.link === "string" && item.link.trim().startsWith("{")) {
            obj = safeJsonParse(item.link, item);
          } else if (item && typeof item.channel === "string" && item.channel.trim().startsWith("{")) {
            obj = safeJsonParse(item.channel, item);
          }
          if (!obj || obj.visible === false) return null;
          const parsedStream = parsePipeLinkAndHeaders(obj.link, obj);
          let rawUrl = parsedStream.cleanUrl || cleanStr(obj.link);
          const tokObj = parseTokenApiObj(obj.tokenApi);
          if ((tokObj || isEmbedOrWorkerPage(rawUrl) || isDeadOrPlaceholderUrl(rawUrl)) && tokenBudget.rem > 0) {
            const resolved = tokObj
              ? await resolveTokenApiStream(tokObj, tokenBudget)
              : await resolveTokenApiStream({ api: rawUrl }, tokenBudget);
            if (resolved) {
              const p2 = parsePipeLinkAndHeaders(resolved, obj);
              if (p2.cleanUrl) rawUrl = p2.cleanUrl;
            }
          }
          if (!rawUrl || isDeadOrPlaceholderUrl(rawUrl) || isNonMediaJunkUrl(rawUrl)) return null;
          if (!isHlPtr) {
            const wrapped = await resolveAndFilterPlayzWrapper(rawUrl, tokenBudget);
            if (wrapped.blocked) return null;
            if (wrapped.cleanUrl) rawUrl = wrapped.cleanUrl;
          } else if (isPlayzPromoUrl(rawUrl)) {
            return null;
          }
          return {
            name: cleanDisplayBrand(obj.name || obj.title) || `Server ${sIdx + 1}`,
            url: rawUrl,
            headers: parsedStream.headers,
            drmLicense: cleanStr(obj.drmLicense || obj.key || obj.api),
            quality: "FHD"
          };
        }))).filter(Boolean);
        return jsonResponse({ ok: true, streams });
      }
      if (url.pathname === "/api/admin/check-stream" && request.method === "POST") {
        const body = await request.json().catch(() => null);
        const rawInputUrl = cleanStr(body && body.url);
        if (!rawInputUrl) {
          return jsonResponse({ ok: false, error: "Missing stream url" }, 400);
        }
        const decUrl = await decryptPlv1Text(rawInputUrl);
        const parsed = parsePipeLinkAndHeaders(decUrl, body || {});
        const targetUrl = parsed.cleanUrl || decUrl.split("|")[0].trim();
        if (!/^https?:\/\//i.test(targetUrl)) {
          return jsonResponse({ ok: true, online: false, statusCode: 0, latencyMs: 0, message: "Invalid HTTP/HTTPS URL" });
        }
        const startedAt = Date.now();
        const ctrl = new AbortController();
        const timer = setTimeout(() => ctrl.abort(), 6500);
        try {
          const reqHeaders = {
            "User-Agent": parsed.headers["User-Agent"] || "Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 Chrome/126.0 Mobile Safari/537.36",
            ...(parsed.headers || {})
          };
          const resp = await fetch(targetUrl, {
            method: "GET",
            headers: reqHeaders,
            redirect: "follow",
            signal: ctrl.signal
          });
          clearTimeout(timer);
          const latencyMs = Date.now() - startedAt;
          const contentType = resp.headers.get("Content-Type") || "unknown";
          const snippet = resp.ok ? (await resp.text().catch(() => "")).slice(0, 512) : "";
          const isPlaylist =
            /#EXTM3U/i.test(snippet) ||
            /<MPD/i.test(snippet) ||
            /mpegurl|dash\+xml/i.test(contentType) ||
            /\.(m3u8|mpd)(\?|$)/i.test(targetUrl);
          return jsonResponse({
            ok: true,
            online: resp.ok,
            statusCode: resp.status,
            latencyMs,
            contentType,
            isPlaylist,
            message: resp.ok
              ? `Online (${resp.status}) • ${latencyMs}ms${isPlaylist ? " • Manifest OK" : ""}`
              : `HTTP ${resp.status} (${latencyMs}ms)`
          });
        } catch (err) {
          clearTimeout(timer);
          return jsonResponse({
            ok: true,
            online: false,
            statusCode: 0,
            latencyMs: Date.now() - startedAt,
            message: err && err.name === "AbortError" ? "Timeout (>6.5s)" : (err && err.message) || "Fetch failed"
          });
        }
      }
      if (url.pathname === "/api/admin/notify-expiring" && request.method === "POST") {
        if (!env || !env.CLIENTS_KV || !env.TELEGRAM_BOT_TOKEN) {
          return jsonResponse({ ok: false, error: "CLIENTS_KV or TELEGRAM_BOT_TOKEN missing" }, 400);
        }
        const adminId = String((env && env.TELEGRAM_ADMIN_ID) || "5970208104").trim();
        const reg = (await loadKvRegistry(env, true)) || {};
        const now = Date.now();
        const soonWindow = 48 * 3600 * 1000;
        const expiringSoon = [];
        const expiredList = [];
        for (const c of Object.values(reg)) {
          if (!c || c.deleted || !c.expiresAtEpochMs) continue;
          const diff = c.expiresAtEpochMs - now;
          const label = `${escapeHtml(c.clientName || c.username)} (<code>${escapeHtml(c.username)}</code>)`;
          if (diff <= 0) {
            expiredList.push(`🔴 ${label} — Expired`);
          } else if (diff <= soonWindow) {
            const hrs = Math.max(1, Math.round(diff / 3600000));
            expiringSoon.push(`🟡 ${label} — ${hrs}h left`);
          }
        }
        const summaryLines = [
          "📊 <b>PlayLive Client Expiry Report</b>",
          "",
          ...(expiringSoon.length ? ["<b>Expiring within 48h:</b>", ...expiringSoon, ""] : ["✅ No active clients expiring within 48h.", ""]),
          ...(expiredList.length ? ["<b>Already Expired:</b>", ...expiredList.slice(0, 15)] : [])
        ];
        await tgApi(env, "sendMessage", {
          chat_id: adminId,
          text: summaryLines.join("\n"),
          parse_mode: "HTML"
        });
        return jsonResponse({
          ok: true,
          expiringSoonCount: expiringSoon.length,
          expiredCount: expiredList.length
        });
      }
      return jsonResponse({ ok: false, error: "Unknown admin API route" }, 404);
    }

    // ============================================================================
    // SIGNED / ENCRYPTED EDGE DRM & STREAM RELAY (Hides Real CDNs & ClearKey Hex)
    // ============================================================================
    if (url.pathname === "/v1/drm") {
      const tok = url.searchParams.get("t") || "";
      const tokData = await verifyEdgeToken(tok);
      if (!tokData || !tokData.u || !tokData.k) {
        return jsonResponse({ status: "error", message: "Invalid or expired DRM token" }, 403);
      }
      const licCheck = await verifyClientLicense(env, "", tokData.u, "");
      if (!licCheck.valid) {
        return jsonResponse({ status: "error", message: licCheck.error }, licCheck.code || 403);
      }
      const w3cObj = buildW3cClearKeyResponseObj(tokData.k);
      if (!w3cObj.keys || w3cObj.keys.length === 0) {
        return jsonResponse({ status: "error", message: "Empty DRM keyset" }, 404);
      }
      return new Response(JSON.stringify(w3cObj), {
        status: 200,
        headers: CORS_HEADERS
      });
    }

    if (url.pathname === "/v1/img") {
      const tok = url.searchParams.get("t") || "";
      const tokData = await verifyEdgeToken(tok);
      if (!tokData || !tokData.url || !/^https?:\/\//i.test(tokData.url)) {
        return new Response("Forbidden", { status: 403, headers: { "Access-Control-Allow-Origin": "*" } });
      }
      try {
        const up = await fetch(tokData.url, {
          headers: { "User-Agent": "Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 Chrome/126.0.0.0 Mobile Safari/537.36" },
          cf: { cacheTtl: 3600, cacheEverything: true }
        });
        if (!up.ok) return new Response("Not Found", { status: up.status, headers: { "Access-Control-Allow-Origin": "*" } });
        const passHdrs = new Headers();
        passHdrs.set("Access-Control-Allow-Origin", "*");
        passHdrs.set("Cache-Control", "public, max-age=3600");
        passHdrs.set("Content-Type", up.headers.get("content-type") || "image/jpeg");
        return new Response(up.body, { status: 200, headers: passHdrs });
      } catch (_) {
        return new Response("Bad Gateway", { status: 502, headers: { "Access-Control-Allow-Origin": "*" } });
      }
    }

    if (url.pathname === "/v1/play") {
      const tok = url.searchParams.get("t") || "";
      const tokData = await verifyEdgeToken(tok);
      if (!tokData || !tokData.u || !tokData.url) {
        return jsonResponse({ status: "error", message: "Invalid or expired stream token" }, 403);
      }
      const licCheck = await verifyClientLicense(env, "", tokData.u, "");
      if (!licCheck.valid) {
        return jsonResponse({ status: "error", message: licCheck.error }, licCheck.code || 403);
      }
      const fwdHeaders = new Headers();
      const hiddenHdrs = tokData.hdrs || {};
      if (hiddenHdrs["User-Agent"]) fwdHeaders.set("User-Agent", hiddenHdrs["User-Agent"]);
      else fwdHeaders.set("User-Agent", "Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 Chrome/126.0.0.0 Mobile Safari/537.36");
      if (hiddenHdrs["Referer"]) fwdHeaders.set("Referer", hiddenHdrs["Referer"]);
      if (hiddenHdrs["Origin"]) fwdHeaders.set("Origin", hiddenHdrs["Origin"]);
      if (hiddenHdrs["Cookie"]) fwdHeaders.set("Cookie", hiddenHdrs["Cookie"]);
      const rangeHdr = request.headers.get("Range");
      if (rangeHdr) fwdHeaders.set("Range", rangeHdr);

      let upResp;
      try {
        upResp = await fetch(tokData.url, { headers: fwdHeaders, redirect: "follow" });
      } catch (_) {
        return jsonResponse({ status: "error", message: "Upstream edge unreachable" }, 502);
      }
      if (!upResp.ok && upResp.status !== 206) {
        return new Response(upResp.body, {
          status: upResp.status,
          headers: { "Access-Control-Allow-Origin": "*", "Cache-Control": "no-store" }
        });
      }

      const finalUrl = upResp.url || tokData.url;
      const ctype = (upResp.headers.get("content-type") || "").toLowerCase();
      const lowerPath = finalUrl.split("?")[0].toLowerCase();

      // Collect any upstream Set-Cookie session tokens (e.g. Akamai _alid_/hdntl) into proxied headers
      const mergedHdrs = { ...hiddenHdrs };
      try {
        const setCookie = upResp.headers.get("set-cookie");
        if (setCookie) {
          const cookiePairs = setCookie
            .split(/,(?=[^;,\s]+=)/)
            .map((c) => c.split(";")[0].trim())
            .filter(Boolean);
          if (cookiePairs.length > 0) {
            const existingMap = new Map();
            String(mergedHdrs["Cookie"] || "").split(";").forEach((kv) => {
              const eq = kv.indexOf("=");
              if (eq > 0) existingMap.set(kv.slice(0, eq).trim(), kv.slice(eq + 1).trim());
            });
            cookiePairs.forEach((kv) => {
              const eq = kv.indexOf("=");
              if (eq > 0) existingMap.set(kv.slice(0, eq).trim(), kv.slice(eq + 1).trim());
            });
            mergedHdrs["Cookie"] = Array.from(existingMap.entries()).map(([k, v]) => `${k}=${v}`).join("; ");
          }
        }
      } catch (_) {}

      const parentUrlObj = (() => {
        try { return new URL(finalUrl); } catch (_) { return null; }
      })();
      const parentSearch = parentUrlObj ? parentUrlObj.search : "";

      if (ctype.includes("mpegurl") || lowerPath.endsWith(".m3u8") || lowerPath.endsWith(".m3u")) {
        const rawText = await upResp.text();
        if (rawText.includes("#EXTM3U")) {
          const baseParent = finalUrl;
          const tokExp = Date.now() + 21600000;
          const wrapUrl = async (rawRef) => {
            try {
              const absUrl = new URL(rawRef, baseParent);
              if (!absUrl.search && parentSearch) {
                absUrl.search = parentSearch;
              }
              const subTok = await signEdgeToken({ u: tokData.u, url: absUrl.toString(), hdrs: mergedHdrs, exp: tokExp });
              return `${url.origin}/v1/play?t=${encodeURIComponent(subTok)}`;
            } catch (_) {
              return rawRef;
            }
          };
          const lines = rawText.split(/\r?\n/);
          const outLines = await Promise.all(
            lines.map(async (line) => {
              const trimmed = line.trim();
              if (!trimmed) return line;
              if (trimmed.startsWith("#")) {
                if (trimmed.includes('URI="')) {
                  const m = trimmed.match(/URI="([^"]+)"/);
                  if (m && m[1]) {
                    const wrapped = await wrapUrl(m[1]);
                    return trimmed.replace(/URI="([^"]+)"/, `URI="${wrapped}"`);
                  }
                }
                return line;
              }
              return await wrapUrl(trimmed);
            })
          );
          return new Response(outLines.join("\n"), {
            status: 200,
            headers: {
              "Access-Control-Allow-Origin": "*",
              "Content-Type": "application/vnd.apple.mpegurl",
              "Cache-Control": "no-store"
            }
          });
        }
        return new Response(rawText, {
          status: upResp.status,
          headers: { "Access-Control-Allow-Origin": "*", "Content-Type": upResp.headers.get("content-type") || "text/plain" }
        });
      }

      if (ctype.includes("dash+xml") || lowerPath.endsWith(".mpd")) {
        let mpdXml = await upResp.text();
        const tokExp = Date.now() + 21600000;
        const baseDir = finalUrl.replace(/\/[^/?]+(\?.*)?$/, "/");
        const mpdMatches = [...mpdXml.matchAll(/<BaseURL([^>]*)>\s*(https?:\/\/[^<\s]+)\s*<\/BaseURL>/gi)];
        for (const m of mpdMatches) {
          const fullTag = m[0];
          const attrs = m[1] || "";
          const rawBase = m[2].trim();
          const bDir = rawBase.endsWith("/") ? rawBase : rawBase.replace(/\/[^/?]+(\?.*)?$/, "/");
          const bTok = await signEdgeToken({ u: tokData.u, base: bDir, q: parentSearch, hdrs: mergedHdrs, exp: tokExp });
          mpdXml = mpdXml.replace(fullTag, `<BaseURL${attrs}>${url.origin}/v1/seg/${encodeURIComponent(bTok)}/</BaseURL>`);
        }
        if (mpdMatches.length === 0) {
          const bTok = await signEdgeToken({ u: tokData.u, base: baseDir, q: parentSearch, hdrs: mergedHdrs, exp: tokExp });
          mpdXml = mpdXml.replace(/(<MPD\b[^>]*>)/i, `$1\n  <BaseURL>${url.origin}/v1/seg/${encodeURIComponent(bTok)}/</BaseURL>`);
        }
        return new Response(mpdXml, {
          status: 200,
          headers: {
            "Access-Control-Allow-Origin": "*",
            "Content-Type": "application/dash+xml",
            "Cache-Control": "no-store"
          }
        });
      }

      const passHeaders = new Headers();
      passHeaders.set("Access-Control-Allow-Origin", "*");
      for (const hName of ["content-type", "content-length", "content-range", "accept-ranges"]) {
        const v = upResp.headers.get(hName);
        if (v) passHeaders.set(hName, v);
      }
      passHeaders.set("Cache-Control", "no-store");
      return new Response(upResp.body, { status: upResp.status, headers: passHeaders });
    }

    if (url.pathname.startsWith("/v1/seg/")) {
      const rest = url.pathname.slice("/v1/seg/".length);
      const slash = rest.indexOf("/");
      if (slash <= 0) return jsonResponse({ status: "error", message: "Invalid segment route" }, 400);
      const bTok = decodeURIComponent(rest.slice(0, slash));
      const relPath = rest.slice(slash + 1);
      const tokData = await verifyEdgeToken(bTok);
      if (!tokData || !tokData.u || !tokData.base) {
        return jsonResponse({ status: "error", message: "Invalid or expired segment token" }, 403);
      }
      const licCheck = await verifyClientLicense(env, "", tokData.u, "");
      if (!licCheck.valid) {
        return jsonResponse({ status: "error", message: licCheck.error }, licCheck.code || 403);
      }
      let targetSegUrl;
      try {
        const resolved = new URL(relPath + url.search, tokData.base);
        if (!resolved.search && tokData.q) {
          resolved.search = tokData.q;
        }
        targetSegUrl = resolved.toString();
      } catch (_) {
        return jsonResponse({ status: "error", message: "Invalid segment path" }, 400);
      }
      const fwdHeaders = new Headers();
      const hiddenHdrs = tokData.hdrs || {};
      if (hiddenHdrs["User-Agent"]) fwdHeaders.set("User-Agent", hiddenHdrs["User-Agent"]);
      if (hiddenHdrs["Referer"]) fwdHeaders.set("Referer", hiddenHdrs["Referer"]);
      if (hiddenHdrs["Origin"]) fwdHeaders.set("Origin", hiddenHdrs["Origin"]);
      if (hiddenHdrs["Cookie"]) fwdHeaders.set("Cookie", hiddenHdrs["Cookie"]);
      const rangeHdr = request.headers.get("Range");
      if (rangeHdr) fwdHeaders.set("Range", rangeHdr);
      const upResp = await fetch(targetSegUrl, { headers: fwdHeaders, redirect: "follow" });
      const passHeaders = new Headers();
      passHeaders.set("Access-Control-Allow-Origin", "*");
      for (const hName of ["content-type", "content-length", "content-range", "accept-ranges"]) {
        const v = upResp.headers.get(hName);
        if (v) passHeaders.set(hName, v);
      }
      return new Response(upResp.body, { status: upResp.status, headers: passHeaders });
    }

    const apiKey = (
      url.searchParams.get("api_key") ||
      request.headers.get("X-Api-Key") ||
      (request.headers.get("Authorization") || "").replace(/^Bearer\s+/i, "")
    ).trim();
    const username = (
      url.searchParams.get("username") ||
      request.headers.get("X-Username") ||
      ""
    ).trim();
    const reqPackage = (url.searchParams.get("pkg") || request.headers.get("X-App-Package") || "").trim();

    if (url.pathname === "/" || url.pathname === "/v1" || url.pathname === "/api/v1") {
      return jsonResponse({
        service: "PlayLive Commercial Sports Streaming API Gateway",
        version: "3.1.0",
        security: "PLV2 AES-128-CBC + HMAC-SHA256 Edge Proxy Active"
      });
    }

    const authCheck = await verifyClientLicense(env, apiKey, username, reqPackage);
    if (!authCheck.valid) {
      return jsonResponse({ status: "error", message: authCheck.error }, authCheck.code);
    }

    const lic = authCheck.license;
    const daysRemaining = lic.expiresAtEpochMs
      ? Math.max(0, Math.ceil((lic.expiresAtEpochMs - Date.now()) / 86400000))
      : 9999;

    if (url.pathname === "/v1/status") {
      return jsonResponse({
        status: "ok",
        username: lic.username || lic.clientName,
        clientName: lic.clientName,
        clientAppTitle: lic.clientAppTitle || "PLAYLIVE",
        accessMode: resolveEffectiveAccessMode(lic),
        planName: lic.planName || "30 Days Plan",
        expiresAtEpochMs: lic.expiresAtEpochMs,
        daysRemaining
      });
    }

    const isM3uPath =
      url.pathname === "/api/v1/playlist.m3u" ||
      url.pathname === "/api/v1/playlist.m3u8" ||
      url.pathname === "/v1/playlist.m3u" ||
      url.pathname === "/v1/playlist.m3u8" ||
      url.pathname === "/playlist.m3u" ||
      url.pathname === "/playlist.m3u8";

    if (
      url.pathname === "/api/v1/user" ||
      url.pathname === "/api/v1/user.json" ||
      url.pathname === "/v1/user" ||
      url.pathname === "/v1/user.json" ||
      isM3uPath
    ) {
      const effectiveModePre = resolveEffectiveAccessMode(lic);
      if (isM3uPath && effectiveModePre === "SEALED") {
        return jsonResponse({
          status: "error",
          message: "Client is in SEALED APK-only mode. Switch to NORMAL (/normal) or MASKED_PROXY (/proxy) to use M3U playlists."
        }, 403);
      }
      const wantHl = lic.includeHighlights !== false && !isM3uPath;
      const wantCh = lic.includeChannels !== false;
      const [evRaw, hlRaw, chRaw] = await Promise.all([
        fetchUpstreamPath("events.txt", 30000),
        wantHl ? fetchUpstreamPath("highlights.txt", 60000) : Promise.resolve(""),
        wantCh ? fetchUpstreamPath("categories.txt", 60000) : Promise.resolve("")
      ]);
      const [evStr, hlStr, chStr] = await Promise.all([
        decryptPlayzPayload(evRaw),
        wantHl ? decryptPlayzPayload(hlRaw) : Promise.resolve("[]"),
        wantCh ? decryptPlayzPayload(chRaw) : Promise.resolve("[]")
      ]);
      const rawEvents = safeJsonParse(evStr, []);
      const rawHighlights = safeJsonParse(hlStr, []);
      const rawChannels = safeJsonParse(chStr, []);

      const nowMs = Date.now();
      const parsed = (Array.isArray(rawEvents) ? rawEvents : [])
        .map((w, idx) => {
          const ev = w && w.event ? safeJsonParse(w.event, null) : w;
          if (!ev || ev.visible === false) return null;
          const rawEventName = cleanDisplayBrand(ev.eventName) || cleanDisplayBrand(ev.category) || "Live Match";
          let teamA = cleanDisplayBrand(ev.teamAName);
          let teamB = cleanDisplayBrand(ev.teamBName);
          if (!teamA && !teamB && /\s+vs\s+/i.test(rawEventName)) {
            const parts = rawEventName.split(/\s+vs\s+/i);
            teamA = cleanStr(parts[0]);
            teamB = cleanStr(parts[1]);
          }
          if (!teamA && !teamB && /\blinks?\b/i.test(rawEventName)) return null;
          const eventName = (teamA && teamB && teamA.toLowerCase() !== teamB.toLowerCase() && !/\bvs\b/i.test(rawEventName)) ? `${teamA} vs ${teamB}` : rawEventName;
          const sportCat = cleanDisplayBrand(ev.category) || "Sports";
          const leagueOrEventName = (rawEventName && rawEventName !== eventName) ? rawEventName : eventName;

          const dateStr = cleanStr(ev.date);
          const timeStr = cleanStr(ev.time) || "00:00:00";
          const endDateStr = cleanStr(ev.end_date);
          const endTimeStr = cleanStr(ev.end_time);
          const startMs = dateStr ? parseUtcEpoch(dateStr, timeStr) : 0;
          const evName = `${eventName} ${cleanStr(ev.category)}`.toLowerCase();
          const isCricket = evName.includes("cricket") || evName.includes("ipl") || evName.includes("psl") || evName.includes("bpl") || evName.includes("bbl") || evName.includes("big bash") || evName.includes("asia cup") || evName.includes("odi") || evName.includes("test");
          const isShortCricket = isCricket && /t10|t20|ipl|psl|bpl|big bash|bbl|cpl|lpl|sa20|ilt20|hundred|blast/i.test(evName);
          const defaultDurMs = isCricket
            ? (evName.includes("t10") ? 210 : isShortCricket ? 360 : 600) * 60000
            : 240 * 60000;
          const durMs = Math.max((Number(ev.duration) || 0) * 60000, defaultDurMs);
          const parsedEndMs = (endDateStr && endTimeStr) ? parseUtcEpoch(endDateStr, endTimeStr) : 0;
          const endMs = startMs > 0 ? Math.max(parsedEndMs || 0, startMs + durMs) : (parsedEndMs || 0);
          const liveStartMs = startMs > 1800000 ? startMs - 1800000 : startMs;
          const status = startMs > 0 && nowMs >= liveStartMs && nowMs <= endMs
            ? "Live"
            : startMs > nowMs
            ? "Upcoming"
            : endMs > 0 && nowMs > endMs
            ? "Finish"
            : "Live";
          return { idx, ev, eventName, leagueOrEventName, sportCat, teamA, teamB, dateStr, timeStr, startMs, endMs, status, linksPtr: cleanStr(ev.links) };
        })
        .filter(Boolean);

      let targetList = parsed;
      const kw = (lic.matchFilter || "").trim().toLowerCase();
      if (kw) {
        const tokens = kw.split(/[\s,+]+/).filter(Boolean);
        const matched = parsed.filter(({ eventName, ev, teamA, teamB }) => {
          const hay = `${eventName} ${cleanStr(ev.category)} ${teamA} ${teamB}`.toLowerCase();
          return tokens.every((t) => hay.includes(t));
        });
        matched.sort((a, b) => {
          const rank = (s) => (s === "Live" ? 0 : s === "Upcoming" ? 1 : 2);
          return rank(a.status) - rank(b.status);
        });
        targetList = matched;
      }
      if (lic.maxEvents && lic.maxEvents > 0) {
        targetList = targetList.slice(0, lic.maxEvents);
      }

      const resolveTop = (url.searchParams.get("resolve") !== "false");
      const toResolveSet = new Set();
      if (resolveTop) {
        const soonUpcoming = targetList
          .filter((x) => x.status === "Upcoming")
          .sort((a, b) => {
            const ta = a.startMs > 0 ? a.startMs : Number.MAX_SAFE_INTEGER;
            const tb = b.startMs > 0 ? b.startMs : Number.MAX_SAFE_INTEGER;
            return ta - tb;
          });
        const activeFirst = [
          ...targetList.filter((x) => x.status === "Live"),
          ...soonUpcoming
        ];
        for (const item of activeFirst) {
          if (item.linksPtr && toResolveSet.size < 18) {
            toResolveSet.add(item.idx);
          }
        }
      }
      const hlResolveMax = (!isM3uPath && wantHl && resolveTop) ? Math.min(5, Array.isArray(rawHighlights) ? rawHighlights.length : 0) : 0;
      const baseFetchCount = 1 + (wantHl ? 1 : 0) + (wantCh ? 1 : 0) + hlResolveMax;
      const tokenBudget = { rem: Math.max(0, 45 - baseFetchCount - toResolveSet.size) };

      const clientUname = lic.username || lic.clientName || "CLIENT";
      const effectiveMode = resolveEffectiveAccessMode(lic);
      const isAppOnlyPath = url.pathname === "/api/v1/user" || url.pathname === "/v1/user";
      const isBrowserView = isBrowserDirectRequest(request, url, env);
      const isWebCorsProxy =
        url.searchParams.get("web") === "1" ||
        url.searchParams.get("proxy") === "1" ||
        (Boolean(request.headers.get("Origin")) && (request.headers.get("Sec-Fetch-Mode") || "").toLowerCase() === "cors" && !isAuthorizedAdminRequest(request, url, env));
      const mustSealEnvelope =
        effectiveMode === "SEALED" ||
        (effectiveMode === "MASKED_PROXY" && (isAppOnlyPath || (!isM3uPath && isBrowserView)));
      const useMaskedProxy = effectiveMode === "MASKED_PROXY" && !mustSealEnvelope;
      const tokenExpMs = nowMs + 21600000;

      let liveCount = 0;
      let upcomingCount = 0;
      let finishCount = 0;

      // Resolve Live matches first so tokenBudget is never exhausted by far-future/finished items
      const orderedQueue = [
        ...targetList.filter((x) => x.status === "Live"),
        ...targetList.filter((x) => x.status === "Upcoming"),
        ...targetList.filter((x) => x.status !== "Live" && x.status !== "Upcoming")
      ];
      const usedEventIds = new Set();
      const formattedByIdx = new Map();
      await Promise.all(
        orderedQueue.map(async ({ idx, ev, eventName, leagueOrEventName, sportCat, teamA, teamB, dateStr, timeStr, startMs, endMs, status, linksPtr }) => {
          if (status === "Live") liveCount++;
          else if (status === "Upcoming") upcomingCount++;
          else finishCount++;

          let channelsData = [];
          if (toResolveSet.has(idx) && linksPtr) {
            try {
              const sRaw = await fetchUpstreamPath(linksPtr, 15000);
              const sDec = await decryptPlayzPayload(sRaw);
              const arr = safeJsonParse(sDec, []);
              if (Array.isArray(arr)) {
                const resolvedList = await Promise.all(
                  arr.map(async (item, sIdx) => {
                    let obj = item;
                    if (item && typeof item.link === "string" && item.link.trim().startsWith("{")) {
                      obj = safeJsonParse(item.link, item);
                    } else if (item && typeof item.channel === "string" && item.channel.trim().startsWith("{")) {
                      obj = safeJsonParse(item.channel, item);
                    }
                    if (!obj || obj.visible === false) return null;
                    let parsedStream = parsePipeLinkAndHeaders(obj.link, obj);
                    const tObj = parseTokenApiObj(obj.tokenApi);
                    const hasValidHttp = !isDeadOrPlaceholderUrl(parsedStream.cleanUrl);
                    const tokenType = cleanStr(tObj && tObj.type);
                    const hasExpiringQuery = /[?&](?:token|hdnea|exp|expires|auth)=/i.test(parsedStream.cleanUrl);
                    let embedOriginSource = "";

                    if (tObj && (!hasValidHttp || tokenType || hasExpiringQuery)) {
                      const tokEndpoint = cleanStr(tObj.api || tObj.url);
                      const resolvedTok = await resolveTokenApiStream(tObj, tokenBudget);
                      if (resolvedTok && !isDeadOrPlaceholderUrl(resolvedTok)) {
                        parsedStream = parsePipeLinkAndHeaders(resolvedTok, obj);
                        embedOriginSource = tokEndpoint;
                      }
                    } else if (hasValidHttp && isEmbedOrWorkerPage(parsedStream.cleanUrl)) {
                      const pageUrl = parsedStream.cleanUrl;
                      const resolvedEmbed = await resolveTokenApiStream({ api: pageUrl }, tokenBudget);
                      if (resolvedEmbed && !isDeadOrPlaceholderUrl(resolvedEmbed)) {
                        parsedStream = parsePipeLinkAndHeaders(resolvedEmbed, obj);
                        embedOriginSource = pageUrl;
                      }
                    }

                    if (isDeadOrPlaceholderUrl(parsedStream.cleanUrl)) return null;
                    const wrapRes = await resolveAndFilterPlayzWrapper(parsedStream.cleanUrl, tokenBudget);
                    if (wrapRes.blocked) return null;
                    if (wrapRes.cleanUrl && wrapRes.cleanUrl !== parsedStream.cleanUrl) {
                      parsedStream = parsePipeLinkAndHeaders(wrapRes.cleanUrl, obj);
                    }
                    if (isDeadOrPlaceholderUrl(parsedStream.cleanUrl)) return null;

                    if (embedOriginSource && !/playz/i.test(embedOriginSource)) {
                      const om = embedOriginSource.match(/^(https?:\/\/[^/]+)/i);
                      if (om && om[1]) {
                        if (!parsedStream.headers["Referer"]) parsedStream.headers["Referer"] = om[1] + "/";
                        if (!parsedStream.headers["Origin"]) parsedStream.headers["Origin"] = om[1];
                      }
                    }

                    const rawDrm = cleanStr(obj.api) || cleanStr(obj.drmLicense);
                    const chLogoClean = await sanitizeOutputImageUrl(obj.logo, url.origin, tokenExpMs);
                    const isHttpCleartext = parsedStream.cleanUrl.toLowerCase().startsWith("http://");
                    const hasHdrs = Object.keys(parsedStream.headers).length > 0;
                    const needsEdgePlayProxy = useMaskedProxy || isHttpCleartext || wrapRes.forceProxy || (isWebCorsProxy && hasHdrs);

                    if (needsEdgePlayProxy) {
                      const playTok = await signEdgeToken({
                        u: clientUname,
                        url: parsedStream.cleanUrl,
                        hdrs: parsedStream.headers,
                        exp: tokenExpMs
                      });
                      let drmOut = rawDrm;
                      let drmScheme = rawDrm ? "clearkey" : "";
                      if (useMaskedProxy && rawDrm && !/^https?:\/\//i.test(rawDrm) && rawDrm.includes(":")) {
                        const drmTok = await signEdgeToken({
                          u: clientUname,
                          k: rawDrm,
                          exp: tokenExpMs
                        });
                        drmOut = `${url.origin}/v1/drm?t=${encodeURIComponent(drmTok)}`;
                      }
                      const proxiedEntry = {
                        title: cleanDisplayBrand(obj.name || obj.title) || `Server ${sIdx + 1}`,
                        link: `${url.origin}/v1/play?t=${encodeURIComponent(playTok)}`,
                        logo: chLogoClean,
                        type: typeof obj.scheme === "number" ? obj.scheme : (parsedStream.cleanUrl.includes(".mpd") ? 0 : 1),
                        api: drmOut,
                        tokenApi: ""
                      };
                      if (drmScheme) proxiedEntry.drmScheme = drmScheme;
                      return proxiedEntry;
                    } else {
                      // NORMAL JSON (default) or SEALED PLV2 inner payload: standard direct playable JSON
                      const entry = {
                        title: cleanDisplayBrand(obj.name || obj.title) || `Server ${sIdx + 1}`,
                        link: parsedStream.cleanUrl,
                        logo: chLogoClean,
                        type: typeof obj.scheme === "number" ? obj.scheme : (parsedStream.cleanUrl.includes(".mpd") ? 0 : 1),
                        api: rawDrm,
                        tokenApi: ""
                      };
                      if (hasHdrs) {
                        entry.headers = parsedStream.headers;
                        entry.stream_url = parsedStream.streamUrl;
                        if (parsedStream.headers["User-Agent"]) entry.userAgent = parsedStream.headers["User-Agent"];
                        if (parsedStream.headers["Referer"]) entry.referer = parsedStream.headers["Referer"];
                        if (parsedStream.headers["Origin"]) entry.origin = parsedStream.headers["Origin"];
                        if (parsedStream.headers["Cookie"]) entry.cookie = parsedStream.headers["Cookie"];
                      }
                      return entry;
                    }
                  })
                );
                channelsData = resolvedList.filter(Boolean);
              }
            } catch (_) {}
          }

          const rawEvId = Number(ev.id || ev.eventId);
          const prefEvId = Number.isInteger(rawEvId) && rawEvId > 0
            ? rawEvId
            : stableNumericId(linksPtr || `${eventName}|${sportCat}|${dateStr}|${timeStr}`, 100000, 799999999);
          const stableEvId = allocUniqueId(usedEventIds, prefEvId);
          const [eventImg, tAFlag, tBFlag] = await Promise.all([
            sanitizeOutputImageUrl(ev.eventLogo, url.origin, tokenExpMs),
            sanitizeOutputImageUrl(ev.teamAFlag, url.origin, tokenExpMs),
            sanitizeOutputImageUrl(ev.teamBFlag, url.origin, tokenExpMs)
          ]);
          formattedByIdx.set(idx, {
            id: stableEvId,
            title: eventName,
            image: eventImg,
            cat: sportCat || "Sports",
            eventInfo: {
              teamA,
              teamB,
              teamAFlag: tAFlag || eventImg,
              teamBFlag: tBFlag || eventImg,
              eventName: leagueOrEventName,
              isHot: status === "Live" ? "1" : "0",
              Status: status,
              startTime: startMs ? fmtUtc(startMs) : `${dateStr} ${timeStr}`.trim(),
              endTime: endMs ? fmtUtc(endMs) : ""
            },
            channels_data: channelsData
          });
        })
      );
      const formattedEvents = targetList.map((item) => formattedByIdx.get(item.idx)).filter(Boolean);

      const usedHlIds = new Set();
      const cleanHighlights = wantHl
        ? (await Promise.all(
            (Array.isArray(rawHighlights) ? rawHighlights : []).map(async (w, idx) => {
              const h = w && w.highlight ? safeJsonParse(w.highlight, null) : w;
              if (!h || h.visible === false) return null;
              const rawLinksPtr = cleanStr(h.links || h.url || h.videoUrl).replace(/^\/+/, "");
              const hlTitle = cleanDisplayBrand(h.eventName) || "Highlight";
              const hlCat = cleanDisplayBrand(h.category) || "Sports";
              const tA = cleanDisplayBrand(h.teamAName);
              const tB = cleanDisplayBrand(h.teamBName);
              const [img, flA, flB] = await Promise.all([
                sanitizeOutputImageUrl(h.eventLogo, url.origin, tokenExpMs),
                sanitizeOutputImageUrl(h.teamAFlag, url.origin, tokenExpMs),
                sanitizeOutputImageUrl(h.teamBFlag, url.origin, tokenExpMs)
              ]);
              const prefHlId = stableNumericId(rawLinksPtr || `${hlTitle}|${tA}|${tB}|${cleanStr(h.date)}`, 100000, 799999999);
              const outHl = {
                id: allocUniqueId(usedHlIds, prefHlId),
                title: hlTitle,
                image: img,
                cat: hlCat,
                teamA: tA,
                teamB: tB,
                teamAFlag: flA || img,
                teamBFlag: flB || img,
                teamAGoals: cleanStr(h.teamAGoals),
                teamBGoals: cleanStr(h.teamBGoals),
                date: cleanStr(h.date),
                time: cleanStr(h.time)
              };
              let resolvedHlStreams = [];
              if (idx < hlResolveMax && rawLinksPtr && !/^https?:\/\//i.test(rawLinksPtr)) {
                try {
                  const hRaw = await fetchUpstreamPath(rawLinksPtr, 60000);
                  const hDec = await decryptPlayzPayload(hRaw);
                  const hArr = safeJsonParse(hDec, []);
                  if (Array.isArray(hArr)) {
                    for (const hi of hArr) {
                      const ps = parsePipeLinkAndHeaders(hi && hi.link, hi || {});
                      if (!ps.cleanUrl || isDeadOrPlaceholderUrl(ps.cleanUrl)) continue;
                      let linkOut = ps.cleanUrl;
                      if (useMaskedProxy || ps.cleanUrl.toLowerCase().startsWith("http://") || /playz/i.test(ps.cleanUrl) || (isWebCorsProxy && Object.keys(ps.headers).length > 0)) {
                        const tok = await signEdgeToken({ u: clientUname, url: ps.cleanUrl, hdrs: ps.headers, exp: tokenExpMs });
                        linkOut = `${url.origin}/v1/play?t=${encodeURIComponent(tok)}`;
                      }
                      resolvedHlStreams.push({
                        title: cleanDisplayBrand(hi.name || hi.title) || `Highlight`,
                        link: linkOut,
                        type: ps.cleanUrl.includes(".mpd") ? 0 : 1
                      });
                    }
                  }
                } catch (_) {}
              } else if (/^https?:\/\//i.test(rawLinksPtr) && !isDeadOrPlaceholderUrl(rawLinksPtr)) {
                resolvedHlStreams.push({ title: "Highlight", link: rawLinksPtr, type: 1 });
              }
              if (resolvedHlStreams.length > 0) {
                outHl.links = resolvedHlStreams[0].link;
                outHl.channels_data = resolvedHlStreams;
              } else if (!useMaskedProxy && rawLinksPtr && !/\.txt$/i.test(rawLinksPtr)) {
                outHl.links = rawLinksPtr;
              }
              return outHl;
            })
          )).filter(Boolean)
        : [];

      const usedChIds = new Set();
      const cleanChannels = wantCh
        ? (await Promise.all(
            (Array.isArray(rawChannels) ? rawChannels : []).map(async (w) => {
              const c = w && w.cat ? safeJsonParse(w.cat, null) : w;
              if (!c || c.visible === false) return null;
              const chName = cleanDisplayBrand(c.name) || "Channel";
              const chType = cleanStr(c.type) || "live";
              return {
                id: allocUniqueId(usedChIds, stableNumericId(`ch:${chName}|${chType}`, 1000, 89000)),
                name: chName,
                logo: await sanitizeOutputImageUrl(c.logo, url.origin, tokenExpMs),
                type: chType
              };
            })
          )).filter(Boolean)
        : [];

      // Merge Admin Panel KV Custom Matches & Stream Overrides so Buyers/Users always receive future/custom admin matches
      const adminCustomChannels = [];
      try {
        const adminCatalog = await loadAppCloudCatalog(env);
        const hiddenTitles = new Set();
        const adminCustomEvents = [];
        for (const doc of Object.values(adminCatalog || {})) {
          if (doc && doc.itemType === "channel" && doc.payloadJson) {
            const c = safeJsonParse(doc.payloadJson, null);
            if (!c || c.isEnabled === false || c.deleted) continue;
            const chRawStreams = Array.isArray(c.streams) ? c.streams : [];
            const chMappedStreams = (await Promise.all(chRawStreams.map(async (s, sIdx) => {
              if (!s || s.isEnabled === false) return null;
              const decUrl = await decryptPlv1Text(s.url);
              if (!/^https?:\/\//i.test(decUrl)) return null;
              const decDrm = s.drmLicense ? await decryptPlv1Text(s.drmLicense) : "";
              const parsedS = parsePipeLinkAndHeaders(decUrl, s);
              if (useMaskedProxy) {
                const playTok = await signEdgeToken({ u: clientUname, url: parsedS.cleanUrl, hdrs: parsedS.headers, exp: tokenExpMs });
                let maskedDrm = decDrm;
                if (decDrm && !/^https?:\/\//i.test(decDrm) && decDrm.includes(":")) {
                  const drmTok = await signEdgeToken({ u: clientUname, k: decDrm, exp: tokenExpMs });
                  maskedDrm = `${url.origin}/v1/drm?t=${encodeURIComponent(drmTok)}`;
                }
                return {
                  title: cleanDisplayBrand(s.name) || cleanDisplayBrand(c.name) || `Server ${sIdx + 1}`,
                  link: `${url.origin}/v1/play?t=${encodeURIComponent(playTok)}`,
                  logo: cleanHttpsUrl(c.logoUrl),
                  type: parsedS.cleanUrl.includes(".mpd") ? 0 : 1,
                  api: maskedDrm,
                  drmScheme: maskedDrm ? "clearkey" : "",
                  tokenApi: ""
                };
              } else {
                const entry = {
                  title: cleanDisplayBrand(s.name) || cleanDisplayBrand(c.name) || `Server ${sIdx + 1}`,
                  link: parsedS.cleanUrl,
                  logo: cleanHttpsUrl(c.logoUrl),
                  type: parsedS.cleanUrl.includes(".mpd") ? 0 : 1,
                  api: decDrm,
                  tokenApi: ""
                };
                if (Object.keys(parsedS.headers).length > 0) {
                  entry.headers = parsedS.headers;
                  entry.stream_url = parsedS.streamUrl;
                  if (parsedS.headers["User-Agent"]) entry.userAgent = parsedS.headers["User-Agent"];
                  if (parsedS.headers["Referer"]) entry.referer = parsedS.headers["Referer"];
                  if (parsedS.headers["Origin"]) entry.origin = parsedS.headers["Origin"];
                  if (parsedS.headers["Cookie"]) entry.cookie = parsedS.headers["Cookie"];
                }
                return entry;
              }
            }))).filter(Boolean);
            if (chMappedStreams.length > 0) {
              adminCustomChannels.push({
                name: cleanDisplayBrand(c.name) || cleanStr(doc.title) || "Live TV",
                category: cleanStr(c.category) || "LIVE TV",
                logo: cleanHttpsUrl(c.logoUrl),
                streams: chMappedStreams
              });
            }
            continue;
          }
          if (!doc || doc.itemType !== "match" || !doc.payloadJson) continue;
          const m = safeJsonParse(doc.payloadJson, null);
          if (!m || m.isHighlightItem) continue;
          if (m.deleted) {
            if (doc.title) hiddenTitles.add(cleanStr(doc.title).toLowerCase());
            continue;
          }
          const t1 = cleanStr(m.team1Name) || "Team 1";
          const t2 = cleanStr(m.team2Name) || "Team 2";
          const matchTitle = `${t1} vs ${t2}`;
          const hay = `${matchTitle} ${cleanStr(m.tournament)} ${cleanStr(m.sport)}`.toLowerCase();
          if (kw) {
            const tokens = kw.split(/[\s,+]+/).filter(Boolean);
            if (!tokens.every((t) => hay.includes(t))) continue;
          }
          const rawStreams = Array.isArray(m.streams) ? m.streams : [];
          const mappedStreams = (await Promise.all(rawStreams.map(async (s, sIdx) => {
            if (!s || s.isEnabled === false) return null;
            const decUrl = await decryptPlv1Text(s.url);
            if (!/^https?:\/\//i.test(decUrl)) return null;
            const decDrm = s.drmLicense ? await decryptPlv1Text(s.drmLicense) : "";
            const parsedS = parsePipeLinkAndHeaders(decUrl, s);
            if (useMaskedProxy) {
              const playTok = await signEdgeToken({ u: clientUname, url: parsedS.cleanUrl, hdrs: parsedS.headers, exp: tokenExpMs });
              let maskedDrm = decDrm;
              if (decDrm && !/^https?:\/\//i.test(decDrm) && decDrm.includes(":")) {
                const drmTok = await signEdgeToken({ u: clientUname, k: decDrm, exp: tokenExpMs });
                maskedDrm = `${url.origin}/v1/drm?t=${encodeURIComponent(drmTok)}`;
              }
              return {
                title: cleanDisplayBrand(s.name) || `Server ${sIdx + 1}`,
                link: `${url.origin}/v1/play?t=${encodeURIComponent(playTok)}`,
                logo: cleanHttpsUrl(m.bannerImageUrl),
                type: parsedS.cleanUrl.includes(".mpd") ? 0 : 1,
                api: maskedDrm,
                drmScheme: maskedDrm ? "clearkey" : "",
                tokenApi: ""
              };
            } else {
              const entry = {
                title: cleanDisplayBrand(s.name) || `Server ${sIdx + 1}`,
                link: parsedS.cleanUrl,
                logo: cleanHttpsUrl(m.bannerImageUrl),
                type: parsedS.cleanUrl.includes(".mpd") ? 0 : 1,
                api: decDrm,
                tokenApi: ""
              };
              if (Object.keys(parsedS.headers).length > 0) {
                entry.headers = parsedS.headers;
                entry.stream_url = parsedS.streamUrl;
                if (parsedS.headers["User-Agent"]) entry.userAgent = parsedS.headers["User-Agent"];
                if (parsedS.headers["Referer"]) entry.referer = parsedS.headers["Referer"];
                if (parsedS.headers["Origin"]) entry.origin = parsedS.headers["Origin"];
                if (parsedS.headers["Cookie"]) entry.cookie = parsedS.headers["Cookie"];
              }
              return entry;
            }
          }))).filter(Boolean);

          const stRaw = String(m.status || "LIVE").toUpperCase();
          const stMapped = stRaw === "LIVE" ? "Live" : (stRaw === "FINISHED" ? "Finish" : "Upcoming");
          const sMs = Number(m.startTimeEpochMs) || 0;
          const [adImg, adFl1, adFl2] = await Promise.all([
            sanitizeOutputImageUrl(m.bannerImageUrl, url.origin, tokenExpMs),
            sanitizeOutputImageUrl(m.team1FlagUrl, url.origin, tokenExpMs),
            sanitizeOutputImageUrl(m.team2FlagUrl, url.origin, tokenExpMs)
          ]);
          adminCustomEvents.push({
            id: allocUniqueId(usedEventIds, stableNumericId(`admin:${doc.id || matchTitle}`, 900000000, 99999999)),
            title: matchTitle,
            image: adImg || adFl1,
            cat: cleanDisplayBrand(m.sport) || cleanDisplayBrand(m.tournament) || "Sports",
            eventInfo: {
              teamA: t1,
              teamB: t2,
              teamAFlag: adFl1,
              teamBFlag: adFl2,
              eventName: cleanStr(m.tournament) || matchTitle,
              isHot: m.isPinned || stMapped === "Live" ? "1" : "0",
              Status: stMapped,
              startTime: sMs > 0 ? fmtUtc(sMs) : (cleanStr(m.matchTime) || "Live Now"),
              endTime: ""
            },
            channels_data: mappedStreams
          });
        }
        if (hiddenTitles.size > 0) {
          for (let i = formattedEvents.length - 1; i >= 0; i--) {
            if (hiddenTitles.has(cleanStr(formattedEvents[i].title).toLowerCase())) {
              formattedEvents.splice(i, 1);
            }
          }
        }
        if (adminCustomEvents.length > 0 && (!lic.maxEvents || lic.maxEvents <= 0 || formattedEvents.length < lic.maxEvents)) {
          for (const ae of adminCustomEvents) {
            const aeTitle = cleanStr(ae.title).toLowerCase();
            const existingIdx = formattedEvents.findIndex((e) => cleanStr(e.title).toLowerCase() === aeTitle);
            if (existingIdx >= 0) {
              formattedEvents[existingIdx] = {
                ...formattedEvents[existingIdx],
                ...ae,
                channels_data: ae.channels_data.length > 0 ? ae.channels_data : formattedEvents[existingIdx].channels_data
              };
            } else {
              formattedEvents.unshift(ae);
              if (ae.eventInfo.Status === "Live") liveCount++;
              else if (ae.eventInfo.Status === "Upcoming") upcomingCount++;
              else finishCount++;
            }
          }
        }
      } catch (_) {}

      if (isM3uPath) {
        const cleanAttr = (v) => String(v || "").replace(/[\r\n]+/g, " ").replace(/"/g, "'").trim();
        const cleanLineVal = (v) => String(v || "").replace(/[\r\n]+/g, " ").trim();
        const m3uLines = [
          `#EXTM3U`,
          `# PlayLive API M3U Playlist | User: ${cleanLineVal(clientUname)} | Plan: ${cleanLineVal(lic.planName || "30 Days Plan")}`
        ];
        const appendM3uEntry = async (ch, groupTitle, displayTitle, fallbackLogo) => {
          if (!ch || !ch.link || !/^https?:\/\//i.test(ch.link)) return;
          const hdrs = (ch.headers && typeof ch.headers === "object") ? { ...ch.headers } : {};
          if (ch.userAgent && !hdrs["User-Agent"]) hdrs["User-Agent"] = ch.userAgent;
          if (ch.referer && !hdrs["Referer"]) hdrs["Referer"] = ch.referer;
          if (ch.origin && !hdrs["Origin"]) hdrs["Origin"] = ch.origin;
          if (ch.cookie && !hdrs["Cookie"]) hdrs["Cookie"] = ch.cookie;

          const logoVal = cleanAttr(ch.logo || fallbackLogo || "");
          const grpVal = cleanAttr(groupTitle || "Live Sports");
          const titleVal = cleanLineVal(displayTitle || ch.title || "Live Stream");
          const drmVal = cleanLineVal(ch.api || "");
          const hasCookie = Boolean(hdrs["Cookie"]);

          // FalconCast & many IPTV players do not parse #EXTVLCOPT:http-cookie; route Cookie streams through /v1/play
          let outUrl = cleanLineVal(ch.link);
          let proxiedViaEdge = useMaskedProxy;
          if (!useMaskedProxy && hasCookie) {
            const playTok = await signEdgeToken({ u: clientUname, url: ch.link, hdrs, exp: tokenExpMs });
            outUrl = `${url.origin}/v1/play?t=${encodeURIComponent(playTok)}`;
            proxiedViaEdge = true;
          }

          m3uLines.push(`#EXTINF:-1 tvg-logo="${logoVal}" group-title="${grpVal}",${titleVal}`);
          if (drmVal) {
            m3uLines.push(`#KODIPROP:inputstream.adaptive.license_type=${cleanLineVal(ch.drmScheme) || "clearkey"}`);
            m3uLines.push(`#KODIPROP:inputstream.adaptive.license_key=${drmVal}`);
          }
          if (!proxiedViaEdge) {
            if (hdrs["User-Agent"]) m3uLines.push(`#EXTVLCOPT:http-user-agent=${cleanLineVal(hdrs["User-Agent"])}`);
            if (hdrs["Referer"]) m3uLines.push(`#EXTVLCOPT:http-referer=${cleanLineVal(hdrs["Referer"])}`);
            if (hdrs["Origin"]) m3uLines.push(`#EXTVLCOPT:http-origin=${cleanLineVal(hdrs["Origin"])}`);
          }
          m3uLines.push(outUrl);
        };

        const liveEvents = formattedEvents.filter((e) => e && e.eventInfo?.Status === "Live" && Array.isArray(e.channels_data) && e.channels_data.length > 0);
        const upcomingEvents = formattedEvents.filter((e) => e && e.eventInfo?.Status === "Upcoming" && Array.isArray(e.channels_data) && e.channels_data.length > 0);
        const otherEvents = formattedEvents.filter((e) => e && e.eventInfo?.Status !== "Live" && e.eventInfo?.Status !== "Upcoming" && Array.isArray(e.channels_data) && e.channels_data.length > 0);

        for (const ev of liveEvents) {
          const grp = `LIVE: ${ev.title}`;
          for (const ch of ev.channels_data) {
            await appendM3uEntry(ch, grp, `${ev.title} - ${ch.title || "Stream"}`, ev.image || ev.eventInfo?.teamAFlag);
          }
        }
        if (wantCh && adminCustomChannels.length > 0) {
          for (const c of adminCustomChannels) {
            const grp = `TV: ${c.category || "LIVE TV"}`;
            for (const s of c.streams) {
              const sLabel = s.title && s.title !== c.name ? `${c.name} (${s.title})` : c.name;
              await appendM3uEntry(s, grp, sLabel, c.logo);
            }
          }
        }
        for (const ev of upcomingEvents) {
          const grp = `UPCOMING: ${ev.title}`;
          for (const ch of ev.channels_data) {
            await appendM3uEntry(ch, grp, `${ev.title} - ${ch.title || "Stream"}`, ev.image || ev.eventInfo?.teamAFlag);
          }
        }
        for (const ev of otherEvents) {
          const grp = `REPLAY: ${ev.title}`;
          for (const ch of ev.channels_data) {
            await appendM3uEntry(ch, grp, `${ev.title} - ${ch.title || "Stream"}`, ev.image || ev.eventInfo?.teamAFlag);
          }
        }

        return new Response(m3uLines.join("\n") + "\n", {
          status: 200,
          headers: {
            "Access-Control-Allow-Origin": "*",
            "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
            "Access-Control-Allow-Headers": "Content-Type, Authorization, X-Api-Key, X-Username, X-App-Package",
            "Content-Type": "audio/x-mpegurl; charset=utf-8",
            "Content-Disposition": 'inline; filename="playlist.m3u"',
            "Cache-Control": "no-store"
          }
        });
      }

      const updatedStr = fmtUtc(nowMs);
      const responsePayload = {
        NAME: `${lic.clientAppTitle || "PlayLive"} API (Live)`,
        USERNAME: clientUname,
        PLAN: lic.planName || "30 Days Plan",
        EXPIRES_AT: lic.expiresAtEpochMs ? new Date(lic.expiresAtEpochMs).toISOString() : "Unlimited",
        DAYS_REMAINING: daysRemaining,
        maxEvents: Number(lic.maxEvents) || 0,
        includeHighlights: wantHl,
        includeChannels: wantCh,
        "Last update time": updatedStr,
        LastUpdateTime: updatedStr,
        Live: String(liveCount).padStart(2, "0"),
        Upcoming: String(upcomingCount).padStart(2, "0"),
        Finish: String(finishCount).padStart(2, "0"),
        events: formattedEvents,
        highlights: cleanHighlights,
        channels: cleanChannels
      };

      if (mustSealEnvelope) {
        const sealed = await encryptPlv2Json(responsePayload);
        return jsonResponse({
          status: "ok",
          shield: "PLAYLIVE_SEALED_V2",
          format: "PLV2",
          username: clientUname,
          plan: lic.planName || "30 Days Plan",
          expiresAt: lic.expiresAtEpochMs ? new Date(lic.expiresAtEpochMs).toISOString() : "Unlimited",
          accessMode: effectiveMode,
          notice: isBrowserView
            ? "Browser inspection disabled. Data is AES-128-CBC Sealed (PLV2)."
            : "End-to-End Sealed PLV2 Stream Vault.",
          payload: sealed
        });
      }

      return jsonResponse(responsePayload);
    }

    if (url.pathname === "/v1/events" || url.pathname === "/v1/highlights" || url.pathname === "/v1/channels") {
      return jsonResponse({
        status: "ok",
        message: "Use /api/v1/user?username=" + encodeURIComponent(lic.username || lic.clientName)
      });
    }

    return jsonResponse({ status: "error", message: "Unknown endpoint" }, 404);
  }
};
