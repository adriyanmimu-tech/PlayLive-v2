/**
 * ============================================================================
 * PLAYLIVE BACKUP ENGINE — STANDALONE AUTO STREAM COLLECTOR & FALLBACK API
 * ============================================================================
 * Completely independent from the main worker (zero risk to live clients/APK).
 * Runs automatically via Cloudflare Cron (every 10 minutes) or manual sync.
 *
 * Real Auto-Sources Included:
 *   - Schedules : ESPN Soccer Scoreboard API + CREX Cricket Live & Upcoming API
 *   - Live Feeds: FanCode JSON, SonyLiv JSON, Events M3U8, Willow M3U, BD/Sports IPTV M3U
 *   - Custom KV : Admin Dashboard allows pasting unlimited private M3U URLs / custom streams
 *
 * Endpoints:
 *   GET  /admin or /?admin=<SECRET>      -> Built-in Backup Control Dashboard UI
 *   GET  /health                         -> Health & source stats
 *   GET  /api/backup/feed.json           -> PlayLive / Client JSON compatible backup feed
 *   GET  /api/backup/playlist.m3u        -> Clean #EXTM3U playlist (events + channels)
 *   GET  /api/backup/app-cloud-sync      -> PlayLive Android `app-cloud-sync` compatible feed
 *   POST /api/backup/sync                -> (Admin) Force re-sync & optionally probe links (?probe=1)
 *   POST /api/backup/sources             -> (Admin) Save custom M3U URLs / inline #EXTM3U / custom matches
 * ============================================================================
 */

const KV_SNAPSHOT_KEY = "backup_snapshot_v1";
const KV_CUSTOM_CFG_KEY = "backup_custom_cfg_v1";
const DEFAULT_FIREBASE_PROJECT_ID = "gen-lang-client-0892865695";
const DEFAULT_FIREBASE_DB_ID = "ai-studio-android-masfitan-78ded9dc-f39f-470c-86be-568fc24a8466";

function getFirebaseProjectId(env) {
  return cleanStr(env && env.FIREBASE_PROJECT_ID) || DEFAULT_FIREBASE_PROJECT_ID;
}
function getFirebaseDbId(env) {
  return cleanStr(env && env.FIREBASE_DB_ID) || DEFAULT_FIREBASE_DB_ID;
}

function base64UrlEncodeBytes(bytes) {
  let bin = "";
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

function base64UrlEncodeJson(obj) {
  return base64UrlEncodeBytes(new TextEncoder().encode(JSON.stringify(obj)));
}

function pemToArrayBuffer(pem) {
  const b64 = String(pem || "")
    .replace(/\\n/g, "\n")
    .replace(/-----BEGIN[^-]+-----/g, "")
    .replace(/-----END[^-]+-----/g, "")
    .replace(/\s+/g, "");
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return bytes.buffer;
}

let MEM_FB_TOKEN = { token: "", expiresAtMs: 0 };

async function getFirebaseServiceAccessToken(env) {
  const clientEmail = cleanStr(env && env.FIREBASE_CLIENT_EMAIL);
  const privateKey = cleanStr(env && env.FIREBASE_PRIVATE_KEY);
  if (!clientEmail || !privateKey) return null;
  if (MEM_FB_TOKEN.token && Date.now() < MEM_FB_TOKEN.expiresAtMs - 60000) {
    return MEM_FB_TOKEN.token;
  }
  const nowSec = Math.floor(Date.now() / 1000);
  const headerB64 = base64UrlEncodeJson({ alg: "RS256", typ: "JWT" });
  const claimB64 = base64UrlEncodeJson({
    iss: clientEmail,
    scope: "https://www.googleapis.com/auth/datastore",
    aud: "https://oauth2.googleapis.com/token",
    iat: nowSec,
    exp: nowSec + 3600
  });
  const unsigned = `${headerB64}.${claimB64}`;
  const cryptoKey = await crypto.subtle.importKey(
    "pkcs8",
    pemToArrayBuffer(privateKey),
    { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" },
    false,
    ["sign"]
  );
  const sigBuf = await crypto.subtle.sign(
    "RSASSA-PKCS1-v1_5",
    cryptoKey,
    new TextEncoder().encode(unsigned)
  );
  const jwt = `${unsigned}.${base64UrlEncodeBytes(new Uint8Array(sigBuf))}`;
  const resp = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: `grant_type=${encodeURIComponent("urn:ietf:params:oauth:grant-type:jwt-bearer")}&assertion=${encodeURIComponent(jwt)}`
  });
  if (!resp.ok) throw new Error(`OAuth token error ${resp.status}`);
  const tokJson = await resp.json();
  if (!tokJson.access_token) throw new Error("Missing access_token");
  MEM_FB_TOKEN = {
    token: tokJson.access_token,
    expiresAtMs: Date.now() + ((Number(tokJson.expires_in) || 3600) * 1000)
  };
  return MEM_FB_TOKEN.token;
}

async function fetchPublicFirestoreCatalog(env) {
  const projectId = getFirebaseProjectId(env);
  const dbId = getFirebaseDbId(env);
  const url = `https://firestore.googleapis.com/v1/projects/${projectId}/databases/${dbId}/documents:runQuery`;
  const resp = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json", Accept: "application/json" },
    body: JSON.stringify({
      structuredQuery: {
        from: [{ collectionId: "cloud_items" }],
        where: {
          fieldFilter: {
            field: { fieldPath: "visibility" },
            op: "EQUAL",
            value: { stringValue: "public" }
          }
        },
        limit: 150
      }
    })
  });
  if (!resp.ok) return [];
  const rows = await resp.json().catch(() => []);
  if (!Array.isArray(rows)) return [];
  const out = [];
  for (const r of rows) {
    const doc = r && r.document;
    if (!doc || !doc.fields) continue;
    const f = doc.fields;
    out.push({
      id: cleanStr(doc.name).split("/").pop(),
      ownerId: cleanStr(f.ownerId?.stringValue),
      itemType: cleanStr(f.itemType?.stringValue),
      visibility: cleanStr(f.visibility?.stringValue || "public"),
      title: cleanStr(f.title?.stringValue),
      payloadJson: cleanStr(f.payloadJson?.stringValue)
    });
  }
  return out;
}

let MEM_FB_LAST_PUSH = { digest: "", pushedAtMs: 0 };
let MEM_KV_LAST_PUSH = { digest: "", pushedAtMs: 0 };

function computeSnapshotDigest(snapshot) {
  const evSig = (snapshot.events || []).slice(0, 30).map((e) => `${e.id}:${e.status}:${(e.channels_data || []).length}`).join("|");
  return `${snapshot.Live}|${snapshot.Upcoming}|${(snapshot.channels || []).length}|${evSig}`;
}

