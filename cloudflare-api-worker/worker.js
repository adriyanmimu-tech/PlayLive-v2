/**
 * ============================================================================
 * PLAYLIVE PRO — COMMERCIAL SPORTS STREAMING API GATEWAY (Cloudflare Worker)
 * ============================================================================
 * Supports BOTH "?username=ATV" unified API style AND "?api_key=plv_live_..."
 * while keeping all upstream URLs and AES decryption keys 100% private.
 *
 * Endpoints for Buyers / Client Apps:
 *   GET /api/v1/user?username=ATV          (Unified Events + Channels + License Info)
 *   GET /v1/status?username=ATV            (or ?api_key=plv_live_xxx)
 *   GET /v1/events?username=ATV            (or ?api_key=plv_live_xxx)
 *   GET /v1/highlights?username=ATV        (or ?api_key=plv_live_xxx)
 *   GET /v1/channels?username=ATV          (or ?api_key=plv_live_xxx)
 *   GET /v1/streams?ptr=event12.txt&username=ATV
 */

const FIRESTORE_PROJECT_ID = "gen-lang-client-0906457422";
const FIRESTORE_DB_ID = "ai-studio-android-newapk-58097b75-65e0-474e-b30f-f9b6469d8bb7";

// Obfuscated Upstream & AES-128-CBC Vault (Never exposed to buyers)
const MASTER_MASK = [0x7A, 0x3C, 0x9E, 0x51, 0xA4, 0x19, 0xE7, 0x62, 0x4D, 0x8B, 0xC3, 0x2F, 0x58, 0x14, 0xB6, 0xDF];
function decodeVaultBytes(enc) {
  const out = new Uint8Array(enc.length);
  for (let i = 0; i < enc.length; i++) {
    const m1 = MASTER_MASK[i & 0x0F];
    const m2 = ((i * 37) ^ 0x5A) & 0xFF;
    out[i] = (enc[i] ^ m1 ^ m2) & 0xFF;
  }
  return out;
}
function decodeVaultStr(enc) {
  return new TextDecoder("utf-8").decode(decodeVaultBytes(enc));
}

