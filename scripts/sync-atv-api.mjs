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

function sanitizeUsername(raw) {
  return (raw || "ATV").trim().replace(/[^a-zA-Z0-9_-]/g, "").toUpperCase() || "ATV";
}

function loadAndUpdateClients() {
  const atvPath = path.resolve("api-clients/atv-config.json");
  const clientsPath = path.resolve("api-clients/clients.json");

  let clients = [];
  if (fs.existsSync(clientsPath)) {
    clients = JSON.parse(fs.readFileSync(clientsPath, "utf8"));
  }
  if (fs.existsSync(atvPath)) {
    const atvCfg = JSON.parse(fs.readFileSync(atvPath, "utf8"));
    const hasAtv = clients.some((c) => sanitizeUsername(c.username) === sanitizeUsername(atvCfg.username));
    if (!hasAtv) {
      clients.unshift(atvCfg);
    }
  }

  const actionOverride = (process.env.ATV_ACTION || "KEEP").trim().toUpperCase();
  const targetUser = sanitizeUsername(process.env.ATV_USERNAME || "ATV");
  const customTitle = (process.env.ATV_CLIENT_TITLE || "").trim();
  const matchFilter = (process.env.ATV_MATCH_FILTER || "").trim();

  if (actionOverride !== "KEEP") {
    const nowIso = new Date().toISOString();
    if (actionOverride === "DELETE") {
      if (targetUser !== "ATV") {
        clients = clients.filter((c) => sanitizeUsername(c.username) !== targetUser);
      }
    } else {
      let idx = clients.findIndex((c) => sanitizeUsername(c.username) === targetUser);
      if (idx < 0) {
        clients.push({
          username: targetUser,
          clientName: targetUser,
          clientAppTitle: customTitle || `${targetUser} Sports`,
          planName: "30 Days Plan",
          status: "ACTIVE",
          createdAtIso: nowIso,
          expiresAtIso: new Date(Date.now() + 30 * 86400000).toISOString()
        });
        idx = clients.length - 1;
      }

      const c = clients[idx];
      if (customTitle) c.clientAppTitle = customTitle;
      if (matchFilter) {
        c.matchFilter = matchFilter;
        c.maxEvents = 1;
        c.includeHighlights = false;
        c.includeChannels = false;
      } else if (actionOverride === "RENEW_30_DAYS" || actionOverride === "RENEW_7_DAYS") {
        delete c.matchFilter;
        delete c.maxEvents;
        c.includeHighlights = true;
        c.includeChannels = true;
      }

      if (actionOverride === "SUSPEND") {
        c.status = "SUSPENDED";
      } else if (actionOverride === "ACTIVATE") {
        c.status = "ACTIVE";
      } else if (actionOverride === "SET_TRIAL_24H") {
        c.status = "ACTIVE";
        c.planName = "24 Hours Trial";
        c.createdAtIso = nowIso;
        c.expiresAtIso = new Date(Date.now() + 86400000).toISOString();
      } else if (actionOverride === "SET_TRIAL_3D") {
        c.status = "ACTIVE";
        c.planName = "3 Days Trial";
        c.createdAtIso = nowIso;
        c.expiresAtIso = new Date(Date.now() + 3 * 86400000).toISOString();
      } else if (actionOverride === "RENEW_7_DAYS") {
        c.status = "ACTIVE";
        c.planName = "7 Days Plan";
        const baseMs = Math.max(Date.now(), Date.parse(c.expiresAtIso || "") || Date.now());
        c.expiresAtIso = new Date(baseMs + 7 * 86400000).toISOString();
      } else if (actionOverride === "RENEW_30_DAYS") {
        c.status = "ACTIVE";
        c.planName = "30 Days Plan";
        const baseMs = Math.max(Date.now(), Date.parse(c.expiresAtIso || "") || Date.now());
        c.expiresAtIso = new Date(baseMs + 30 * 86400000).toISOString();
      }
      clients[idx] = c;
    }

    fs.writeFileSync(clientsPath, JSON.stringify(clients, null, 2) + "\n");
    const updatedAtv = clients.find((c) => sanitizeUsername(c.username) === "ATV");
    if (updatedAtv && fs.existsSync(atvPath)) {
      fs.writeFileSync(atvPath, JSON.stringify(updatedAtv, null, 2) + "\n");
    }
  }

  return clients;
}