async function patchFirestoreCatalogDoc(projectId, dbId, token, docId, itemType, title, payloadObj) {
  const docUrl = `https://firestore.googleapis.com/v1/projects/${projectId}/databases/${dbId}/documents/cloud_items/${docId}`;
  const nowIso = new Date().toISOString();
  const payloadStr = JSON.stringify(payloadObj).slice(0, 195000);
  const body = {
    fields: {
      ownerId: { stringValue: "backup_engine" },
      itemType: { stringValue: itemType },
      visibility: { stringValue: "public" },
      title: { stringValue: String(title || docId).slice(0, 300) },
      payloadJson: { stringValue: payloadStr },
      createdAt: { timestampValue: nowIso },
      updatedAt: { timestampValue: nowIso }
    }
  };
  const resp = await fetch(docUrl, {
    method: "PATCH",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`
    },
    body: JSON.stringify(body)
  });
  return resp.ok ? 200 : resp.status;
}

async function syncSnapshotToFirestore(env, snapshot, forcePush = false) {
  const token = await getFirebaseServiceAccessToken(env).catch(() => null);
  if (!token) return { pushed: 0, mode: "read-only" };

  const digest = computeSnapshotDigest(snapshot);
  const ageMs = Date.now() - MEM_FB_LAST_PUSH.pushedAtMs;
  if (!forcePush && digest === MEM_FB_LAST_PUSH.digest && ageMs < 3600000) {
    return { pushed: 0, mode: "synced-cached" };
  }

  const projectId = getFirebaseProjectId(env);
  const dbId = getFirebaseDbId(env);
  const statusPayload = {
    isBackupEngineStatus: true,
    updatedAtEpochMs: snapshot.updatedAtEpochMs,
    Live: snapshot.Live,
    Upcoming: snapshot.Upcoming,
    channelsCount: (snapshot.channels || []).length,
    eventsCount: (snapshot.events || []).length
  };
  const bundlePayload = {
    isBackupFeedBundle: true,
    updatedAtEpochMs: snapshot.updatedAtEpochMs,
    LastUpdateTime: snapshot.LastUpdateTime,
    events: (snapshot.events || []).slice(0, 25)
  };

  const st1 = await patchFirestoreCatalogDoc(
    projectId, dbId, token,
    "config_backup_engine_status", "config",
    "PlayLive Backup Stream Engine Status",
    statusPayload
  );
  const st2 = await patchFirestoreCatalogDoc(
    projectId, dbId, token,
    "config_backup_feed_bundle", "config",
    "PlayLive Backup Scraped Events Bundle",
    bundlePayload
  );

  if (st1 === 200) {
    MEM_FB_LAST_PUSH = { digest, pushedAtMs: Date.now() };
  }
  const pushedCount = (st1 === 200 ? 1 : 0) + (st2 === 200 ? 1 : 0);
  return { pushed: pushedCount, mode: st1 === 200 ? "synced" : `http-${st1}` };
}

const DEFAULT_ESPN_LEAGUES = [
  { id: "eng.1", name: "Premier League" },
  { id: "uefa.champions", name: "UEFA Champions League" },
  { id: "esp.1", name: "LaLiga" },
  { id: "ita.1", name: "Serie A" },
  { id: "ger.1", name: "Bundesliga" },
  { id: "fra.1", name: "Ligue 1" },
  { id: "uefa.europa", name: "UEFA Europa League" },
  { id: "usa.1", name: "MLS" },
  { id: "ksa.1", name: "Saudi Pro League" },
  { id: "fifa.worldq.afc", name: "World Cup Qualifiers" }
];

const DEFAULT_CREX_LIVE_URL = "https://api.goscorer.com/api/v3/getLiveMatches";
const DEFAULT_CREX_SCHED_URL = "https://oc.crickapi.com/oc/getHomeUpcomingMatchesCE";

const DEFAULT_STREAM_FEEDS = {
  fancode: "https://raw.githubusercontent.com/drmlive/fancode-live-events/main/fancode.json",
  sonyliv: "https://raw.githubusercontent.com/drmlive/sliv-live-events/main/sonyliv.json",
  eventsM3u: "https://raw.githubusercontent.com/doms9/iptv/refs/heads/default/M3U8/events.m3u8",
  willowM3u: "https://raw.githubusercontent.com/drmlive/willow-live-events/main/willow.m3u",
  bdSportsM3u: "https://raw.githubusercontent.com/abusaeeidx/BDxTV/refs/heads/main/playlist_s.m3u",
  globalSportsM3u: "https://iptv-org.github.io/iptv/categories/sports.m3u"
};

const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization, X-Admin-Secret, X-Api-Token",
  "Cache-Control": "no-store"
};

let MEM_SNAPSHOT = null;
let MEM_CUSTOM_CFG = { extraM3uUrls: [], inlineM3u: "", customMatches: [] };

function jsonResp(obj, status = 200) {
  return new Response(JSON.stringify(obj, null, 2), {
    status,
    headers: { ...CORS_HEADERS, "Content-Type": "application/json; charset=utf-8" }
  });
}

function cleanStr(v) {
  return v == null ? "" : String(v).trim();
}

function stableId(key, base = 200000) {
  let h = 2166136261;
  const s = String(key || "item");
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return base + ((h >>> 0) % 700000000);
}

function normalizeToken(s) {
  return cleanStr(s)
    .toLowerCase()
    .replace(/\b(fc|cf|sc|ac|afc|club|united|city|women|u21|u19)\b/g, " ")
    .replace(/[^a-z0-9]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function isBadOrJunkUrl(rawUrl) {
  const u = cleanStr(rawUrl).split("|")[0].trim().toLowerCase();
  if (!u || (!u.startsWith("http://") && !u.startsWith("https://"))) return true;
  if (
    u.includes("no.link") ||
    u.includes("://error") ||
    u.includes("/sss/index.m3u8") ||
    u.includes("playztv.pages.dev/intro") ||
    u.includes("playztv.pages.dev/promo") ||
    u.includes("core-js") ||
    u.includes("cdnjs.") ||
    u.includes("jsdelivr.")
  ) {
    return true;
  }
  const path = u.split("?")[0].split("#")[0];
  return /\.(js|mjs|css|png|jpe?g|gif|webp|svg|ico|woff2?|ttf|html?|json)$/i.test(path);
}

function isAuthorizedAdmin(request, url, env) {
  const secret = cleanStr((env && (env.ADMIN_SECRET || env.TELEGRAM_ADMIN_ID)) || "5970208104");
  const q = cleanStr(url.searchParams.get("admin") || url.searchParams.get("secret"));
  const hdr = cleanStr(request.headers.get("X-Admin-Secret"));
  return (q && q === secret) || (hdr && hdr === secret);
}

function isAuthorizedReader(request, url, env) {
  const token = cleanStr(env && env.API_TOKEN);
  if (!token) return true;
  if (isAuthorizedAdmin(request, url, env)) return true;
  const qTok = cleanStr(url.searchParams.get("token") || url.searchParams.get("key"));
  const hdrTok = cleanStr(request.headers.get("X-Api-Token"));
  return qTok === token || hdrTok === token;
}

async function fetchTextSafe(url, timeoutMs = 8000) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const r = await fetch(url, {
      signal: ctrl.signal,
      headers: {
        "User-Agent": "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 Chrome/126.0.0.0 Mobile Safari/537.36",
        "Accept": "*/*"
      }
    });
    if (!r.ok) return "";
    return await r.text();
  } catch (_) {
    return "";
  } finally {
    clearTimeout(timer);
  }
}

async function fetchJsonSafe(url, timeoutMs = 8000) {
  const txt = await fetchTextSafe(url, timeoutMs);
  if (!txt) return null;
  try {
    return JSON.parse(txt);
  } catch (_) {
    return null;
  }
}

function parseM3uContent(rawText, sourceLabel = "M3U") {
  const lines = String(rawText || "").split(/\r?\n/);
  const entries = [];
  let cur = { name: "", logo: "", group: sourceLabel, ua: "", ref: "", org: "", licenseType: "", licenseKey: "" };

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) continue;
    if (line.startsWith("#EXTINF:")) {
      const logoM = line.match(/tvg-logo="([^"]*)"/i);
      const grpM = line.match(/group-title="([^"]*)"/i);
      const comma = line.lastIndexOf(",");
      cur.logo = logoM ? logoM[1].trim() : "";
      cur.group = grpM && grpM[1].trim() ? grpM[1].trim() : sourceLabel;
      cur.name = comma !== -1 ? line.slice(comma + 1).trim() : sourceLabel;
    } else if (line.startsWith("#EXTVLCOPT:")) {
      const opt = line.slice(11).trim();
      const eq = opt.indexOf("=");
      if (eq !== -1) {
        const k = opt.slice(0, eq).trim().toLowerCase();
        const v = opt.slice(eq + 1).trim();
        if (k === "http-user-agent") cur.ua = v;
        if (k === "http-referrer" || k === "http-referer") cur.ref = v;
        if (k === "http-origin") cur.org = v;
      }
    } else if (line.startsWith("#KODIPROP:")) {
      const prop = line.slice(10).trim();
      const eq = prop.indexOf("=");
      if (eq !== -1) {
        const k = prop.slice(0, eq).trim().toLowerCase();
        const v = prop.slice(eq + 1).trim();
        if (k.includes("license_type")) cur.licenseType = v;
        if (k.includes("license_key")) cur.licenseKey = v;
      }
    } else if (line.startsWith("http://") || line.startsWith("https://")) {
      const parts = line.split("|");
      const cleanUrl = parts[0].trim();
      if (!isBadOrJunkUrl(cleanUrl)) {
        const headers = {};
        if (cur.ua) headers["User-Agent"] = cur.ua;
        if (cur.ref) headers["Referer"] = cur.ref;
        if (cur.org) headers["Origin"] = cur.org;
        entries.push({
          title: cur.name || sourceLabel,
          group: cur.group || sourceLabel,
          logo: cur.logo,
          url: cleanUrl,
          headers,
          drmLicense: cur.licenseKey || "",
          source: sourceLabel
        });
      }
      cur = { name: "", logo: "", group: sourceLabel, ua: "", ref: "", org: "", licenseType: "", licenseKey: "" };
    }
  }
  return entries;
}

function detectSportCategory(catRaw, title, group) {
  const s = `${catRaw} ${title} ${group}`.toLowerCase();
  if (/cricket|ipl|psl|bpl|bbl|wtc|odi|t20|t10|test series|asia cup|willow|cric/.test(s)) return "Cricket";
  if (/basketball|nba|wnba|euroleague/.test(s)) return "Basketball";
  if (/ufc|mma|mixed martial|bellator|pfl|one championship/.test(s)) return "Mixed Martial Arts";
  if (/boxing|fight night|heavyweight|queensberry|matchroom/.test(s)) return "Boxing";
  if (/wwe|wrestlemania|smackdown|monday night raw|nxt|aew/.test(s)) return "WWE";
  if (/f1|formula 1|motogp|nascar|motorsport|racing|grand prix/.test(s)) return "Motorsport";
  if (/tennis|atp|wta|wimbledon|roland garros|us open tennis/.test(s)) return "Tennis";
  if (/snooker|world championship snooker|crucible/.test(s)) return "Snooker";
  if (/darts|pdc|premier league darts/.test(s)) return "Darts";
  if (/cycling|tour de france|giro|vuelta/.test(s)) return "Cycling";
  return "Football";
}

function fmtUtc(ms) {
  const d = new Date(ms);
  const pad = (n) => String(n).padStart(2, "0");
  return `${pad(d.getUTCDate())}/${pad(d.getUTCMonth() + 1)}/${d.getUTCFullYear()} ${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}:${pad(d.getUTCSeconds())}`;
}

async function fetchEspnScheduleMatches() {
  const out = [];
  const results = await Promise.all(
    DEFAULT_ESPN_LEAGUES.map(async (lg) => {
      const j = await fetchJsonSafe(`https://site.api.espn.com/apis/site/v2/sports/soccer/${lg.id}/scoreboard`, 6000);
      return { lg, j };
    })
  );
  for (const { lg, j } of results) {
    const events = Array.isArray(j?.events) ? j.events : [];
    for (const ev of events) {
      const comp = Array.isArray(ev.competitions) ? ev.competitions[0] : null;
      const comps = Array.isArray(comp?.competitors) ? comp.competitors : [];
      const home = comps.find((c) => c.homeAway === "home") || comps[0];
      const away = comps.find((c) => c.homeAway === "away") || comps[1];
      const t1 = cleanStr(home?.team?.shortDisplayName || home?.team?.displayName);
      const t2 = cleanStr(away?.team?.shortDisplayName || away?.team?.displayName);
      if (!t1 || !t2) continue;
      const state = cleanStr(ev?.status?.type?.state).toLowerCase();
      const status = state === "in" ? "LIVE" : state === "post" ? "FINISHED" : "UPCOMING";
      const epochMs = Date.parse(ev.date || "") || Date.now();
      const broadcasts = [];
      for (const b of comp?.broadcasts || []) {
        for (const n of b?.names || []) if (n) broadcasts.push(n);
      }
      out.push({
        source: "espn",
        category: "Football",
        tournament: lg.name,
        teamA: t1,
        teamB: t2,
        teamAFlag: cleanStr(home?.team?.logo),
        teamBFlag: cleanStr(away?.team?.logo),
        eventLogo: cleanStr(j?.leagues?.[0]?.logos?.[0]?.href || home?.team?.logo),
        status,
        epochMs,
        broadcastHints: broadcasts
      });
    }
  }
  return out;
}

