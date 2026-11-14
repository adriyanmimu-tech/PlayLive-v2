import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";

const FIRESTORE_PROJECT_ID = "gen-lang-client-0906457422";
const FIRESTORE_DB_ID = "ai-studio-android-newapk-58097b75-65e0-474e-b30f-f9b6469d8bb7";

const MASTER_MASK = [0x5A, 0x3C, 0x7E, 0x19, 0xA4, 0x6B, 0xD2, 0x8F, 0x41, 0xE7, 0x23, 0x9C, 0x55, 0xB8, 0x12, 0x77];
function decodeVaultBytes(enc) {
  const out = Buffer.alloc(enc.length);
  for (let i = 0; i < enc.length; i++) {
    out[i] = (enc[i] ^ MASTER_MASK[i % MASTER_MASK.length] ^ ((i * 7) & 0xFF)) & 0xFF;
  }
  return out;
}
const UPSTREAM_DIRECT = decodeVaultBytes([50, 79, 4, 124, 203, 114, 215, 145, 9, 185, 7, 179, 101, 154, 10, 113, 68, 46, 46, 239, 64, 151, 56, 1]).toString("utf8");
const PX_KEY = decodeVaultBytes([57, 65, 65, 56, 234, 27, 140, 213, 55, 232, 84, 129, 87, 166, 69, 105]);
const PX_IV = decodeVaultBytes([13, 111, 28, 73, 206, 43, 147, 218, 75, 141, 55, 229, 48, 144, 20, 117]);
const SUB_KEY = decodeVaultBytes([56, 20, 65, 102, 213, 36, 205, 208, 18, 236, 29, 228, 106, 212, 0, 80]);
const SUB_IV = decodeVaultBytes([107, 15, 30, 65, 211, 112, 149, 240, 76, 147, 9, 228, 74, 175, 71, 114]);
const SUB_KEY2 = decodeVaultBytes([55, 14, 59, 96, 141, 38, 147, 138, 1, 147, 84, 186, 79, 212, 0, 80]);
const SUB_IV2 = decodeVaultBytes([49, 14, 59, 56, 214, 5, 192, 211, 50, 180, 43, 157, 54, 143, 65, 43]);
const SUB_SRC = decodeVaultBytes([60, 125, 23, 75, 210, 2, 147, 245, 24, 153, 21, 129, 99, 161, 29, 83, 69, 4, 122, 198, 77, 189, 38, 96, 138, 11, 241, 101, 227, 33, 177, 255, 206, 143, 230, 186, 45, 61, 160, 198, 49, 176, 108, 248, 22, 212, 41, 103, 102, 39, 83, 47]).toString("utf8");
const SUB_DST = decodeVaultBytes([59, 122, 18, 78, 219, 11, 156, 250, 28, 157, 3, 151, 102, 164, 24, 86, 67, 2, 106, 214, 67, 179, 36, 98, 132, 5, 251, 111, 254, 60, 176, 254, 203, 138, 226, 190, 43, 59, 172, 202, 44, 173, 115, 231, 22, 212, 40, 102, 115, 50, 90, 38]).toString("utf8");

function aesCbcDecrypt(cipherBuf, key, iv) {
  const decipher = crypto.createDecipheriv("aes-128-cbc", key, iv);
  return Buffer.concat([decipher.update(cipherBuf), decipher.final()]).toString("utf8").trim();
}

function decryptPlayzPayload(rawText) {
  const cleaned = (rawText || "").trim();
  if (!cleaned) return "[]";
  if (cleaned.startsWith("[") || cleaned.startsWith("{")) return cleaned;

  try {
    const b1 = Buffer.from(cleaned, "base64");
    for (let i = 0; i < b1.length - 1; i += 2) {
      const t = b1[i];
      b1[i] = b1[i + 1];
      b1[i + 1] = t;
    }
    b1.reverse();
    const b2 = Buffer.from(b1.toString("utf8").trim(), "base64");
    const res = aesCbcDecrypt(b2, PX_KEY, PX_IV);
    if (res.startsWith("[") || res.startsWith("{")) return res;
  } catch {}

  try {
    let sub = "";
    for (const ch of cleaned) {
      const idx = SUB_SRC.indexOf(ch);
      sub += idx >= 0 ? SUB_DST[idx] : ch;
    }
    const b1 = Buffer.from(sub, "base64");
    const directStr = b1.toString("utf8").trim();
    if (directStr.startsWith("[") || directStr.startsWith("{")) return directStr;
    const candidates = [];
    try {
      const d2 = Buffer.from(directStr, "base64");
      if (d2.length && d2.length % 16 === 0) candidates.push(d2);
    } catch {}
    if (b1.length && b1.length % 16 === 0) candidates.push(b1);
    const pairs = [[SUB_KEY, SUB_IV], [SUB_KEY2, SUB_IV2], [PX_KEY, PX_IV]];
    for (const cb of candidates) {
      for (const [k, iv] of pairs) {
        try {
          const res = aesCbcDecrypt(cb, k, iv);
          if (res.startsWith("[") || res.startsWith("{")) return res;
        } catch {}
      }
    }
  } catch {}

  try {
    const rawCb = Buffer.from(cleaned, "base64");
    if (rawCb.length && rawCb.length % 16 === 0) {
      for (const [k, iv] of [[SUB_KEY2, SUB_IV2], [SUB_KEY, SUB_IV], [PX_KEY, PX_IV]]) {
        try {
          const res = aesCbcDecrypt(rawCb, k, iv);
          if (res.startsWith("[") || res.startsWith("{")) return res;
        } catch {}
      }
    }
  } catch {}

  return "[]";
}