async function resolveEffectiveLicense(localCfg) {
  const uname = sanitizeUsername(localCfg.username);
  try {
    const docUrl = `https://firestore.googleapis.com/v1/projects/${FIRESTORE_PROJECT_ID}/databases/${FIRESTORE_DB_ID}/documents/cloud_items/api_client_user_${uname}`;
    const resp = await fetch(docUrl);
    if (resp.ok) {
      const doc = await resp.json();
      const cloudLic = JSON.parse(doc?.fields?.payloadJson?.stringValue || "{}");
      if (cloudLic && cloudLic.isApiClientLicense) {
        return {
          username: uname,
          clientAppTitle: cloudLic.clientAppTitle || localCfg.clientAppTitle || uname,
          planName: cloudLic.planName || localCfg.planName || "30 Days Plan",
          status: cloudLic.status || localCfg.status || "ACTIVE",
          expiresAtMs: cloudLic.expiresAtEpochMs || Date.parse(localCfg.expiresAtIso || ""),
          matchFilter: cloudLic.matchFilter !== undefined ? cloudLic.matchFilter : (localCfg.matchFilter || ""),
          maxEvents: cloudLic.maxEvents !== undefined ? cloudLic.maxEvents : (localCfg.maxEvents || 0),
          includeHighlights: cloudLic.includeHighlights !== undefined ? cloudLic.includeHighlights : (localCfg.includeHighlights !== false),
          includeChannels: cloudLic.includeChannels !== undefined ? cloudLic.includeChannels : (localCfg.includeChannels !== false)
        };
      }
    }
  } catch {}

  return {
    username: uname,
    clientAppTitle: localCfg.clientAppTitle || `${uname} Sports`,
    planName: localCfg.planName || "30 Days Plan",
    status: localCfg.status || "ACTIVE",
    expiresAtMs: Date.parse(localCfg.expiresAtIso || ""),
    matchFilter: localCfg.matchFilter || "",
    maxEvents: localCfg.maxEvents || 0,
    includeHighlights: localCfg.includeHighlights !== false,
    includeChannels: localCfg.includeChannels !== false
  };
}

