import { z } from "zod";

/**
 * VideoSchema v2 — sumber tunggal kebenaran untuk representasi video.
 *
 * Prinsip (lihat dokumen desain §3):
 * - Semua field kategorikal pakai enum tertutup (jangan string bebas) supaya
 *   renderer tidak menerima nilai halusinasi dari AI.
 * - `x`/`y` posisi: persen (0-100) dari kiri-atas kanvas. Nilai negatif atau
 *   >100 diperbolehkan secara sengaja untuk elemen yang sedang masuk/keluar
 *   dari tepi kanvas (mis. animasi slide-in dari luar frame).
 * - `zIndex` eksplisit di setiap elemen. Urutan render TIDAK bergantung pada
 *   urutan array — supaya edit-loop AI yang menyisipkan/menghapus elemen
 *   sebagian tidak mengacak urutan visual.
 * - `zIndex` pada `clips[]` juga dipakai sebagai identitas "track": dua clip
 *   dengan `zIndex` sama dianggap berada di track yang sama dan TIDAK BOLEH
 *   overlap waktu. Clip dengan `zIndex` berbeda dianggap track berbeda dan
 *   boleh tumpang tindih (mis. picture-in-picture).
 * - `locked: boolean` di tiap elemen: AI tidak boleh menimpa elemen yang
 *   sedang dikunci user (lihat validator.ts).
 */

// ---------------------------------------------------------------------------
// Enum whitelist — TAMBAHKAN nilai baru di sini, jangan biarkan renderer
// menerima string bebas dari output model.
// ---------------------------------------------------------------------------

export const ClipTypeEnum = z.enum(["image", "video"]);

export const FitEnum = z.enum(["cover", "contain", "fill"]);

export const ClipAnimationEnum = z.enum([
  "none",
  "zoom_in_slow",
  "zoom_in_fast",
  "zoom_out_slow",
  "zoom_out_fast",
  "pan_left",
  "pan_right",
  "pan_up",
  "pan_down",
  "ken_burns",
]);

export const ClipEffectEnum = z.enum([
  "none",
  "grayscale",
  "sepia",
  "blur_light",
  "blur_heavy",
  "vignette",
  "film_grain",
  "chromatic_aberration",
  "sharpen",
]);

export const ColorGradeEnum = z.enum([
  "none",
  "warm",
  "cool",
  "cinematic_teal_orange",
  "high_contrast_bw",
  "vintage_fade",
  "vibrant_saturated",
]);

export const TextAnimationEnum = z.enum([
  "none",
  "fade_in",
  "fade_in_out",
  "pop_in",
  "typewriter",
  "slide_in_left",
  "slide_in_right",
  "slide_in_bottom",
  "bounce",
  "highlight_word_by_word",
]);

export const StickerAnimationEnum = z.enum([
  "none",
  "fade_in",
  "pop_in",
  "bounce",
  "spin_in",
  "shake",
]);

export const TransitionTypeEnum = z.enum([
  "cut",
  "fade",
  "crossfade",
  "wipe_left",
  "wipe_right",
  "slide_up",
  "zoom_blur",
]);

export const AudioRoleEnum = z.enum(["sfx", "music_cue"]);

export const PlatformEnum = z.enum([
  "tiktok",
  "instagram_reels",
  "youtube_shorts",
  "youtube_landscape",
  "custom",
]);

// ---------------------------------------------------------------------------
// Sub-tipe umum
// ---------------------------------------------------------------------------

/** Persen 0-100 dari kiri-atas kanvas. Boleh <0 atau >100 secara sengaja
 * (elemen sedang masuk/keluar dari tepi kanvas selama animasi). */
export const PositionSchema = z.object({
  x: z.number(),
  y: z.number(),
});

const ElementBase = z.object({
  id: z.string().min(1),
  zIndex: z.number().int().default(0),
  locked: z.boolean().default(false),
});

// ---------------------------------------------------------------------------
// Elemen-elemen VideoSchema
// ---------------------------------------------------------------------------

export const VoiceoverSchema = ElementBase.extend({
  text: z.string().min(1),
  voiceId: z.string().min(1),
  language: z.string().min(1),
  startTime: z.number().min(0),
  duration: z.number().positive(),
  speed: z.number().min(0.5).max(2).default(1.0),
  pitch: z.number().min(-20).max(20).default(0),
  provider: z.string().default("gemini_tts"),
  ducking: z.boolean().default(true),
});