async function fetchCrexCricketMatches() {
  const out = [];
  const [liveData, schedData] = await Promise.all([
    fetchJsonSafe(DEFAULT_CREX_LIVE_URL, 6000),
    fetchJsonSafe(DEFAULT_CREX_SCHED_URL, 6000)
  ]);
  const liveArr = Array.isArray(liveData?.matches)
    ? liveData.matches
    : Array.isArray(liveData?.data)
      ? liveData.data
      : Array.isArray(liveData)
        ? liveData
        : [];
  for (const m of liveArr) {
    const t1 = cleanStr(m.t1 || m.team1 || m.teamA || m.team1Name);
    const t2 = cleanStr(m.t2 || m.team2 || m.teamB || m.team2Name);
    if (!t1 || !t2) continue;
    out.push({
      source: "crex",
      category: "Cricket",
      tournament: cleanStr(m.series || m.seriesName || m.tn || "Cricket Live"),
      teamA: t1,
      teamB: t2,
      teamAFlag: cleanStr(m.t1Flag || m.team1Flag),
      teamBFlag: cleanStr(m.t2Flag || m.team2Flag),
      eventLogo: "",
      status: "LIVE",
      epochMs: Date.now(),
      broadcastHints: ["Willow", "Star Sports", "T Sports", "PTV Sports", "Sony"]
    });
  }
  const schedArr = Array.isArray(schedData?.matches)
    ? schedData.matches
    : Array.isArray(schedData?.data)
      ? schedData.data
      : Array.isArray(schedData)
        ? schedData
        : [];
  for (const m of schedArr.slice(0, 25)) {
    const t1 = cleanStr(m.t1 || m.team1 || m.teamA || m.team1Name);
    const t2 = cleanStr(m.t2 || m.team2 || m.teamB || m.team2Name);
    if (!t1 || !t2) continue;
    const ms = Number(m.startTime || m.epoch || 0) || Date.parse(m.date || "") || Date.now() + 3600000;
    out.push({
      source: "crex",
      category: "Cricket",
      tournament: cleanStr(m.series || m.seriesName || "Cricket Series"),
      teamA: t1,
      teamB: t2,
      teamAFlag: cleanStr(m.t1Flag || m.team1Flag),
      teamBFlag: cleanStr(m.t2Flag || m.team2Flag),
      eventLogo: "",
      status: ms <= Date.now() ? "LIVE" : "UPCOMING",
      epochMs: ms,
      broadcastHints: ["Willow", "Star Sports", "T Sports"]
    });
  }
  return out;
}