const UPSTREAM_DIRECT = decodeVaultStr([72, 55, 250, 20, 25, 192, 76, 20, 79, 253, 137, 128, 218, 214, 144, 193, 30, 118, 112, 199, 114, 37, 227, 68]);
const PX_KEY_BYTES = decodeVaultBytes([35, 29, 246, 50, 200, 33, 150, 89, 126, 253, 241, 127, 36, 21, 196, 179]);
const PX_IV_BYTES = decodeVaultBytes([71, 35, 181, 51, 238, 113, 150, 112, 25, 184, 212, 41, 121, 110, 251, 161]);
const SUB_AES_KEY_BYTES = decodeVaultBytes([2, 2, 149, 53, 196, 22, 148, 86, 123, 255, 241, 102, 55, 58, 200, 143]);
const SUB_AES_IV_BYTES = decodeVaultBytes([20, 48, 226, 98, 216, 48, 177, 112, 112, 238, 200, 108, 108, 92, 199, 173]);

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

  // Path 1: Px swap + reverse + Base64 + AES-128-CBC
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

  // Path 2: Substitution + Double/Single Base64 + SUB_AES_KEY
  try {
    const b1 = base64ToBytes(cleaned);
    const decoded = new TextDecoder().decode(b1).trim();
    let res = "";
    try {
      res = await aesCbcDecrypt(base64ToBytes(decoded), SUB_AES_KEY_BYTES, SUB_AES_IV_BYTES);
    } catch (_) {
      res = await aesCbcDecrypt(b1, SUB_AES_KEY_BYTES, SUB_AES_IV_BYTES);
    }
    if (res && (res.startsWith("[") || res.startsWith("{"))) return res;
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

// Built-in 1-Client (ATV) 30-Day License (Firestore Admin Panel Suspend/Renew always overrides this!)
const BUILTIN_SINGLE_CLIENT = {
  isApiClientLicense: true,
  username: "ATV",
  clientName: "ATV",
  clientAppTitle: "ATV Sports",
  allowedPackage: "*",
  planName: "30 Days Plan",
  status: "ACTIVE",
  createdAtEpochMs: Date.UTC(2026, 10, 14, 5, 9, 0),
  expiresAtEpochMs: Date.UTC(2026, 11, 14, 5, 9, 0) // Dec 14, 2026 (30 Days)
};

function validateLicenseRecord(license, reqPackage) {
  if (!license || license.deleted || license.status === "SUSPENDED") {
    return { valid: false, code: 403, error: "API License Suspended by Admin. Please contact support to reactivate." };
  }
  if (license.expiresAtEpochMs && Date.now() > license.expiresAtEpochMs) {
    return { valid: false, code: 403, error: "API Subscription Expired. Please renew your monthly plan." };
  }
  if (license.allowedPackage && license.allowedPackage !== "*" && reqPackage && license.allowedPackage !== reqPackage) {
    return { valid: false, code: 403, error: `API Key is locked to package '${license.allowedPackage}'.` };
  }
  return { valid: true, license };
}

async function verifyClientLicense(apiKey, username, reqPackage) {
  if (!apiKey && !username) {
    return { valid: false, code: 401, error: "Missing 'username' or 'api_key' parameter." };
  }

  const baseDocUrl = `https://firestore.googleapis.com/v1/projects/${FIRESTORE_PROJECT_ID}/databases/${FIRESTORE_DB_ID}/documents/cloud_items`;

  // 1. Direct fast lookup by api_key or username in Firestore (Admin Panel Suspend/Activate wins here)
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

  // 2. Fallback scan of public cloud_items via structured runQuery (passes visibility == 'public' rules)
  try {
    const runQueryUrl = `https://firestore.googleapis.com/v1/projects/${FIRESTORE_PROJECT_ID}/databases/${FIRESTORE_DB_ID}/documents:runQuery`;
    const listResp = await fetch(runQueryUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        structuredQuery: {
          from: [{ collectionId: "cloud_items" }],
          where: { fieldFilter: { field: { fieldPath: "visibility" }, op: "EQUAL", value: { stringValue: "public" } } },
          limit: 200
        }
      })
    });
    if (listResp.ok) {
      const rows = await listResp.json();
      for (const row of (Array.isArray(rows) ? rows : [])) {
        const payloadStr = row?.document?.fields?.payloadJson?.stringValue;
        if (!payloadStr) continue;
        try {
          const lic = JSON.parse(payloadStr);
          if (!lic.isApiClientLicense) continue;
          const matchKey = apiKey && lic.apiKey === apiKey;
          const matchUser = username && lic.username && lic.username.toLowerCase() === username.toLowerCase();
          if (matchKey || matchUser) {
            return validateLicenseRecord(lic, reqPackage);
          }
        } catch (_) {}
      }
    }
  } catch (e) {
    return { valid: false, code: 500, error: "License verification error: " + e.message };
  }

  // 3. Built-in 1-Client (ATV) 30-day slot when no Firestore record exists yet
  if (username && username.toUpperCase() === BUILTIN_SINGLE_CLIENT.username.toUpperCase()) {
    return validateLicenseRecord(BUILTIN_SINGLE_CLIENT, reqPackage);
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

export default {
  async fetch(request, env) {
    if (request.method === "OPTIONS") {
      return new Response(null, { status: 204, headers: CORS_HEADERS });
    }
    const url = new URL(request.url);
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
        version: "2.2.0",
        endpoints: [
          "/api/v1/user?username=CLIENT_USERNAME",
          "/v1/status?username=CLIENT_USERNAME",
          "/v1/events?username=CLIENT_USERNAME",
          "/v1/highlights?username=CLIENT_USERNAME",
          "/v1/channels?username=CLIENT_USERNAME",
          "/v1/streams?ptr=POINTER&username=CLIENT_USERNAME"
        ]
      });
    }

    const authCheck = await verifyClientLicense(apiKey, username, reqPackage);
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

    // Unified Endpoint: /api/v1/user?username=ATV (Matches single-endpoint client app format)
    if (url.pathname === "/api/v1/user" || url.pathname === "/v1/user") {
      const [evRaw, hlRaw, chRaw] = await Promise.all([
        fetchUpstreamPath("events.txt"),
        fetchUpstreamPath("highlights.txt"),
        fetchUpstreamPath("Categories.txt")
      ]);
      const [evStr, hlStr, chStr] = await Promise.all([
        decryptPlayzPayload(evRaw),
        decryptPlayzPayload(hlRaw),
        decryptPlayzPayload(chRaw)
      ]);
      const rawEvents = evStr ? JSON.parse(evStr) : [];
      const rawHighlights = hlStr ? JSON.parse(hlStr) : [];
      const rawChannels = chStr ? JSON.parse(chStr) : [];

      const nowMs = Date.now();
      let liveCount = 0;
      let upcomingCount = 0;
      let finishCount = 0;

      // Resolve live match stream pointers in parallel for top active matches
      const resolveTop = (url.searchParams.get("resolve") !== "false");
      const formattedEvents = await Promise.all(
        rawEvents.map(async (w, idx) => {
          const ev = w.event ? JSON.parse(w.event) : w;
          if (ev.visible === false) return null;
          const startMs = parseUtcEpoch(ev.date, ev.time);
          const durMs = Math.max(ev.duration || 240, 240) * 60000;
          const endMs = startMs + durMs;
          const status = startMs > 0 && nowMs >= startMs - 900000 && nowMs <= endMs
            ? "Live"
            : startMs > nowMs
            ? "Upcoming"
            : "Finish";
          if (status === "Live") liveCount++;
          else if (status === "Upcoming") upcomingCount++;
          else finishCount++;

          let channelsData = [];
          if (resolveTop && ev.links && idx < 25 && status !== "Finish") {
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
                    title: obj.name || `Server ${sIdx + 1}`,
                    link: fullLink.split("|")[0],
                    rawLink: fullLink,
                    logo: "",
                    type: fullLink.includes(".mpd") ? 0 : 1,
                    api: obj.drmLicense || "",
                    tokenApi: ""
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
            linksPtr: ev.links || "",
            linkNames: ev.link_names || [],
            eventInfo: {
              teamA: ev.teamAName || "",
              teamB: ev.teamBName || "",
              teamAFlag: (ev.teamAFlag || "").replace("http://", "https://"),
              teamBFlag: (ev.teamBFlag || "").replace("http://", "https://"),
              eventName: ev.eventName || "",
              isHot: status === "Live" ? "1" : "0",
              Status: status,
              startTime: startMs ? new Date(startMs).toISOString() : `${ev.date || ""} ${ev.time || ""}`,
              endTime: endMs ? new Date(endMs).toISOString() : ""
            },
            channels_data: channelsData
          };
        })
      );

      const cleanEvents = formattedEvents.filter(Boolean);
      return jsonResponse({
        NAME: `${lic.clientAppTitle || "PlayLive"} Sports API (Auto Updated)`,
        USERNAME: lic.username || lic.clientName,
        PLAN: lic.planName || "30 Days Plan",
        EXPIRES_AT: lic.expiresAtEpochMs ? new Date(lic.expiresAtEpochMs).toISOString() : "Lifetime",
        DAYS_REMAINING: daysRemaining,
        LastUpdateTime: new Date().toISOString(),
        Live: String(liveCount).padStart(2, "0"),
        Upcoming: String(upcomingCount).padStart(2, "0"),
        Finish: String(finishCount).padStart(2, "0"),
        events: cleanEvents,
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