async function fetchUpstream(relPath) {
  const cleanRel = (relPath || "").replace(/^\/+/, "");
  const r = await fetch(UPSTREAM_DIRECT + cleanRel, {
    headers: { "User-Agent": "okhttp/4.12.0" }
  });
  return r.ok ? await r.text() : "";
}

function parseUtcEpoch(dateStr, timeStr) {
  try {
    const [dd, mm, yyyy] = (dateStr || "").split("/").map(Number);
    const [hh, min, ss] = (timeStr || "00:00:00").split(":").map(Number);
    return Date.UTC(yyyy, (mm || 1) - 1, dd || 1, hh || 0, min || 0, ss || 0);
  } catch {
    return 0;
  }
}

async function loadEffectiveLicense() {
  const configPath = path.resolve("api-clients/atv-config.json");
  let localCfg = JSON.parse(fs.readFileSync(configPath, "utf8"));

  // Check manual action override from GitHub Actions workflow_dispatch
  const actionOverride = (process.env.ATV_ACTION || "").trim().toUpperCase();
  if (actionOverride === "SUSPEND") {
    localCfg.status = "SUSPENDED";
    fs.writeFileSync(configPath, JSON.stringify(localCfg, null, 2) + "\n");
  } else if (actionOverride === "ACTIVATE") {
    localCfg.status = "ACTIVE";
    fs.writeFileSync(configPath, JSON.stringify(localCfg, null, 2) + "\n");
  } else if (actionOverride === "RENEW_30_DAYS") {
    localCfg.status = "ACTIVE";
    const baseMs = Math.max(Date.now(), Date.parse(localCfg.expiresAtIso || "") || Date.now());
    localCfg.expiresAtIso = new Date(baseMs + 30 * 86400000).toISOString();
    fs.writeFileSync(configPath, JSON.stringify(localCfg, null, 2) + "\n");
  }

  // Also check Firestore Admin Panel override if created
  try {
    const docUrl = `https://firestore.googleapis.com/v1/projects/${FIRESTORE_PROJECT_ID}/databases/${FIRESTORE_DB_ID}/documents/cloud_items/api_client_user_${localCfg.username.toUpperCase()}`;
    const resp = await fetch(docUrl);
    if (resp.ok) {
      const doc = await resp.json();
      const cloudLic = JSON.parse(doc?.fields?.payloadJson?.stringValue || "{}");
      if (cloudLic && cloudLic.isApiClientLicense) {
        return {
          username: cloudLic.username || localCfg.username,
          clientAppTitle: cloudLic.clientAppTitle || localCfg.clientAppTitle,
          planName: cloudLic.planName || localCfg.planName,
          status: cloudLic.status || localCfg.status,
          expiresAtMs: cloudLic.expiresAtEpochMs || Date.parse(localCfg.expiresAtIso)
        };
      }
    }
  } catch {}

  return {
    username: localCfg.username || "ATV",
    clientAppTitle: localCfg.clientAppTitle || "ATV Sports",
    planName: localCfg.planName || "30 Days Plan",
    status: localCfg.status || "ACTIVE",
    expiresAtMs: Date.parse(localCfg.expiresAtIso)
  };
}

function formatIvanFluxUtc(ms) {
  if (!ms) return "";
  const d = new Date(ms);
  const p = (n) => String(n).padStart(2, "0");
  return `${d.getUTCFullYear()}/${p(d.getUTCMonth() + 1)}/${p(d.getUTCDate())} ${p(d.getUTCHours())}:${p(d.getUTCMinutes())}:${p(d.getUTCSeconds())} +0000`;
}