async function fetchFanCodeAndSonyEvents() {
  const [fc, sliv] = await Promise.all([
    fetchJsonSafe(DEFAULT_STREAM_FEEDS.fancode, 7000),
    fetchJsonSafe(DEFAULT_STREAM_FEEDS.sonyliv, 7000)
  ]);

  const eventStreams = [];
  for (const m of fc?.matches || []) {
    const streamUrl = cleanStr(m.adfree_url || m.dai_url);
    if (isBadOrJunkUrl(streamUrl)) continue;
    const matchName = cleanStr(m.match_name || m.title || m.event_name);
    const parts = matchName.split(/\s+vs\s+/i);
    const t1 = cleanStr(m.team_1 || parts[0] || matchName);
    const t2 = cleanStr(m.team_2 || parts[1] || m.event_category || "LIVE");
    const hdrs = m["user-agent"] ? { "User-Agent": m["user-agent"] } : {};
    eventStreams.push({
      source: "fancode",
      category: detectSportCategory(m.event_category, m.event_name, matchName),
      tournament: cleanStr(m.event_name || "FanCode Live"),
      teamA: t1,
      teamB: t2,
      teamAFlag: cleanStr(m.src),
      teamBFlag: cleanStr(m.src),
      eventLogo: cleanStr(m.src),
      status: cleanStr(m.status).toUpperCase() === "LIVE" ? "LIVE" : "UPCOMING",
      epochMs: Date.now(),
      streams: [{ title: "FanCode FHD", url: streamUrl, headers: hdrs }]
    });
  }

  for (const m of sliv?.matches || []) {
    const streamUrl = cleanStr(m.dai_url || m.pub_url);
    if (isBadOrJunkUrl(streamUrl)) continue;
    const matchName = cleanStr(m.match_name || m.event_name || "SonyLiv Live");
    const parts = matchName.split(/\s+vs\s+/i);
    const t1 = cleanStr(parts[0] || matchName);
    const t2 = cleanStr((parts[1] || "LIVE").replace(/\s+-\s+.*$/, ""));
    eventStreams.push({
      source: "sonyliv",
      category: detectSportCategory(m.event_category, m.event_name, matchName),
      tournament: cleanStr(m.event_name || "SonyLiv Live"),
      teamA: t1,
      teamB: t2,
      teamAFlag: cleanStr(m.src),
      teamBFlag: cleanStr(m.src),
      eventLogo: cleanStr(m.src),
      status: m.isLive ? "LIVE" : "UPCOMING",
      epochMs: Date.now(),
      streams: [{ title: cleanStr(m.broadcast_channel || "Sony Sports HD"), url: streamUrl, headers: {} }]
    });
  }

  return eventStreams;
}

