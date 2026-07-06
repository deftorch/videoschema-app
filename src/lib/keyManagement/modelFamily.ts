import { z } from "zod";
import { eq, and } from "drizzle-orm";
import { db } from "@/db/client";
import { modelFamilyOverrides, userModelPreferences, geminiModelsCache } from "@/db/schema";

/**
 * Family, bukan nama model — nama model berubah tiap rilis, bentuk
 * konfigurasi (apa yang bisa diatur) jauh lebih stabil (§12).
 */
export const MODEL_FAMILIES = ["reasoning_planner", "fast_multimodal", "tts", "embedding", "generic"] as const;
export type ModelFamily = (typeof MODEL_FAMILIES)[number];

export const configSchemas = {
  reasoning_planner: z.object({
    reasoningEffort: z.enum(["low", "medium", "high"]).default("medium"),
    temperature: z.number().min(0).max(2).default(1.0),
    maxOutputTokens: z.number().int().min(256).max(65536).default(8192),
  }),
  fast_multimodal: z.object({
    videoFps: z.number().min(0.1).max(10).default(1),
    mediaResolution: z.enum(["low", "medium", "high"]).default("medium"),
    temperature: z.number().min(0).max(2).default(0.4),
  }),
  tts: z.object({
    voiceId: z.string(),
    multiSpeaker: z.boolean().default(false),
    styleDirection: z.string().max(500).optional(),
    speakingRate: z.number().min(0.5).max(2).default(1.0),
  }),
  embedding: z.object({
    taskType: z.enum(["RETRIEVAL_QUERY", "RETRIEVAL_DOCUMENT", "SEMANTIC_SIMILARITY", "CLASSIFICATION"]),
    outputDimensionality: z.number().int().optional(),
  }),
  // Fallback untuk model baru yang belum dikenal pattern manapun — lebih
  // aman daripada menampilkan field yang ternyata tidak didukung.
  generic: z.object({
    temperature: z.number().min(0).max(2).default(1.0),
    maxOutputTokens: z.number().int().min(256).max(65536).default(8192),
  }),
} satisfies Record<ModelFamily, z.ZodTypeAny>;

/** Cocokkan modelId ke pattern SQL LIKE sederhana ('%' sebagai wildcard). */
function matchesPattern(modelId: string, pattern: string): boolean {
  const escaped = pattern.replace(/[.+^${}()|[\]\\]/g, "\\$&").replace(/%/g, ".*");
  return new RegExp(`^${escaped}$`).test(modelId);
}

/** Tentukan family untuk modelId — cek override table dulu, baru heuristik nama. */
export async function resolveModelFamily(modelId: string): Promise<ModelFamily> {
  const overrides = await db.select().from(modelFamilyOverrides);
  for (const o of overrides) {
    if (matchesPattern(modelId, o.modelIdPattern)) return o.family as ModelFamily;
  }

  // Heuristik fallback kalau belum ada override eksplisit.
  if (/tts/i.test(modelId)) return "tts";
  if (/embed/i.test(modelId)) return "embedding";
  if (/pro|reasoning|thinking/i.test(modelId)) return "reasoning_planner";
  if (/flash|lite/i.test(modelId)) return "fast_multimodal";
  return "generic";
}

export async function validateModelConfig(family: ModelFamily, config: unknown) {
  return configSchemas[family].parse(config);
}

/**
 * Ambil preferensi model user untuk suatu task, plus validasi ULANG config
 * tepat sebelum dipakai (bukan hanya saat disimpan) — model bisa deprecated
 * atau field jadi tidak kompatibel di antara waktu simpan & waktu pakai.
 */
export async function getPreferredModel(userId: string, taskType: ModelFamily) {
  const [pref] = await db
    .select()
    .from(userModelPreferences)
    .where(and(eq(userModelPreferences.userId, userId), eq(userModelPreferences.taskType, taskType)))
    .limit(1);

  if (!pref) throw new Error(`Belum ada preferensi model untuk task "${taskType}". Set dulu lewat UI.`);

  const [cached] = await db
    .select()
    .from(geminiModelsCache)
    .where(eq(geminiModelsCache.modelId, pref.modelId))
    .limit(1);

  if (!cached) {
    // Model yang di-pin user sudah tidak muncul di ListModels terbaru.
    throw new Error(
      `Model "${pref.modelId}" yang dipilih tidak lagi terdaftar di Gemini ListModels. Pilih model lain di UI.`
    );
  }

  const family = await resolveModelFamily(pref.modelId);
  const config = await validateModelConfig(family, pref.config);

  return { modelId: pref.modelId, family, config };
}
