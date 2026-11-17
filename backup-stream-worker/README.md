# PlayLive Backup Stream Engine

সম্পূর্ণ আলাদা ব্যাকআপ সার্ভার — আপনার চালু থাকা মেইন Worker (`masfi-tanha`), ক্লায়েন্ট API এবং Android অ্যাপে কোনো পরিবর্তন না করেই স্ট্যান্ডবাই হিসেবে থাকবে।

## এটির স্ট্রিম ও ম্যাচ সোর্স কী কী?
1. **লাইভ ম্যাচ শিডিউল:**
   - ESPN Soccer API (`eng.1`, `uefa.champions`, `esp.1`, `ita.1`, `ger.1`, `fra.1`, `uefa.europa`, `usa.1`, `ksa.1`)
   - CREX Cricket Live & Upcoming API (`api.goscorer.com`, `oc.crickapi.com`)
2. **অটো-আপডেট স্ট্রিম ও চ্যানেল:**
   - FanCode Live Events JSON (`drmlive/fancode-live-events`)
   - SonyLiv Live Events JSON (`drmlive/sliv-live-events`)
   - Live Events M3U8 (`doms9/iptv`), Willow Cricket M3U, BD/Sports IPTV M3U (`abusaeeidx/BDxTV`, `iptv-org/sports.m3u`)
3. **আপনার নিজস্ব প্রাইভেট সোর্স (Dashboard থেকে):**
   - `https://<your-backup-worker>.workers.dev/?admin=5970208104` এ ঢুকে নিজের প্রাইভেট M3U URL বা `#EXTM3U` চ্যানেল সেভ করতে পারবেন।

## Cloudflare-এ ডিপ্লয় করার নিয়ম (২ মিনিট)
1. Cloudflare Dashboard -> **Workers & Pages** -> **KV** -> একটি নতুন KV তৈরি করুন (নাম: `BACKUP_KV`)।
2. `wrangler.toml`-এ `BACKUP_KV`-এর `id` বসিয়ে কমেন্ট খুলে দিন।
3. এই ফোল্ডার থেকে ডিপ্লয় করুন:
   ```bash
   npx wrangler deploy
   ```
4. ডিপ্লয় হলে প্রতি ১০ মিনিটে Cron Trigger দিয়ে একা একা ম্যাচ ও স্ট্রিম আপডেট হতে থাকবে।

## Firebase Firestore Dual-Sync (ঐচ্ছিক, রিকমেন্ডেড)
- `wrangler.toml`-এ ইতিমধ্যেই আপনার প্রজেক্ট সেট করা আছে:
  - `FIREBASE_PROJECT_ID = "gen-lang-client-0892865695"`
  - `FIREBASE_DB_ID = "ai-studio-android-masfitan-78ded9dc-f39f-470c-86be-568fc24a8466"`
- Cron সিঙ্ক থেকে সরাসরি Firestore-এ ব্যাকআপ স্ট্যাটাস অটো-পুশ করতে চাইলে Google Cloud Service Account JSON থেকে দুটি secret সেট করুন:
  ```bash
  npx wrangler secret put FIREBASE_CLIENT_EMAIL
  npx wrangler secret put FIREBASE_PRIVATE_KEY
  ```
- secret না দিলেও **Backup Firebase Catalog JSON (`/api/backup/firebase-catalog`)** ও **Public Firestore Read Fallback** সবসময় কাজ করবে।

## প্রধান Endpoint সমূহ (চাইলেই মেইন অ্যাপে যোগ করতে পারবেন)
- **Dashboard UI:** `/?admin=5970208104`
- **Backup JSON Feed:** `/api/backup/feed.json` (অথবা `/api/v1/user.json` ফরম্যাট)
- **Backup M3U Playlist:** `/api/backup/playlist.m3u`
- **APK Cloud-Sync Format:** `/api/backup/app-cloud-sync`
- **Firebase Catalog Snapshot:** `/api/backup/firebase-catalog`
- **Health Check:** `/health`