function findMatchingChannelsForMatch(match, channels) {
  const t1 = normalizeToken(match.teamA);
  const t2 = normalizeToken(match.teamB);
  const tour = normalizeToken(match.tournament);
  const cat = cleanStr(match.category).toLowerCase();
  const hints = (match.broadcastHints || []).map((h) => h.toLowerCase());

  const matched = [];
  for (const ch of channels) {
    const chLow = `${ch.title} ${ch.group}`.toLowerCase();
    // 1. Direct event name match (e.g. events.m3u8 entries containing teamA & teamB)
    if (t1 && t2 && t1.length >= 3 && t2.length >= 3 && chLow.includes(t1) && chLow.includes(t2)) {
      matched.push({ ...ch, score: 100 });
      continue;
    }
    // 2. Broadcaster hint match (ESPN broadcasts or tournament rules)
    let score = 0;
    for (const h of hints) {
      if (h.length >= 3 && chLow.includes(h)) score += 40;
    }
    if (cat === "cricket" && /(willow|star sports|t sports|sony ten|ten cricket|ptv sports|astro cricket|fox cricket|tapmad)/i.test(chLow)) {
      score += 30;
    } else if (cat === "football" && /(tnt sports|sky sports|bein|espn|fox sports|fubo|cbs|dazn|sony ten|talksport)/i.test(chLow)) {
      if (tour.includes("premier") || tour.includes("champions") || tour.includes("laliga") || tour.includes("serie") || tour.includes("bundesliga") || match.status === "LIVE") {
        score += 20;
      }
    } else if (cat === "motorsport" && /(sky sports f1|f1|espn|fox sports)/i.test(chLow)) {
      score += 25;
    } else if ((cat === "boxing" || cat === "mixed martial arts") && /(tnt sports|dazn|espn|ufc|fox sports|sky sports)/i.test(chLow)) {
      score += 25;
    }
    if (score >= 20) matched.push({ ...ch, score });
  }
  matched.sort((a, b) => b.score - a.score);
  return matched.slice(0, 6);
}

async function probeStreamHealth(streamUrl) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 3500);
  try {
    const r = await fetch(streamUrl, {
      method: "GET",
      signal: ctrl.signal,
      headers: { "User-Agent": "Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 Chrome/126.0.0.0 Mobile Safari/537.36" }
    });
    return r.ok;
  } catch (_) {
    return false;
  } finally {
    clearTimeout(timer);
  }
}

async function loadCustomConfig(env) {
  if (env && env.BACKUP_KV) {
    try {
      const raw = await env.BACKUP_KV.get(KV_CUSTOM_CFG_KEY);
      if (raw) {
        const j = JSON.parse(raw);
        if (j && typeof j === "object") return { extraM3uUrls: [], inlineM3u: "", customMatches: [], ...j };
      }
    } catch (_) {}
  }
  return MEM_CUSTOM_CFG;
}

async function saveCustomConfig(env, cfg) {
  MEM_CUSTOM_CFG = cfg;
  if (env && env.BACKUP_KV) {
    await env.BACKUP_KV.put(KV_CUSTOM_CFG_KEY, JSON.stringify(cfg));
  }
}

