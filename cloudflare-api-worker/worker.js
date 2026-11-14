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

const FIRESTORE_PROJECT_ID = "gen-lang-client-0906457422";
const FIRESTORE_DB_ID = "ai-studio-android-newapk-58097b75-65e0-474e-b30f-f9b6469d8bb7";
const KV_CLIENTS_KEY = "playlive_clients_registry_v1";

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

const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization, X-Api-Key, X-Username, X-App-Package",
  "Content-Type": "application/json; charset=utf-8"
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

async function fetchUpstreamPath(relPath) {
  const cleanRel = (relPath || "").replace(/^\/+/, "");
  const r = await fetch(UPSTREAM_DIRECT + cleanRel, {
    headers: { "User-Agent": "okhttp/4.12.0" }
  });
  if (!r.ok) return null;
  return await r.text();
}

// Initial Seed Clients (stored & updated dynamically in CLIENTS_KV once KV is bound)
const BUILTIN_CLIENTS = {
  ATV: {
    isApiClientLicense: true,
    username: "ATV",
    clientName: "ATV",
    clientAppTitle: "ATV Sports",
    allowedPackage: "*",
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

async function loadKvRegistry(env) {
  if (!env || !env.CLIENTS_KV) return null;
  const raw = await env.CLIENTS_KV.get(KV_CLIENTS_KEY);
  if (raw) {
    try {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) return parsed;
    } catch (_) {}
  }
  const seeded = JSON.parse(JSON.stringify(BUILTIN_CLIENTS));
  await env.CLIENTS_KV.put(KV_CLIENTS_KEY, JSON.stringify(seeded));
  return seeded;
}

async function saveKvRegistry(env, registry) {
  if (!env || !env.CLIENTS_KV) return false;
  await env.CLIENTS_KV.put(KV_CLIENTS_KEY, JSON.stringify(registry));
  return true;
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

// ============================================================================
// TELEGRAM BOT ADMIN ENGINE
// ============================================================================
async function tgApi(env, method, body) {
  const token = (env.TELEGRAM_BOT_TOKEN || "").trim();
  if (!token) return { ok: false, description: "TELEGRAM_BOT_TOKEN not configured" };
  const r = await fetch(`https://api.telegram.org/bot${token}/${method}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body)
  });
  return await r.json();
}

function escapeHtml(s) {
  return String(s || "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

function formatClientSummaryLine(c, nowMs) {
  const isSusp = c.status === "SUSPENDED";
  const isExp = c.expiresAtEpochMs && nowMs > c.expiresAtEpochMs;
  const icon = isSusp ? "🔴" : isExp ? "🟡" : "🟢";
  const remMs = c.expiresAtEpochMs ? Math.max(0, c.expiresAtEpochMs - nowMs) : 0;
  const remDays = c.expiresAtEpochMs ? Math.ceil(remMs / 86400000) : 9999;
  const remHours = c.expiresAtEpochMs ? Math.ceil(remMs / 3600000) : 9999;
  const remTxt = isSusp ? "OFF" : isExp ? "Expired" : (remHours <= 48 ? `${remHours}h left` : `${remDays}d left`);
  const priceTxt = c.pricePaid ? ` • ৳${c.pricePaid}` : "";
  const filterTxt = c.matchFilter ? ` 🎯[${c.matchFilter}]` : "";
  return `${icon} <code>${escapeHtml(c.username)}</code> — ${escapeHtml(c.planName || "Plan")} (${remTxt})${priceTxt}${escapeHtml(filterTxt)}`;
}

function buildClientForwardMessage(origin, c) {
  const base = origin.replace(/\/+$/, "");
  const u = c.username;
  const expStr = c.expiresAtEpochMs ? new Date(c.expiresAtEpochMs).toISOString().slice(0, 10) : "Lifetime";
  return [
    `✅ <b>Your Live Sports API is Ready!</b>`,
    ``,
    `🔑 <b>Username:</b> <code>${escapeHtml(u)}</code>`,
    `📦 <b>Plan:</b> ${escapeHtml(c.planName || "30 Days Plan")}`,
    `📅 <b>Valid Until:</b> ${expStr}`,
    c.matchFilter ? `🎯 <b>Match Only:</b> ${escapeHtml(c.matchFilter)}` : ``,
    ``,
    `🌐 <b>Website Link:</b>`,
    `<code>${base}/api/v1/user.json?username=${escapeHtml(u)}</code>`,
    ``,
    `📱 <b>App Link:</b>`,
    `<code>${base}/api/v1/user?username=${escapeHtml(u)}</code>`
  ].filter(Boolean).join("\n");
}

function adminMainKeyboard() {
  return {
    inline_keyboard: [
      [
        { text: "📋 সব ক্লায়েন্ট (List)", callback_data: "cmd:list" },
        { text: "📊 আয় ও হিসাব (Stats)", callback_data: "cmd:stats" }
      ],
      [
        { text: "🎁 ট্রায়াল গাইড", callback_data: "cmd:help_trial" },
        { text: "➕ নতুন/রিনিউ গাইড", callback_data: "cmd:help_new" }
      ]
    ]
  };
}

function clientActionKeyboard(c) {
  const u = c.username;
  const isSusp = c.status === "SUSPENDED";
  return {
    inline_keyboard: [
      [
        { text: isSusp ? "▶ চালু করুন (ON)" : "⛔ বন্ধ করুন (OFF)", callback_data: `${isSusp ? "on" : "off"}:${u}` },
        { text: "🔄 +৩০ দিন (Full)", callback_data: `renew30:${u}` }
      ],
      [
        { text: "📦 ক্লায়েন্ট মেসেজ", callback_data: `msg:${u}` },
        { text: "🗑 ডিলিট", callback_data: `del:${u}` }
      ]
    ]
  };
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

    const reg = await loadKvRegistry(env);
    const nowMs = Date.now();

    if (data === "cmd:list") {
      const list = Object.values(reg);
      const lines = list.map((c) => formatClientSummaryLine(c, nowMs));
      const buttons = list.slice(0, 12).map((c) => ([
        { text: `${c.status === "SUSPENDED" ? "🔴" : "🟢"} ${c.username}`, callback_data: `info:${c.username}` },
        { text: c.status === "SUSPENDED" ? "▶ ON" : "⛔ OFF", callback_data: `${c.status === "SUSPENDED" ? "on" : "off"}:${c.username}` },
        { text: "+30d", callback_data: `renew30:${c.username}` }
      ]));
      await tgApi(env, "sendMessage", {
        chat_id: chatId,
        text: `📋 <b>মোট ক্লায়েন্ট: ${list.length} জন</b>\n\n${lines.join("\n") || "কোনো ক্লায়েন্ট নেই"}`,
        parse_mode: "HTML",
        reply_markup: { inline_keyboard: buttons }
      });
      return;
    }

    if (data === "cmd:stats") {
      const list = Object.values(reg);
      const activePaid = list.filter((c) => c.status === "ACTIVE" && (!c.expiresAtEpochMs || nowMs <= c.expiresAtEpochMs) && !c.matchFilter && (c.pricePaid > 0 || !String(c.planName || "").toLowerCase().includes("trial")));
      const activeTrial = list.filter((c) => c.status === "ACTIVE" && (!c.expiresAtEpochMs || nowMs <= c.expiresAtEpochMs) && (c.matchFilter || String(c.planName || "").toLowerCase().includes("trial")));
      const suspended = list.filter((c) => c.status === "SUSPENDED");
      const expired = list.filter((c) => c.status === "ACTIVE" && c.expiresAtEpochMs && nowMs > c.expiresAtEpochMs);
      const totalRevenue = list.reduce((sum, c) => sum + (Number(c.pricePaid) || 0), 0);
      await tgApi(env, "sendMessage", {
        chat_id: chatId,
        text: [
          `📊 <b>PlayLive ব্যবসা রিপোর্ট</b>`,
          ``,
          `👥 <b>মোট ক্লায়েন্ট:</b> ${list.length} জন`,
          `💎 <b>চালু পেইড ক্লায়েন্ট:</b> ${activePaid.length} জন`,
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

    if (data === "cmd:help_trial") {
      await tgApi(env, "sendMessage", {
        chat_id: chatId,
        text: [
          `🎁 <b>১ সেকেন্ডে ট্রায়াল তৈরি কমান্ড:</b>`,
          ``,
          `• ১ ম্যাচ ট্রায়াল (২৪ ঘণ্টা):`,
          `<code>/trial TEST1 brazil</code>`,
          `<code>/trial INDPAK pakistan india</code>`,
          ``,
          `• সব ম্যাচ ট্রায়াল (২৪ ঘণ্টা):`,
          `<code>/trial DEMO1</code>`
        ].join("\n"),
        parse_mode: "HTML"
      });
      return;
    }

    if (data === "cmd:help_new") {
      await tgApi(env, "sendMessage", {
        chat_id: chatId,
        text: [
          `➕ <b>নতুন পেইড ক্লায়েন্ট ও কন্ট্রোল কমান্ড:</b>`,
          ``,
          `• ৩০ দিনের ফুল প্যাক + টাকা হিসাব:`,
          `<code>/new RAHIM 30 1200</code>`,
          `• ৭ দিনের প্যাক:`,
          `<code>/new KARIM 7 400</code>`,
          `• সাথে সাথে বন্ধ: <code>/off RAHIM</code>`,
          `• সাথে সাথে চালু: <code>/on RAHIM</code>`,
          `• মেয়াদ +৩০ দিন: <code>/renew RAHIM 30 1200</code>`,
          `• ডিটেইলস ও বাটন: <code>/info RAHIM</code>`
        ].join("\n"),
        parse_mode: "HTML"
      });
      return;
    }

    const [act, unameRaw] = data.split(":");
    const uname = sanitizeUsername(unameRaw);
    const client = reg[uname];
    if (!client) {
      await tgApi(env, "sendMessage", { chat_id: chatId, text: `❌ ক্লায়েন্ট <code>${escapeHtml(uname)}</code> পাওয়া যায়নি।`, parse_mode: "HTML" });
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
        text: `⛔ <code>${escapeHtml(uname)}</code> সাথে সাথে <b>বন্ধ (SUSPENDED)</b> করা হয়েছে!`,
        parse_mode: "HTML",
        reply_markup: clientActionKeyboard(client)
      });
    } else if (act === "on") {
      client.status = "ACTIVE";
      await saveKvRegistry(env, reg);
      await tgApi(env, "sendMessage", {
        chat_id: chatId,
        text: `▶ <code>${escapeHtml(uname)}</code> আবার <b>চালু (ACTIVE)</b> করা হয়েছে!`,
        parse_mode: "HTML",
        reply_markup: clientActionKeyboard(client)
      });
    } else if (act === "renew30") {
      const baseMs = Math.max(nowMs, client.expiresAtEpochMs || nowMs);
      client.status = "ACTIVE";
      client.planName = "30 Days Plan";
      client.matchFilter = "";
      client.maxEvents = 0;
      client.includeHighlights = true;
      client.includeChannels = true;
      client.expiresAtEpochMs = baseMs + 30 * 86400000;
      await saveKvRegistry(env, reg);
      await tgApi(env, "sendMessage", {
        chat_id: chatId,
        text: `✅ <code>${escapeHtml(uname)}</code> <b>+৩০ দিন ফুল প্যাক</b> রিনিউ করা হয়েছে!\n\n${buildClientForwardMessage(origin, client)}`,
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
        parse_mode: "HTML"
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

  const reg = await loadKvRegistry(env);
  const nowMs = Date.now();
  const parts = text.split(/\s+/);
  const cmd = parts[0].split("@")[0].toLowerCase();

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
        `📌 <b>দ্রুত কমান্ড:</b>`,
        `• <code>/new RAHIM 30 1200</code> — ৩০ দিন (৳১২০০)`,
        `• <code>/trial TEST1 brazil</code> — ২৪ঘণ্টা ১-ম্যাচ ট্রায়াল`,
        `• <code>/off ATV</code> বা <code>/on ATV</code> — বন্ধ / চালু`,
        `• <code>/renew ATV 30 1200</code> — +৩০ দিন বাড়ানো`,
        `• <code>/info ATV</code> — লিংক ও বাটন`,
        `• <code>/list</code> — সব ক্লায়েন্ট • <code>/stats</code> — আয় হিসাব`
      ].join("\n"),
      parse_mode: "HTML",
      reply_markup: adminMainKeyboard()
    });
    return;
  }

  if (cmd === "/list") {
    const list = Object.values(reg);
    const lines = list.map((c) => formatClientSummaryLine(c, nowMs));
    const buttons = list.slice(0, 12).map((c) => ([
      { text: `${c.status === "SUSPENDED" ? "🔴" : "🟢"} ${c.username}`, callback_data: `info:${c.username}` },
      { text: c.status === "SUSPENDED" ? "▶ ON" : "⛔ OFF", callback_data: `${c.status === "SUSPENDED" ? "on" : "off"}:${c.username}` },
      { text: "+30d", callback_data: `renew30:${c.username}` }
    ]));
    await tgApi(env, "sendMessage", {
      chat_id: chatId,
      text: `📋 <b>মোট ক্লায়েন্ট: ${list.length} জন</b>\n\n${lines.join("\n") || "কোনো ক্লায়েন্ট নেই"}`,
      parse_mode: "HTML",
      reply_markup: { inline_keyboard: buttons }
    });
    return;
  }

  if (cmd === "/stats") {
    const list = Object.values(reg);
    const activePaid = list.filter((c) => c.status === "ACTIVE" && (!c.expiresAtEpochMs || nowMs <= c.expiresAtEpochMs) && !c.matchFilter && (c.pricePaid > 0 || !String(c.planName || "").toLowerCase().includes("trial")));
    const activeTrial = list.filter((c) => c.status === "ACTIVE" && (!c.expiresAtEpochMs || nowMs <= c.expiresAtEpochMs) && (c.matchFilter || String(c.planName || "").toLowerCase().includes("trial")));
    const suspended = list.filter((c) => c.status === "SUSPENDED");
    const expired = list.filter((c) => c.status === "ACTIVE" && c.expiresAtEpochMs && nowMs > c.expiresAtEpochMs);
    const totalRevenue = list.reduce((sum, c) => sum + (Number(c.pricePaid) || 0), 0);
    await tgApi(env, "sendMessage", {
      chat_id: chatId,
      text: [
        `📊 <b>PlayLive ব্যবসা রিপোর্ট</b>`,
        ``,
        `👥 <b>মোট ক্লায়েন্ট:</b> ${list.length} জন`,
        `💎 <b>চালু পেইড ক্লায়েন্ট:</b> ${activePaid.length} জন`,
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

  if (cmd === "/new") {
    const uname = sanitizeUsername(parts[1]);
    if (!uname) {
      await tgApi(env, "sendMessage", { chat_id: chatId, text: "ব্যবহার: <code>/new RAHIM 30 1200</code> অথবা <code>/new TEST1 1 0 brazil</code>", parse_mode: "HTML" });
      return;
    }
    const days = Math.max(1, parseInt(parts[2] || "30", 10) || 30);
    const pricePaid = Math.max(0, parseInt(parts[3] || "0", 10) || 0);
    const filter = parts.slice(4).join(" ").trim();
    const client = {
      isApiClientLicense: true,
      username: uname,
      clientName: uname,
      clientAppTitle: `${uname} Sports`,
      allowedPackage: "*",
      planName: days === 1 ? (filter ? "24 Hours Single-Match Trial" : "24 Hours Trial") : `${days} Days Plan`,
      pricePaid,
      status: "ACTIVE",
      matchFilter: filter,
      maxEvents: filter ? 1 : 0,
      includeHighlights: !filter,
      includeChannels: !filter,
      createdAtEpochMs: nowMs,
      expiresAtEpochMs: nowMs + days * 86400000
    };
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
      await tgApi(env, "sendMessage", { chat_id: chatId, text: "ব্যবহার: <code>/trial TEST1 brazil</code> অথবা <code>/trial INDPAK pakistan india</code>", parse_mode: "HTML" });
      return;
    }
    const filter = parts.slice(2).join(" ").trim();
    const client = {
      isApiClientLicense: true,
      username: uname,
      clientName: uname,
      clientAppTitle: `${uname} Trial`,
      allowedPackage: "*",
      planName: filter ? "24 Hours Single-Match Trial" : "24 Hours Trial",
      pricePaid: 0,
      status: "ACTIVE",
      matchFilter: filter,
      maxEvents: filter ? 1 : 0,
      includeHighlights: !filter,
      includeChannels: !filter,
      createdAtEpochMs: nowMs,
      expiresAtEpochMs: nowMs + 86400000
    };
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
      await tgApi(env, "sendMessage", { chat_id: chatId, text: `❌ ক্লায়েন্ট পাওয়া যায়নি। <code>/list</code> দেখে নাম দিন।`, parse_mode: "HTML" });
      return;
    }
    reg[uname].status = "SUSPENDED";
    await saveKvRegistry(env, reg);
    await tgApi(env, "sendMessage", {
      chat_id: chatId,
      text: `⛔ <code>${escapeHtml(uname)}</code> সাথে সাথে <b>বন্ধ (SUSPENDED)</b> করা হয়েছে!`,
      parse_mode: "HTML",
      reply_markup: clientActionKeyboard(reg[uname])
    });
    return;
  }

  if (cmd === "/on" || cmd === "/activate") {
    const uname = sanitizeUsername(parts[1]);
    if (!uname || !reg[uname]) {
      await tgApi(env, "sendMessage", { chat_id: chatId, text: `❌ ক্লায়েন্ট পাওয়া যায়নি। <code>/list</code> দেখে নাম দিন।`, parse_mode: "HTML" });
      return;
    }
    reg[uname].status = "ACTIVE";
    await saveKvRegistry(env, reg);
    await tgApi(env, "sendMessage", {
      chat_id: chatId,
      text: `▶ <code>${escapeHtml(uname)}</code> আবার <b>চালু (ACTIVE)</b> করা হয়েছে!`,
      parse_mode: "HTML",
      reply_markup: clientActionKeyboard(reg[uname])
    });
    return;
  }

  if (cmd === "/renew") {
    const uname = sanitizeUsername(parts[1]);
    if (!uname || !reg[uname]) {
      await tgApi(env, "sendMessage", { chat_id: chatId, text: `❌ ক্লায়েন্ট পাওয়া যায়নি। ব্যবহার: <code>/renew ATV 30 1200</code>`, parse_mode: "HTML" });
      return;
    }
    const days = Math.max(1, parseInt(parts[2] || "30", 10) || 30);
    const addPrice = Math.max(0, parseInt(parts[3] || "0", 10) || 0);
    const c = reg[uname];
    const baseMs = Math.max(nowMs, c.expiresAtEpochMs || nowMs);
    c.status = "ACTIVE";
    c.planName = `${days} Days Plan`;
    c.matchFilter = "";
    c.maxEvents = 0;
    c.includeHighlights = true;
    c.includeChannels = true;
    c.pricePaid = (Number(c.pricePaid) || 0) + addPrice;
    c.expiresAtEpochMs = baseMs + days * 86400000;
    await saveKvRegistry(env, reg);
    await tgApi(env, "sendMessage", {
      chat_id: chatId,
      text: `✅ <code>${escapeHtml(uname)}</code> +${days} দিন রিনিউ হয়েছে!${addPrice ? ` (+৳${addPrice})` : ""}\n\n${buildClientForwardMessage(origin, c)}`,
      parse_mode: "HTML",
      reply_markup: clientActionKeyboard(c)
    });
    return;
  }

  if (cmd === "/info") {
    const uname = sanitizeUsername(parts[1]);
    if (!uname || !reg[uname]) {
      await tgApi(env, "sendMessage", { chat_id: chatId, text: `❌ ক্লায়েন্ট পাওয়া যায়নি।`, parse_mode: "HTML" });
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

  if (cmd === "/del" || cmd === "/delete") {
    const uname = sanitizeUsername(parts[1]);
    if (!uname || !reg[uname]) {
      await tgApi(env, "sendMessage", { chat_id: chatId, text: `❌ ক্লায়েন্ট পাওয়া যায়নি।`, parse_mode: "HTML" });
      return;
    }
    delete reg[uname];
    await saveKvRegistry(env, reg);
    await tgApi(env, "sendMessage", {
      chat_id: chatId,
      text: `🗑 ক্লায়েন্ট <code>${escapeHtml(uname)}</code> ডিলিট করা হয়েছে।`,
      parse_mode: "HTML"
    });
    return;
  }

  await tgApi(env, "sendMessage", {
    chat_id: chatId,
    text: `অজানা কমান্ড! মেনু দেখতে <code>/menu</code> লিখুন।`,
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

    // Telegram Webhook Endpoint
    if (url.pathname === "/telegram/webhook" && request.method === "POST") {
      try {
        const update = await request.json();
        await handleTelegramUpdate(update, env || {}, url.origin);
      } catch (_) {}
      return jsonResponse({ ok: true });
    }

    if (!url.pathname.startsWith("/api/") && !url.pathname.startsWith("/v1") && env && env.ASSETS) {
      return env.ASSETS.fetch(request);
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
        version: "3.0.0"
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
        planName: lic.planName || "30 Days Plan",
        expiresAtEpochMs: lic.expiresAtEpochMs,
        daysRemaining
      });
    }

    if (
      url.pathname === "/api/v1/user" ||
      url.pathname === "/api/v1/user.json" ||
      url.pathname === "/v1/user" ||
      url.pathname === "/v1/user.json"
    ) {
      const wantHl = lic.includeHighlights !== false;
      const wantCh = lic.includeChannels !== false;
      const [evRaw, hlRaw, chRaw] = await Promise.all([
        fetchUpstreamPath("events.txt"),
        wantHl ? fetchUpstreamPath("highlights.txt") : Promise.resolve(""),
        wantCh ? fetchUpstreamPath("Categories.txt") : Promise.resolve("")
      ]);
      const [evStr, hlStr, chStr] = await Promise.all([
        decryptPlayzPayload(evRaw),
        wantHl ? decryptPlayzPayload(hlRaw) : Promise.resolve("[]"),
        wantCh ? decryptPlayzPayload(chRaw) : Promise.resolve("[]")
      ]);
      const rawEvents = evStr ? JSON.parse(evStr) : [];
      const rawHighlights = hlStr ? JSON.parse(hlStr) : [];
      const rawChannels = chStr ? JSON.parse(chStr) : [];

      const nowMs = Date.now();
      const parsed = rawEvents
        .map((w, idx) => {
          const ev = w.event ? JSON.parse(w.event) : w;
          if (ev.visible === false) return null;
          const startMs = parseUtcEpoch(ev.date, ev.time);
          const evName = `${ev.eventName || ""} ${ev.category || ""}`.toLowerCase();
          const isCricket = evName.includes("cricket") || evName.includes("ipl") || evName.includes("psl") || evName.includes("bpl") || evName.includes("bbl") || evName.includes("big bash") || evName.includes("asia cup") || evName.includes("odi") || evName.includes("test");
          const isShortCricket = isCricket && /t10|t20|ipl|psl|bpl|big bash|bbl|cpl|lpl|sa20|ilt20|hundred|blast/i.test(evName);
          const defaultDurMs = isCricket
            ? (evName.includes("t10") ? 210 : isShortCricket ? 360 : 600) * 60000
            : 240 * 60000;
          const durMs = Math.max((ev.duration || 0) * 60000, defaultDurMs);
          const parsedEndMs = (ev.end_date && ev.end_time) ? parseUtcEpoch(ev.end_date, ev.end_time) : 0;
          const endMs = startMs > 0 ? Math.max(parsedEndMs || 0, startMs + durMs) : (parsedEndMs || 0);
          const liveStartMs = startMs > 1800000 ? startMs - 1800000 : startMs;
          const status = startMs > 0 && nowMs >= liveStartMs && nowMs <= endMs
            ? "Live"
            : startMs > nowMs
            ? "Upcoming"
            : endMs > 0 && nowMs > endMs
            ? "Finish"
            : "Live";
          return { idx, ev, startMs, endMs, status };
        })
        .filter(Boolean);

      let targetList = parsed;
      const kw = (lic.matchFilter || "").trim().toLowerCase();
      if (kw) {
        const tokens = kw.split(/[\s,+]+/).filter(Boolean);
        const matched = parsed.filter(({ ev }) => {
          const hay = `${ev.eventName || ""} ${ev.category || ""} ${ev.teamAName || ""} ${ev.teamBName || ""}`.toLowerCase();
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
        const activeFirst = [
          ...targetList.filter((x) => x.status === "Live"),
          ...targetList.filter((x) => x.status === "Upcoming")
        ];
        for (const item of activeFirst) {
          if (item.ev.links && toResolveSet.size < 36) {
            toResolveSet.add(item.idx);
          }
        }
      }

      let liveCount = 0;
      let upcomingCount = 0;
      let finishCount = 0;

      const formattedEvents = await Promise.all(
        targetList.map(async ({ idx, ev, startMs, endMs, status }) => {
          if (status === "Live") liveCount++;
          else if (status === "Upcoming") upcomingCount++;
          else finishCount++;

          let channelsData = [];
          if (toResolveSet.has(idx)) {
            try {
              const sRaw = await fetchUpstreamPath(ev.links);
              const sDec = await decryptPlayzPayload(sRaw);
              if (sDec) {
                const arr = JSON.parse(sDec);
                channelsData = arr.map((item, sIdx) => {
                  const obj = (typeof item.link === "string" && item.link.trim().startsWith("{"))
                    ? JSON.parse(item.link)
                    : item;
                  const fullLink = (obj.link || "").trim();
                  return {
                    title: obj.name || obj.title || `Server ${sIdx + 1}`,
                    link: fullLink.split("|")[0],
                    logo: obj.logo || "",
                    type: typeof obj.scheme === "number" ? obj.scheme : (fullLink.includes(".mpd") ? 0 : 1),
                    api: obj.api || obj.drmLicense || "",
                    tokenApi: obj.tokenApi || ""
                  };
                });
              }
            } catch (_) {}
          }

          return {
            id: idx + 1,
            title: ev.eventName || "Live Match",
            image: (ev.eventLogo || "").replace("http://", "https://"),
            cat: ev.category || "Sports",
            eventInfo: {
              teamA: ev.teamAName || "",
              teamB: ev.teamBName || "",
              teamAFlag: (ev.teamAFlag || "").replace("http://", "https://"),
              teamBFlag: (ev.teamBFlag || "").replace("http://", "https://"),
              eventName: ev.eventName || "",
              isHot: status === "Live" ? "1" : "0",
              Status: status,
              startTime: startMs ? fmtUtc(startMs) : `${ev.date || ""} ${ev.time || ""}`,
              endTime: endMs ? fmtUtc(endMs) : ""
            },
            channels_data: channelsData
          };
        })
      );

      const updatedStr = fmtUtc(nowMs);
      return jsonResponse({
        NAME: `${lic.clientAppTitle || "PlayLive"} API (Live)`,
        USERNAME: lic.username || lic.clientName,
        PLAN: lic.planName || "30 Days Plan",
        EXPIRES_AT: lic.expiresAtEpochMs ? new Date(lic.expiresAtEpochMs).toISOString() : "Lifetime",
        DAYS_REMAINING: daysRemaining,
        "Last update time": updatedStr,
        LastUpdateTime: updatedStr,
        Live: String(liveCount).padStart(2, "0"),
        Upcoming: String(upcomingCount).padStart(2, "0"),
        Finish: String(finishCount).padStart(2, "0"),
        events: formattedEvents,
        highlights: rawHighlights,
        channels: rawChannels
      });
    }

    if (url.pathname === "/v1/events") {
      const raw = await fetchUpstreamPath("events.txt");
      const dec = await decryptPlayzPayload(raw);
      return new Response(dec || "[]", { status: 200, headers: CORS_HEADERS });
    }

    if (url.pathname === "/v1/highlights") {
      const raw = await fetchUpstreamPath("highlights.txt");
      const dec = await decryptPlayzPayload(raw);
      return new Response(dec || "[]", { status: 200, headers: CORS_HEADERS });
    }

    if (url.pathname === "/v1/channels") {
      const raw = await fetchUpstreamPath("Categories.txt");
      const dec = await decryptPlayzPayload(raw);
      return new Response(dec || "[]", { status: 200, headers: CORS_HEADERS });
    }

    if (url.pathname === "/v1/streams") {
      const ptr = (url.searchParams.get("ptr") || "").replace(/^\/+/, "");
      if (!ptr) return jsonResponse({ status: "error", message: "Missing ptr parameter" }, 400);
      const raw = await fetchUpstreamPath(ptr);
      const dec = await decryptPlayzPayload(raw);
      return new Response(dec || "[]", { status: 200, headers: CORS_HEADERS });
    }

    return jsonResponse({ status: "error", message: "Unknown endpoint" }, 404);
  }
};
