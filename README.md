# VideoSchema AI — Implementasi

Implementasi kerangka kerja dari `desain-proyek-videoschema-ai-system.md`, dengan keputusan berikut yang sudah diterapkan di kode:

| Keputusan | Implementasi |
|---|---|
| Undo/redo | **Branching** — versi disimpan sebagai pohon (tabel `video_schema_versions` dengan `parent_id`), bukan history linear. Lihat `src/lib/videoSchema/patchEngine.ts`. |
| Checkpoint | Snapshot penuh dibuat otomatis setiap **20 patch** sejak snapshot leluhur terdekat (`CHECKPOINT_INTERVAL`). |
| Overlap teks | **Diperbolehkan** (layering) — sama sekali tidak divalidasi. |
| Overlap clip | **Tidak boleh** untuk clip dengan `zIndex` sama (dianggap 1 track). `zIndex` beda = track beda = boleh overlap (PiP). Lihat `checkClipTrackOverlap` di `validator.ts`. |
| Worker TTS/video-analysis/embedding | Panggil **Gemini REST API langsung** via `fetch` (`src/lib/gemini/*`), TIDAK lewat AI SDK. |
| Orkestrasi (briefing teks, Creative Strategy, Master Plan, edit-loop NL→Patch) | **AI SDK generik** (`ai` + `@ai-sdk/google`, `generateObject`) — lihat `src/lib/ai/*`. **Kecuali** giliran briefing yang menyertakan video, yang tetap lewat Gemini langsung karena harus "menonton" video. |
| Backend/DB | Next.js (App Router) + TypeScript + Drizzle ORM + Vercel Postgres (Neon), via `@neondatabase/serverless`. |
| Skala | Single-tenant hobby: tanpa job queue/worker terpisah, semua panggilan Gemini terjadi sinkron di dalam API route. |

## Alur produk (2 fase sebelum editing)

```
┌─────────────┐     user tekan tombol      ┌──────────────────┐     user approve      ┌───────────┐
│  BRIEFING   │ ──────────────────────────▶│   MASTER PLAN     │ ─────────────────────▶│ DETAILING │
│  (chat +    │   "Mulai buat Master Plan"  │  (3 tahap berantai)│   "Setujui & mulai    │ (edit-loop│
│  upload     │                             │                    │    edit"              │  chat +   │
│  video)     │                             │                    │                       │  timeline)│
└─────────────┘                             └──────────────────┘                        └───────────┘
```

### Fase 1 — Briefing (`status: briefing`)
Chat bebas SEBELUM ada JSON apapun. Tujuannya memastikan AI paham niche/goal/tone/batasan
user, bukan langsung menebak dari satu kalimat.
- User bisa upload video (`POST /api/uploads/video` → Gemini File API, ~48 jam, sementara).
- Kalau video ada di konteks, giliran chat itu dijawab lewat **Gemini langsung** (harus "menonton"
  videonya) — `runVideoAwareTurn` di `lib/ai/briefing.ts`. Giliran teks murni lewat AI SDK generik.