async function buildAndCacheBackupSnapshot(env, options = {}) {
  const customCfg = await loadCustomConfig(env);
  const extraUrls = Array.isArray(customCfg.extraM3uUrls) ? customCfg.extraM3uUrls.filter(Boolean).slice(0, 8) : [];

  const [espnMatches, crexMatches, fcSlivMatches, eventsM3uTxt, willowTxt, bdTxt, globalTxt, ...extraTexts] = await Promise.all([
    fetchEspnScheduleMatches(),
    fetchCrexCricketMatches(),
    fetchFanCodeAndSonyEvents(),
    fetchTextSafe(DEFAULT_STREAM_FEEDS.eventsM3u, 7000),
    fetchTextSafe(DEFAULT_STREAM_FEEDS.willowM3u, 6000),
    fetchTextSafe(DEFAULT_STREAM_FEEDS.bdSportsM3u, 6000),
    fetchTextSafe(DEFAULT_STREAM_FEEDS.globalSportsM3u, 7000),
    ...extraUrls.map((u) => fetchTextSafe(u, 6000))
  ]);

  const inlineEntries = customCfg.inlineM3u ? parseM3uContent(customCfg.inlineM3u, "Custom M3U") : [];
  const customExtraEntries = extraTexts.flatMap((t, idx) => parseM3uContent(t, `Custom Feed ${idx + 1}`));
  const eventM3uEntries = parseM3uContent(eventsM3uTxt, "Live Event M3U");
  const channelPool = [
    ...inlineEntries,
    ...customExtraEntries,
    ...parseM3uContent(willowTxt, "Willow Cricket"),
    ...parseM3uContent(bdTxt, "BD Sports"),
    ...parseM3uContent(globalTxt, "Global Sports").slice(0, 80)
  ];

  // Deduplicate channels by URL
  const seenChUrl = new Set();
  const cleanChannels = [];
  for (const ch of channelPool) {
    if (seenChUrl.has(ch.url)) continue;
    seenChUrl.add(ch.url);
    cleanChannels.push({
      id: stableId(`ch:${ch.url}`, 700000),
      name: ch.title,
      category: ch.group || "Sports",
      logo: ch.logo,
      links: [{
        title: ch.title,
        link: ch.url,
        headers: ch.headers || {},
        drmLicense: ch.drmLicense || "",
        source: ch.source
      }]
    });
  }

  // Merge FanCode / SonyLiv + ESPN + CREX + Admin Custom Matches
  const combinedMap = new Map();
  const addOrMergeMatch = (m) => {
    const key = `${m.category.toLowerCase()}|${normalizeToken(m.teamA)}|${normalizeToken(m.teamB)}`;
    const prev = combinedMap.get(key);
    if (!prev) {
      combinedMap.set(key, { ...m, streams: [...(m.streams || [])] });
    } else {
      const seenUrls = new Set(prev.streams.map((s) => s.url));
      for (const s of m.streams || []) {
        if (!seenUrls.has(s.url)) {
          prev.streams.push(s);
          seenUrls.add(s.url);
        }
      }
      if (m.status === "LIVE") prev.status = "LIVE";
      if (!prev.eventLogo && m.eventLogo) prev.eventLogo = m.eventLogo;
    }
  };

  for (const cm of customCfg.customMatches || []) addOrMergeMatch(cm);
  for (const m of fcSlivMatches) addOrMergeMatch(m);
  for (const m of crexMatches) addOrMergeMatch(m);
  for (const m of espnMatches) addOrMergeMatch(m);

  // Also convert direct `Team A vs Team B` items in events.m3u8 cleanly into merged events
  const allChannelsForMatch = [...inlineEntries, ...customExtraEntries, ...eventM3uEntries, ...channelPool];
  for (const em of eventM3uEntries) {
    if (/\s+vs\s+/i.test(em.title)) {
      let rawTitle = em.title;
      let tourName = em.group || "Live Sports";
      const bracketMatch = rawTitle.match(/^\[([^\]]+)\]\s*(.+)$/);
      if (bracketMatch) {
        tourName = cleanStr(bracketMatch[1]) || tourName;
        rawTitle = cleanStr(bracketMatch[2]);
      }
      const [matchCore, pipeChannel] = rawTitle.split(/\s*\|\s*/, 2);
      const parts = matchCore.split(/\s+vs\s+/i);
      const teamA = cleanStr(parts[0]);
      const teamB = cleanStr(parts[1] || "")
        .replace(/\s+\d+\s*\([^)]+\)\s*$/, "")
        .replace(/\s*\([^)]+\)\s*$/, "")
        .trim();
      if (!teamA || !teamB) continue;
      const streamLabel = cleanStr(pipeChannel || rawTitle.match(/\(([^)]+)\)\s*$/)?.[1] || "Live HD");
      addOrMergeMatch({
        source: "events_m3u8",
        category: detectSportCategory(tourName, em.title, em.group),
        tournament: tourName,
        teamA,
        teamB,
        teamAFlag: em.logo,
        teamBFlag: em.logo,
        eventLogo: em.logo,
        status: "LIVE",
        epochMs: Date.now(),
        streams: [{ title: streamLabel, url: em.url, headers: em.headers }]
      });
    }
  }

  // Attach matched broadcaster channels + optional live health probe
  const events = [];
  for (const m of combinedMap.values()) {
    const autoMatches = findMatchingChannelsForMatch(m, allChannelsForMatch);
    const seen = new Set(m.streams.map((s) => s.url));
    for (const ch of autoMatches) {
      if (!seen.has(ch.url)) {
        m.streams.push({ title: ch.title, url: ch.url, headers: ch.headers || {}, source: ch.source });
        seen.add(ch.url);
      }
    }
    if (!m.streams.length) continue; // Only include matches that actually have >=1 working stream candidate
    const title = m.teamA.toLowerCase() === m.teamB.toLowerCase() ? m.teamA : `${m.teamA} vs ${m.teamB}`;
    const isoDate = new Date(m.epochMs || Date.now());
    const dStr = `${String(isoDate.getUTCDate()).padStart(2, "0")}/${String(isoDate.getUTCMonth() + 1).padStart(2, "0")}/${isoDate.getUTCFullYear()}`;
    const tStr = `${String(isoDate.getUTCHours()).padStart(2, "0")}:${String(isoDate.getUTCMinutes()).padStart(2, "0")}:00`;
    events.push({
      id: stableId(`${m.category}|${m.teamA}|${m.teamB}`, 300000),
      title,
      cat: m.category,
      status: m.status,
      links: m.streams.map((s) => s.title),
      eventInfo: {
        category: m.category,
        eventName: m.tournament,
        eventLogo: m.eventLogo,
        teamAName: m.teamA,
        teamBName: m.teamB,
        teamAFlag: m.teamAFlag,
        teamBFlag: m.teamBFlag,
        date: dStr,
        time: tStr
      },
      channels_data: m.streams.map((s) => ({
        title: s.title,
        link: s.url,
        headers: s.headers || {},
        source: s.source || m.source
      }))
    });
  }

  // Sort LIVE first
  events.sort((a, b) => (a.status === "LIVE" ? 0 : 1) - (b.status === "LIVE" ? 0 : 1));

  // Optional fast probe on first 10 live stream URLs when requested
  let probedOnline = null;
  if (options.probe) {
    const urls = events.flatMap((e) => e.channels_data.map((c) => c.link)).slice(0, 10);
    const checks = await Promise.all(urls.map((u) => probeStreamHealth(u)));
    probedOnline = checks.filter(Boolean).length;
  }

  const nowMs = Date.now();
  const snapshot = {
    ok: true,
    engine: "PlayLive Backup Stream Engine",
    updatedAtEpochMs: nowMs,
    LastUpdateTime: fmtUtc(nowMs),
    Live: String(events.filter((e) => e.status === "LIVE").length).padStart(2, "0"),
    Upcoming: String(events.filter((e) => e.status === "UPCOMING").length).padStart(2, "0"),
    Finish: String(events.filter((e) => e.status === "FINISHED").length).padStart(2, "0"),
    sourcesSummary: {
      espnMatches: espnMatches.length,
      crexMatches: crexMatches.length,
      fancodeAndSony: fcSlivMatches.length,
      channelsCount: cleanChannels.length,
      kvBound: Boolean(env && env.BACKUP_KV),
      probedOnline
    },
    events,
    highlights: [],
    channels: cleanChannels.slice(0, 120)
  };

  let fbSync = { pushed: 0, mode: "read-only" };
  try {
    fbSync = await syncSnapshotToFirestore(env, snapshot, Boolean(options.forcePush));
  } catch (_) {}
  snapshot.sourcesSummary.firebaseProject = getFirebaseProjectId(env);
  snapshot.sourcesSummary.firebaseSyncMode = fbSync.mode;

  MEM_SNAPSHOT = snapshot;
  if (env && env.BACKUP_KV) {
    const kvDigest = computeSnapshotDigest(snapshot);
    const kvAgeMs = Date.now() - MEM_KV_LAST_PUSH.pushedAtMs;
    if (options.forcePush || kvDigest !== MEM_KV_LAST_PUSH.digest || kvAgeMs >= 1800000) {
      await env.BACKUP_KV.put(KV_SNAPSHOT_KEY, JSON.stringify(snapshot));
      MEM_KV_LAST_PUSH = { digest: kvDigest, pushedAtMs: Date.now() };
    }
  }
  return snapshot;
}

async function getSnapshot(env) {
  if (MEM_SNAPSHOT && Date.now() - MEM_SNAPSHOT.updatedAtEpochMs < 300000) {
    return MEM_SNAPSHOT;
  }
  if (env && env.BACKUP_KV) {
    try {
      const raw = await env.BACKUP_KV.get(KV_SNAPSHOT_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && Array.isArray(parsed.events)) {
          MEM_SNAPSHOT = parsed;
          return parsed;
        }
      }
    } catch (_) {}
  }
  return await buildAndCacheBackupSnapshot(env);
}

function buildM3uPlaylist(snapshot) {
  const lines = ["#EXTM3U"];
  for (const ev of snapshot.events || []) {
    for (const ch of ev.channels_data || []) {
      const logo = ev.eventInfo?.eventLogo || ev.eventInfo?.teamAFlag || "";
      const grp = `${ev.cat}: ${ev.title}`;
      lines.push(`#EXTINF:-1 tvg-logo="${logo}" group-title="${grp.replace(/"/g, "")}",${ev.title} - ${ch.title}`);
      if (ch.headers?.["User-Agent"]) lines.push(`#EXTVLCOPT:http-user-agent=${ch.headers["User-Agent"]}`);
      if (ch.headers?.Referer) lines.push(`#EXTVLCOPT:http-referrer=${ch.headers.Referer}`);
      lines.push(ch.link);
    }
  }
  for (const ch of snapshot.channels || []) {
    const s0 = ch.links?.[0];
    if (!s0?.link) continue;
    lines.push(`#EXTINF:-1 tvg-logo="${ch.logo || ""}" group-title="LIVE TV: ${cleanStr(ch.category).replace(/"/g, "")}",${ch.name}`);
    if (s0.headers?.["User-Agent"]) lines.push(`#EXTVLCOPT:http-user-agent=${s0.headers["User-Agent"]}`);
    if (s0.headers?.Referer) lines.push(`#EXTVLCOPT:http-referrer=${s0.headers.Referer}`);
    lines.push(s0.link);
  }
  return lines.join("\n") + "\n";
}

