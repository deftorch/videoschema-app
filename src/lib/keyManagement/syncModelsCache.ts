import { listGeminiModels } from "../gemini/client";
import { db } from "@/db/client";
import { geminiModelsCache } from "@/db/schema";
import { sql } from "drizzle-orm";

/**
 * Dipanggil periodik (cron Vercel, mis. tiap 6 jam) memakai salah satu key
 * dari pool mana pun (least-privilege: cukup 1 key aktif, tidak perlu punya
 * user tertentu). Dropdown UI baca dari tabel ini, bukan hardcode daftar
 * model — model baru otomatis muncul tanpa deploy ulang (§11).
 */
export async function syncGeminiModelsCache(apiKey: string) {
  const { models } = await listGeminiModels(apiKey);

  for (const m of models) {
    await db
      .insert(geminiModelsCache)
      .values({
        modelId: m.name,
        displayName: m.displayName,
        supportedGenerationMethods: m.supportedGenerationMethods ?? [],
        inputTokenLimit: m.inputTokenLimit,
        outputTokenLimit: m.outputTokenLimit,
        raw: m,
        fetchedAt: new Date(),
      })
      .onConflictDoUpdate({
        target: geminiModelsCache.modelId,
        set: {
          displayName: m.displayName,
          supportedGenerationMethods: m.supportedGenerationMethods ?? [],
          inputTokenLimit: m.inputTokenLimit,
          outputTokenLimit: m.outputTokenLimit,
          raw: m,
          fetchedAt: sql`now()`,
        },
      });
  }

  return { count: models.length };
}