async function fetchLiveDataset(nowMs) {
  const [evRaw, hlRaw, chRaw] = await Promise.all([
    fetchUpstream("events.txt"),
    fetchUpstream("highlights.txt"),
    fetchUpstream("Categories.txt")
  ]);
  const rawEvents = JSON.parse(decryptPlayzPayload(evRaw));
  const rawHighlights = JSON.parse(decryptPlayzPayload(hlRaw));
  const rawChannels = JSON.parse(decryptPlayzPayload(chRaw));

  const formattedEvents = await mapInBatches(rawEvents, 15, async (w, idx) => {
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
    const status =
      startMs > 0 && nowMs >= liveStartMs && nowMs <= endMs
        ? "Live"
        : startMs > nowMs
        ? "Upcoming"
        : endMs > 0 && nowMs > endMs
        ? "Finish"
        : "Live";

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

  return {
    events: formattedEvents.filter(Boolean),
    highlights: rawHighlights,
    channels: rawChannels
  };
}

function filterClientEvents(allEvents, lic) {
  let list = allEvents;
  const kw = (lic.matchFilter || "").trim().toLowerCase();
  if (kw) {
    const tokens = kw.split(/[\s,+]+/).filter(Boolean);
    const matched = allEvents.filter((e) => {
      const hay = `${e.title} ${e.cat} ${e.eventInfo?.teamA} ${e.eventInfo?.teamB} ${e.eventInfo?.eventName}`.toLowerCase();
      return tokens.every((t) => hay.includes(t));
    });
    // Prefer Live matches first, then Upcoming, then any matched
    matched.sort((a, b) => {
      const rank = (s) => (s === "Live" ? 0 : s === "Upcoming" ? 1 : 2);
      return rank(a.eventInfo?.Status) - rank(b.eventInfo?.Status);
    });
    list = matched;
  }
  if (lic.maxEvents && lic.maxEvents > 0) {
    list = list.slice(0, lic.maxEvents);
  }
  return list;
}

function buildClientPayload(lic, dataset, nowMs) {
  if (lic.status === "SUSPENDED") {
    return {
      status: "error",
      USERNAME: lic.username,
      message: "API License Suspended by Admin. Please contact support to reactivate.",
      events: [],
      highlights: [],
      channels: []
    };
  }
  if (lic.expiresAtMs && nowMs > lic.expiresAtMs) {
    return {
      status: "error",
      USERNAME: lic.username,
      PLAN: lic.planName,
      EXPIRES_AT: new Date(lic.expiresAtMs).toISOString(),
      DAYS_REMAINING: 0,
      HOURS_REMAINING: 0,
      message: `API Subscription Expired (${lic.planName}). Please contact admin to renew.`,
      events: [],
      highlights: [],
      channels: []
    };
  }

  const events = filterClientEvents(dataset.events, lic);
  let liveCount = 0;
  let upcomingCount = 0;
  let finishCount = 0;
  for (const ev of events) {
    const st = ev.eventInfo?.Status;
    if (st === "Live") liveCount++;
    else if (st === "Upcoming") upcomingCount++;
    else finishCount++;
  }

  const remainingMs = lic.expiresAtMs ? Math.max(0, lic.expiresAtMs - nowMs) : 30 * 86400000;
  const daysRemaining = Math.ceil(remainingMs / 86400000);
  const hoursRemaining = Math.ceil(remainingMs / 3600000);
  const updatedStr = formatIvanFluxUtc(nowMs);

  return {
    NAME: `${lic.clientAppTitle} API (Auto Updated)`,
    USERNAME: lic.username,
    PLAN: lic.planName,
    EXPIRES_AT: lic.expiresAtMs ? new Date(lic.expiresAtMs).toISOString() : "Lifetime",
    DAYS_REMAINING: daysRemaining,
    HOURS_REMAINING: hoursRemaining,
    "Last update time": updatedStr,
    LastUpdateTime: updatedStr,
    Live: String(liveCount).padStart(2, "0"),
    Upcoming: String(upcomingCount).padStart(2, "0"),
    Finish: String(finishCount).padStart(2, "0"),
    events,
    highlights: lic.includeHighlights ? dataset.highlights : [],
    channels: lic.includeChannels ? dataset.channels : []
  };
}

async function main() {
  const outDir = path.resolve("_site/api/v1");
  fs.mkdirSync(outDir, { recursive: true });

  const clients = loadAndUpdateClients();
  const effectiveClients = await Promise.all(clients.map((c) => resolveEffectiveLicense(c)));
  const nowMs = Date.now();

  const needsDataset = effectiveClients.some(
    (lic) => lic.status !== "SUSPENDED" && (!lic.expiresAtMs || nowMs <= lic.expiresAtMs)
  );
  const dataset = needsDataset
    ? await fetchLiveDataset(nowMs)
    : { events: [], highlights: [], channels: [] };

  for (const lic of effectiveClients) {
    const payload = buildClientPayload(lic, dataset, nowMs);
    const jsonStr = JSON.stringify(payload, null, 2);

    fs.writeFileSync(path.join(outDir, `${lic.username}.json`), jsonStr);
    fs.writeFileSync(path.join(outDir, `${lic.username}`), jsonStr);

    if (lic.username === "ATV") {
      fs.writeFileSync(path.join(outDir, "user.json"), jsonStr);
      fs.writeFileSync(path.join(outDir, "user"), jsonStr);
    }

    console.log(
      `Client [${lic.username}] plan="${lic.planName}" status=${lic.status} filter="${lic.matchFilter || "*"}" events=${payload.events?.length || 0} bytes=${Buffer.byteLength(jsonStr)}`
    );
  }

  fs.writeFileSync(
    path.resolve("_site/index.html"),
    `<!DOCTYPE html><html><head><meta charset="utf-8"><title>PlayLive API</title></head><body style="background:#000;color:#10b981;font-family:monospace;padding:20px;"><h2>PlayLive API Gateway Active</h2></body></html>`
  );
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