function renderDashboardHtml(origin) {
  return `<!DOCTYPE html>
<html lang="bn">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1.0" />
  <title>PlayLive Backup Stream Engine</title>
  <style>
    *{box-sizing:border-box;margin:0;padding:0;font-family:system-ui,-apple-system,sans-serif}
    body{background:#050814;color:#f8fafc;padding:18px;max-width:960px;margin:0 auto}
    .card{background:rgba(255,255,255,0.04);border:1px solid rgba(255,255,255,0.12);border-radius:14px;padding:16px;margin-bottom:14px}
    h1{font-size:20px;color:#00e5ff;margin-bottom:6px}
    p{font-size:13px;color:#94a3b8;line-height:1.5}
    .row{display:flex;gap:8px;flex-wrap:wrap;margin-top:10px}
    button{padding:9px 14px;border-radius:10px;border:none;font-weight:700;cursor:pointer;background:#00e5ff;color:#02101a}
    button.sec{background:#1e293b;color:#e2e8f0;border:1px solid #334155}
    input,textarea{width:100%;padding:9px 11px;border-radius:9px;border:1px solid #334155;background:#0f172a;color:#fff;margin-top:6px;font-size:13px}
    label{font-size:12px;color:#cbd5e1;font-weight:700;display:block;margin-top:10px}
    code{background:rgba(0,229,255,0.12);color:#38bdf8;padding:2px 6px;border-radius:6px;font-size:12px}
    .grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(260px,1fr));gap:10px;margin-top:10px}
    .ev{background:rgba(255,255,255,0.03);border:1px solid rgba(255,255,255,0.09);border-radius:12px;padding:10px}
  </style>
</head>
<body>
  <div class="card">
    <h1>⚡ PlayLive Backup Stream Engine (Standby Mode)</h1>
    <p>সম্পূর্ণ আলাদা ব্যাকআপ সার্ভার — মূল অ্যাপ/ক্লায়েন্ট API অক্ষত রেখেই ESPN, CREX, FanCode, SonyLiv ও M3U প্লেলিস্ট থেকে অটো স্ট্রিম সংগ্রহ করে।</p>
    <div id="stats" style="margin-top:10px;font-size:13px;color:#34d399;font-weight:700;">Loading...</div>
    <div class="row">
      <button onclick="syncNow(false)">🔄 Sync Sources Now</button>
      <button class="sec" onclick="syncNow(true)">🩺 Sync & Health Probe</button>
      <button class="sec" onclick="copyText('${origin}/api/backup/feed.json')">🔗 Copy Backup JSON Link</button>
      <button class="sec" onclick="copyText('${origin}/api/backup/playlist.m3u')">📺 Copy Backup M3U Link</button>
    </div>
  </div>

  <div class="card">
    <h2 style="font-size:15px;color:#f59e0b;">🔑 Admin Secret & Custom M3U Sources</h2>
    <label>Admin Secret (Worker ADMIN_SECRET)</label>
    <input id="adm_secret" type="password" placeholder="5970208104" />
    <label>Extra M3U URLs (এক লাইনে একটি URL)</label>
    <textarea id="extra_urls" rows="3" placeholder="https://example.com/sports.m3u"></textarea>
    <label>Custom Inline #EXTM3U Channels (সরাসরি চ্যানেল পেস্ট করুন)</label>
    <textarea id="inline_m3u" rows="4" placeholder="#EXTM3U&#10;#EXTINF:-1,T Sports HD&#10;https://.../index.m3u8"></textarea>
    <div class="row">
      <button onclick="saveSources()">💾 Save Custom Sources & Re-Sync</button>
    </div>
  </div>

  <div class="card">
    <h2 style="font-size:15px;color:#38bdf8;">📋 Auto-Matched Live & Upcoming Events (<span id="evCount">0</span>)</h2>
    <div id="eventsBox" class="grid"></div>
  </div>

  <script>
    const q = new URLSearchParams(location.search);
    if (q.get("admin")) localStorage.setItem("bkp_adm_sec", q.get("admin"));
    document.getElementById("adm_secret").value = localStorage.getItem("bkp_adm_sec") || "";
    function getSec(){ const v = document.getElementById("adm_secret").value.trim(); if(v) localStorage.setItem("bkp_adm_sec", v); return v; }
    function copyText(t){ navigator.clipboard?.writeText(t); alert("Copied: " + t); }

    async function loadData(){
      const r = await fetch("/api/backup/feed.json");
      const j = await r.json();
      document.getElementById("evCount").textContent = String((j.events || []).length);
      document.getElementById("stats").textContent =
        "Live: " + j.Live + " • Upcoming: " + j.Upcoming + " • Channels: " + (j.channels||[]).length +
        " • KV: " + (j.sourcesSummary?.kvBound ? "Connected" : "Memory-Only") +
        " • Firebase: " + (j.sourcesSummary?.firebaseProject || "gen-lang-client-0892865695") +
        " (" + (j.sourcesSummary?.firebaseSyncMode || "read-only") + ") • Updated: " + j.LastUpdateTime;
      document.getElementById("eventsBox").innerHTML = (j.events || []).slice(0, 40).map(e =>
        '<div class="ev"><div style="font-size:11px;color:#38bdf8;font-weight:700">' + e.cat + ' • ' + e.status +
        '</div><div style="font-size:13.5px;font-weight:800;margin:4px 0">' + e.title +
        '</div><div style="font-size:11px;color:#94a3b8">' + (e.channels_data||[]).length + ' Auto-Matched Stream(s)</div></div>'
      ).join("");

      const sec = getSec();
      if (sec) {
        const cr = await fetch("/api/backup/sources?admin=" + encodeURIComponent(sec));
        if (cr.ok) {
          const cj = await cr.json();
          document.getElementById("extra_urls").value = (cj.config?.extraM3uUrls || []).join("\\n");
          document.getElementById("inline_m3u").value = cj.config?.inlineM3u || "";
        }
      }
    }
    async function syncNow(probe){
      const sec = getSec();
      if (!sec) return alert("Enter Admin Secret first!");
      const r = await fetch("/api/backup/sync?probe=" + (probe ? "1" : "0") + "&admin=" + encodeURIComponent(sec), { method: "POST" });
      const j = await r.json();
      if (!r.ok) return alert(j.error || "Sync failed");
      await loadData();
    }
    async function saveSources(){
      const sec = getSec();
      if (!sec) return alert("Enter Admin Secret first!");
      const extraM3uUrls = document.getElementById("extra_urls").value.split(/\\r?\\n/).map(s => s.trim()).filter(Boolean);
      const inlineM3u = document.getElementById("inline_m3u").value;
      const r = await fetch("/api/backup/sources?admin=" + encodeURIComponent(sec), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ extraM3uUrls, inlineM3u })
      });
      const j = await r.json();
      if (!r.ok) return alert(j.error || "Save failed");
      await loadData();
      alert("Saved & synced!");
    }
    loadData();
  </script>
</body>
</html>`;
}