export const ClipSchema = ElementBase.extend({
  type: ClipTypeEnum,
  source: z.string().min(1), // Vercel Blob URL / asset id
  /** Waktu di video SUMBER (detik). Krusial untuk clipping dari video panjang. */
  sourceStartTime: z.number().min(0).default(0),
  /** Waktu di TIMELINE OUTPUT (detik). */
  startTime: z.number().min(0),
  duration: z.number().positive(),
  fit: FitEnum.default("cover"),
  scale: z.number().positive().default(1.0),
  animation: ClipAnimationEnum.default("none"),
  effects: z.array(ClipEffectEnum).default([]),
  keyframes: z.record(z.string(), z.unknown()).default({}),
});

export const AudioSchema = ElementBase.extend({
  role: AudioRoleEnum.default("sfx"),
  source: z.string().min(1),
  startTime: z.number().min(0),
  duration: z.number().positive(),
  volume: z.number().min(0).max(2).default(1.0),
});

export const TextSchema = ElementBase.extend({
  text: z.string().min(1),
  startTime: z.number().min(0),
  duration: z.number().positive(),
  position: PositionSchema,
  fontSize: z.number().positive().default(48),
  fontFamily: z.string().default("Inter"),
  color: z.string().default("#FFFFFF"),
  animation: TextAnimationEnum.default("fade_in"),
});

export const StickerSchema = ElementBase.extend({
  name: z.string().min(1),
  source: z.string().min(1),
  startTime: z.number().min(0),
  duration: z.number().positive(),
  position: PositionSchema,
  scale: z.number().positive().default(1.0),
  animation: StickerAnimationEnum.default("none"),
});

export const TransitionSchema = z.object({
  id: z.string().min(1),
  type: TransitionTypeEnum,
  /** Merujuk ke dua id di clips[] yang bersebelahan di timeline. */
  betweenClipId: z.string().min(1),
  andClipId: z.string().min(1),
  duration: z.number().positive().default(0.5),
});

export const ChapterSchema = z.object({
  id: z.string().min(1),
  title: z.string().min(1),
  startTime: z.number().min(0),
});

export const WatermarkSchema = z.object({
  enabled: z.boolean().default(false),
  source: z.string().optional(),
  position: PositionSchema.default({ x: 90, y: 90 }),
  opacity: z.number().min(0).max(1).default(0.8),
});

export const BackgroundMusicSchema = z.object({
  source: z.string().optional(),
  volume: z.number().min(0).max(2).default(0.5),
  loop: z.boolean().default(true),
});

export const GlobalSettingsSchema = z.object({
  colorGrade: ColorGradeEnum.default("none"),
  watermark: WatermarkSchema.default({}),
  chapters: z.array(ChapterSchema).default([]),
  backgroundMusic: BackgroundMusicSchema.default({}),
});

export const MetadataSchema = z.object({
  schemaVersion: z.number().int().min(1),
  title: z.string().default(""),
  platform: PlatformEnum.default("tiktok"),
  width: z.number().int().positive().default(1080),
  height: z.number().int().positive().default(1920),
  duration: z.number().positive(),
  fps: z.number().int().positive().default(30),
  backgroundColor: z.string().default("#000000"),
});

export const VideoSchemaV2 = z.object({
  metadata: MetadataSchema,
  globalSettings: GlobalSettingsSchema.default({}),
  voiceovers: z.array(VoiceoverSchema).default([]),
  clips: z.array(ClipSchema).default([]),
  audio: z.array(AudioSchema).default([]),
  texts: z.array(TextSchema).default([]),
  stickers: z.array(StickerSchema).default([]),
  transitions: z.array(TransitionSchema).default([]),
});

export type VideoSchema = z.infer<typeof VideoSchemaV2>;
export type Clip = z.infer<typeof ClipSchema>;
export type TextElement = z.infer<typeof TextSchema>;
export type Voiceover = z.infer<typeof VoiceoverSchema>;
export type Sticker = z.infer<typeof StickerSchema>;
export type AudioElement = z.infer<typeof AudioSchema>;

/** Nama array elemen yang valid — dipakai untuk memvalidasi path JSON Patch. */
export const ELEMENT_ARRAYS = [
  "voiceovers",
  "clips",
  "audio",
  "texts",
  "stickers",
] as const;
export type ElementArrayName = (typeof ELEMENT_ARRAYS)[number];

export function emptyVideoSchema(durationSeconds: number, title = ""): VideoSchema {
  return VideoSchemaV2.parse({
    metadata: { schemaVersion: 1, title, duration: durationSeconds },
    globalSettings: {},
    voiceovers: [],
    clips: [],
    audio: [],
    texts: [],
    stickers: [],
    transitions: [],
  });
}