- AI menilai `readyForPlan` tiap giliran, TAPI itu cuma sinyal (badge "✓ AI merasa sudah cukup
  paham" di UI) — **user yang menekan tombol**, bukan otomatis lanjut.
- Hasil tiap giliran memperbarui `understoodBrief` (niche, goal, tone, platform, must-have, avoid)
  yang jadi input pipeline Master Plan.

### Fase 2 — Master Plan (`status: planning`) — pipeline 3 tahap, bukan 1x generate
Pola *Plan-and-Execute + Reflection* (lihat `lib/ai/masterPlanPipeline.ts`):

1. **Creative Strategy** (`creativeStrategy.ts`) — mikirin hook 3 detik pertama, alur emosi,
   kenapa audiens akan peduli, arah visual (pacing/mood/gaya teks), dan risiko generik. SENGAJA
   dipisah dari scene breakdown supaya model tidak lompat ke struktur generik.
2. **Scene Breakdown** (`masterPlan.ts`) — skeleton scene diturunkan DARI strategi tahap 1, tiap
   scene punya `strategyRationale` (bagian strategi mana yang dia jalankan) — transparan, bukan
   kotak hitam.
3. **Reflection / self-critique** (`planReflection.ts`) — model lain (atau panggilan terpisah)
   menilai apakah plan tahap 2 benar-benar menjalankan strategi tahap 1. Kalau tidak, **maksimal
   1x revisi otomatis** (bukan loop tanpa batas — anti-pattern yang sengaja dihindari).

Ketiga tahap ditampilkan ke user di `MasterPlanCard` — bukan cuma hasil akhir.

### Fase 3 — Detailing/editing (`status: detailing` dst.)
Sama seperti sebelumnya: chat edit-loop NL→Patch, timeline, undo/redo/branch.

## Menjalankan

```bash
npm install
cp .env.example .env.local   # isi DATABASE_URL (Neon) dan KEY_ENCRYPTION_SECRET
npm run db:push              # push schema Drizzle ke Neon
npx tsx scripts/seed.ts      # opsional: seed override family model
npm run dev
```

Alur pakai (belum ada auth — `userId` diisi manual/localStorage untuk demo):
1. Buka `/`, isi persona → project dibuat langsung dengan `status: briefing` (butuh minimal 1 API
   key Gemini via `POST /api/keys`, dan preferensi model `fast_multimodal` + `reasoning_planner`
   via `PUT /api/models/preferences`).
2. Di halaman project: chat briefing, upload video kalau ada, sampai muncul ringkasan brief.
3. Tekan **"Mulai buat Master Plan"** → pipeline 3 tahap jalan → tampil Strategy + Scenes + Critique.
4. **"Setujui & mulai edit"** → schema skeleton dibuat → lanjut ke chat edit + timeline seperti biasa.

## Struktur kode

```
src/db/schema.ts              tabel Drizzle (versioning branching, briefing, BYOK, model cache)
src/lib/videoSchema/
  types.ts                    VideoSchema v2 (Zod, enum tertutup)
  validator.ts                lock / referensi ID / overlap track
  patchEngine.ts               commit patch + branching undo/redo + checkpoint
  fromMasterPlan.ts            Master Plan -> skeleton VideoSchema
src/lib/gemini/                panggilan Gemini REST langsung (video-analysis, tts, embedding, file upload)
src/lib/ai/
  briefing.ts                  chat briefing (teks via AI SDK, video via Gemini langsung)
  creativeStrategy.ts           Master Plan pipeline tahap 1
  masterPlan.ts                 Master Plan pipeline tahap 2
  planReflection.ts             Master Plan pipeline tahap 3 (critique + revisi maks 1x)
  masterPlanPipeline.ts         orkestrator 3 tahap
  editLoop.ts                   edit-loop NL->Patch (fase detailing)
src/lib/keyManagement/         enkripsi key, failover multi-key, routing model by family
src/app/api/...                REST endpoints
src/app/, src/components/      UI (briefing chat, master plan card, timeline, chat edit, version graph)
```

## Yang SUDAH diimplementasikan penuh
- Fase briefing conversational dengan dukungan upload video sebagai konteks (Gemini File API).
- Pipeline Master Plan 3-tahap (Strategy → Scenes → Reflection) dengan revisi otomatis dibatasi 1x.
- Skema VideoSchema v2 lengkap dengan enum tertutup (Zod).
- Validator deterministik: lock, referensi ID, overlap track (clip), texts bebas overlap.
- Patch engine branching + checkpoint snapshot 20-patch, resolusi path `@id` yang robust terhadap reorder.
- Edit-loop NL→Patch dengan protokol: 1x re-prompt otomatis saat validasi gagal, lalu balik ke user.
- BYOK: enkripsi AES-256-GCM, failover multi-key (beda perlakuan quota/auth vs error lain).
- Model routing berbasis **family** (bukan nama model), tervalidasi 2x (simpan & pakai), cache `ListModels`.
- REST API penuh untuk siklus project → briefing → Master Plan (3 tahap) → skeleton → edit loop → undo/redo/branch.
- UI fungsional untuk seluruh alur di atas.

## Yang SENGAJA di-stub / di luar scope respons ini
Proyek aslinya mencakup rendering pipeline video sungguhan, yang merupakan sistem besar tersendiri (server rendering, ffmpeg/Remotion, upload aset ke blob storage, job queue render). Untuk implementasi ini:
- **Rendering/export video final belum ada.** VideoSchema tervalidasi sepenuhnya siap dikonsumsi renderer, tapi renderer itu sendiri (composite clips+teks+audio jadi file mp4) tidak ditulis di sini — pilih Remotion/ffmpeg sesuai kebutuhan skala hobby.
- **Penyimpanan permanen aset** (video sumber, hasil TTS, hasil render) belum ada — video briefing cuma disimpan sementara di Gemini File API (~48 jam). Kalau butuh dipakai lagi saat rendering nanti, perlu storage permanen (Vercel Blob paling native buat stack ini; Cloudflare R2 kalau volume/egress mulai jadi pertimbangan — lihat diskusi di history chat).
- **Estimasi durasi audio TTS** di `tts.ts` masih heuristik kasar dari ukuran payload — produksi butuh probe metadata riil (mis. ffprobe) sebelum dipakai sinkronisasi frame-accurate.
- **Auth** tidak diimplementasikan — `userId` dikirim mentah dari klien (cukup untuk hobby single-user, TIDAK aman untuk multi-user publik).
- **Cron sync `ListModels`** — endpoint manual (`POST /api/models`) sudah ada, tinggal dijadwalkan lewat Vercel Cron.

## Verifikasi
`npx tsc --noEmit` bersih dan `npx next build` sukses (16 route + 2 halaman ter-compile, termasuk App Router dynamic API routes, upload multipart, dan komponen client).