export default {
  async scheduled(event, env, ctx) {
    ctx.waitUntil(buildAndCacheBackupSnapshot(env, { probe: false }));
  },

  async fetch(request, env) {
    if (request.method === "OPTIONS") {
      return new Response(null, { status: 204, headers: CORS_HEADERS });
    }
    const url = new URL(request.url);

    if (url.pathname === "/health") {
      const snap = await getSnapshot(env);
      return jsonResp({
        ok: true,
        service: "PlayLive Backup Stream Engine",
        kvConnected: Boolean(env && env.BACKUP_KV),
        firebaseProject: getFirebaseProjectId(env),
        firebaseDatabase: getFirebaseDbId(env),
        firebaseWriteConfigured: Boolean(env && env.FIREBASE_CLIENT_EMAIL && env.FIREBASE_PRIVATE_KEY),
        eventsCount: (snap.events || []).length,
        channelsCount: (snap.channels || []).length,
        lastUpdate: snap.LastUpdateTime
      });
    }

    if (url.pathname === "/api/backup/firebase-catalog") {
      const items = await fetchPublicFirestoreCatalog(env);
      return jsonResp({
        ok: true,
        firebaseProject: getFirebaseProjectId(env),
        firebaseDatabase: getFirebaseDbId(env),
        count: items.length,
        items
      });
    }

    if (url.pathname === "/" || url.pathname === "/admin" || url.pathname === "/admin/") {
      return new Response(renderDashboardHtml(url.origin), {
        status: 200,
        headers: { ...CORS_HEADERS, "Content-Type": "text/html; charset=utf-8" }
      });
    }

    if (url.pathname === "/api/backup/sources") {
      if (!isAuthorizedAdmin(request, url, env)) {
        return jsonResp({ ok: false, error: "Unauthorized" }, 401);
      }
      if (request.method === "GET") {
        const cfg = await loadCustomConfig(env);
        return jsonResp({ ok: true, config: cfg });
      }
      if (request.method === "POST") {
        const body = await request.json().catch(() => ({}));
        const cur = await loadCustomConfig(env);
        const next = {
          extraM3uUrls: Array.isArray(body.extraM3uUrls) ? body.extraM3uUrls : cur.extraM3uUrls,
          inlineM3u: typeof body.inlineM3u === "string" ? body.inlineM3u : cur.inlineM3u,
          customMatches: Array.isArray(body.customMatches) ? body.customMatches : cur.customMatches
        };
        await saveCustomConfig(env, next);
        const snap = await buildAndCacheBackupSnapshot(env, { probe: false });
        return jsonResp({ ok: true, eventsCount: snap.events.length, channelsCount: snap.channels.length });
      }
    }

    if (url.pathname === "/api/backup/sync") {
      if (!isAuthorizedAdmin(request, url, env)) {
        return jsonResp({ ok: false, error: "Unauthorized" }, 401);
      }
      const probe = url.searchParams.get("probe") === "1";
      const snap = await buildAndCacheBackupSnapshot(env, { probe, forcePush: true });
      return jsonResp(snap);
    }

    if (!isAuthorizedReader(request, url, env)) {
      return jsonResp({ ok: false, error: "Invalid API Token" }, 403);
    }

    if (url.pathname === "/api/backup/feed.json" || url.pathname === "/api/v1/user.json") {
      const snap = await getSnapshot(env);
      return jsonResp({
        NAME: "PlayLive Backup Stream Engine",
        LastUpdateTime: snap.LastUpdateTime,
        Live: snap.Live,
        Upcoming: snap.Upcoming,
        Finish: snap.Finish,
        sourcesSummary: snap.sourcesSummary,
        events: snap.events,
        highlights: snap.highlights,
        channels: snap.channels
      });
    }

    if (url.pathname === "/api/backup/playlist.m3u" || url.pathname === "/api/backup/playlist.m3u8") {
      const snap = await getSnapshot(env);
      return new Response(buildM3uPlaylist(snap), {
        status: 200,
        headers: {
          ...CORS_HEADERS,
          "Content-Type": "audio/x-mpegurl; charset=utf-8",
          "Content-Disposition": 'inline; filename="backup-playlist.m3u"'
        }
      });
    }

    if (url.pathname === "/api/backup/app-cloud-sync") {
      const snap = await getSnapshot(env);
      const items = (snap.events || []).slice(0, 40).map((ev) => ({
        id: `bkp_${ev.id}`,
        ownerId: "backup_engine",
        itemType: "match",
        visibility: "public",
        title: ev.title,
        payloadJson: JSON.stringify({
          id: `bkp-${ev.id}`,
          tournament: `${ev.cat.toUpperCase()} | ${ev.eventInfo?.eventName || "BACKUP"}`,
          sport: ev.cat.toUpperCase().includes("CRICKET") ? "CRICKET" : ev.cat.toUpperCase().includes("BOXING") || ev.cat.toUpperCase().includes("MIXED") ? "BOXING" : "FOOTBALL",
          status: ev.status,
          matchTime: ev.eventInfo?.time || "Live",
          team1Name: ev.eventInfo?.teamAName || ev.title,
          team2Name: ev.eventInfo?.teamBName || "LIVE",
          team1FlagUrl: ev.eventInfo?.teamAFlag || "",
          team2FlagUrl: ev.eventInfo?.teamBFlag || "",
          provider: "ADMIN",
          streams: (ev.channels_data || []).map((c, idx) => ({
            id: `b-${idx + 1}`,
            name: c.title || `Backup ${idx + 1}`,
            quality: "FHD",
            url: c.link,
            userAgent: c.headers?.["User-Agent"] || null,
            referer: c.headers?.Referer || null,
            isDefault: idx === 0,
            isEnabled: true,
            priorityOrder: idx + 1,
            isBackup: true
          }))
        })
      }));
      return jsonResp({ ok: true, count: items.length, items });
    }

    return jsonResp({ ok: false, error: "Unknown backup route" }, 404);
  }
};