async function mapInBatches(items, batchSize, mapper) {
  const out = [];
  for (let i = 0; i < items.length; i += batchSize) {
    const chunk = items.slice(i, i + batchSize);
    const res = await Promise.all(chunk.map((item, k) => mapper(item, i + k)));
    out.push(...res);
  }
  return out;
}

async function main() {
  const outDir = path.resolve("_site/api/v1");
  fs.mkdirSync(outDir, { recursive: true });

  const lic = await loadEffectiveLicense();
  const nowMs = Date.now();
  let outputObj;

  if (lic.status === "SUSPENDED") {
    outputObj = {
      status: "error",
      USERNAME: lic.username,
      message: "API License Suspended by Admin. Please contact support to reactivate.",
      events: [],
      highlights: [],
      channels: []
    };
  } else if (lic.expiresAtMs && nowMs > lic.expiresAtMs) {
    outputObj = {
      status: "error",
      USERNAME: lic.username,
      EXPIRES_AT: new Date(lic.expiresAtMs).toISOString(),
      DAYS_REMAINING: 0,
      message: "API Subscription Expired (30 Days ended). Please renew your monthly plan.",
      events: [],
      highlights: [],
      channels: []
    };
  } else {
    const [evRaw, hlRaw, chRaw] = await Promise.all([
      fetchUpstream("events.txt"),
      fetchUpstream("highlights.txt"),
      fetchUpstream("Categories.txt")
    ]);
    const rawEvents = JSON.parse(decryptPlayzPayload(evRaw));
    const rawHighlights = JSON.parse(decryptPlayzPayload(hlRaw));
    const rawChannels = JSON.parse(decryptPlayzPayload(chRaw));

    let liveCount = 0;
    let upcomingCount = 0;
    let finishCount = 0;

    const formattedEvents = await mapInBatches(rawEvents, 15, async (w, idx) => {
      const ev = w.event ? JSON.parse(w.event) : w;
      if (ev.visible === false) return null;
      const startMs = parseUtcEpoch(ev.date, ev.time);
      const durMs = Math.max(ev.duration || 240, 240) * 60000;
      const endMs = startMs + durMs;
      const status =
        startMs > 0 && nowMs >= startMs - 900000 && nowMs <= endMs
          ? "Live"
          : startMs > nowMs
          ? "Upcoming"
          : "Finish";
      if (status === "Live") liveCount++;
      else if (status === "Upcoming") upcomingCount++;
      else finishCount++;

      let channelsData = [];
      if (ev.links && status !== "Finish") {
        try {
          const sRaw = await fetchUpstream(ev.links);
          const arr = JSON.parse(decryptPlayzPayload(sRaw));
          channelsData = arr.map((item, sIdx) => {
            const obj =
              typeof item.link === "string" && item.link.trim().startsWith("{")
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
        } catch {}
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
          startTime: startMs ? formatIvanFluxUtc(startMs) : `${ev.date || ""} ${ev.time || ""}`,
          endTime: endMs ? formatIvanFluxUtc(endMs) : ""
        },
        channels_data: channelsData
      };
    });

    const daysRemaining = lic.expiresAtMs
      ? Math.max(0, Math.ceil((lic.expiresAtMs - nowMs) / 86400000))
      : 30;
    const updatedStr = formatIvanFluxUtc(nowMs);

    outputObj = {
      NAME: `${lic.clientAppTitle} API (Auto Updated)`,
      USERNAME: lic.username,
      PLAN: lic.planName,
      EXPIRES_AT: lic.expiresAtMs ? new Date(lic.expiresAtMs).toISOString() : "Lifetime",
      DAYS_REMAINING: daysRemaining,
      "Last update time": updatedStr,
      LastUpdateTime: updatedStr,
      Live: String(liveCount).padStart(2, "0"),
      Upcoming: String(upcomingCount).padStart(2, "0"),
      Finish: String(finishCount).padStart(2, "0"),
      events: formattedEvents.filter(Boolean),
      highlights: rawHighlights,
      channels: rawChannels
    };
  }

  const jsonStr = JSON.stringify(outputObj, null, 2);
  fs.writeFileSync(path.join(outDir, "user.json"), jsonStr);
  fs.writeFileSync(path.join(outDir, "user"), jsonStr);
  fs.writeFileSync(path.resolve("_site/index.html"), `<!DOCTYPE html><html><head><meta charset="utf-8"><title>PlayLive API</title></head><body style="background:#000;color:#10b981;font-family:monospace;padding:20px;"><h2>PlayLive API Active</h2><p>Endpoint: <a style="color:#38bdf8" href="./api/v1/user.json">/api/v1/user.json</a></p></body></html>`);
  console.log(`Generated ATV API JSON (${Buffer.byteLength(jsonStr)} bytes), events=${outputObj.events?.length || 0}, status=${lic.status}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
