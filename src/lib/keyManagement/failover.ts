import { and, asc, eq, isNull, or, lt } from "drizzle-orm";
import { db } from "@/db/client";
import { userApiKeys } from "@/db/schema";
import { decryptApiKey } from "./crypto";
import { GeminiApiError } from "../gemini/client";

export class AllKeysExhaustedError extends Error {
  constructor(taskType: string) {
    super(`Semua API key untuk task "${taskType}" habis/tidak tersedia (quota/auth error di semua key).`);
    this.name = "AllKeysExhaustedError";
  }
}

async function getActiveKeys(userId: string) {
  const now = new Date();
  const rows = await db
    .select()
    .from(userApiKeys)
    .where(
      and(
        eq(userApiKeys.userId, userId),
        eq(userApiKeys.status, "active"),
        or(isNull(userApiKeys.cooldownUntil), lt(userApiKeys.cooldownUntil, now))
      )
    )
    .orderBy(asc(userApiKeys.lastUsedAt)); // least-recently-used dulu
  return rows;
}

async function markKeyUsed(keyId: string) {
  await db.update(userApiKeys).set({ lastUsedAt: new Date(), consecutiveErrors: 0 }).where(eq(userApiKeys.id, keyId));
}

async function markKeyCooldown(keyId: string, retryAfterSeconds: number) {
  await db
    .update(userApiKeys)
    .set({
      status: "cooldown",
      cooldownUntil: new Date(Date.now() + retryAfterSeconds * 1000),
    })
    .where(eq(userApiKeys.id, keyId));
}

async function markKeyRevoked(keyId: string) {
  await db.update(userApiKeys).set({ status: "revoked" }).where(eq(userApiKeys.id, keyId));
}

/**
 * Failover multi-key BYOK. `fn` menerima apiKey plaintext dan menjalankan
 * panggilan Gemini aktual (video-analysis/tts/embedding/dll).
 *
 * Prinsip: bedakan JENIS error sebelum rotate key. Error kuota/rate-limit
 * atau auth layak pindah ke key lain di pool; error LAIN (payload salah,
 * safety filter) TIDAK — retry di key lain akan gagal lagi dan membuang
 * waktu, jadi langsung di-throw ke pemanggil.
 */
export async function callGeminiWithFailover<T>(
  userId: string,
  taskType: string,
  fn: (apiKey: string) => Promise<T>
): Promise<T> {
  const keys = await getActiveKeys(userId);
  if (keys.length === 0) throw new AllKeysExhaustedError(taskType);

  let lastError: unknown;

  for (const key of keys) {
    try {
      const apiKey = decryptApiKey(key.encryptedKey);
      const result = await fn(apiKey);
      await markKeyUsed(key.id);
      return result;
    } catch (err) {
      lastError = err;
      if (err instanceof GeminiApiError) {
        if (err.isQuotaOrRateLimit) {
          await markKeyCooldown(key.id, 60);
          continue;
        }
        if (err.isAuth) {
          await markKeyRevoked(key.id);
          continue;
        }
      }
      // Error non-key (payload salah, safety filter, dll) — jangan tutupi dengan ganti key.
      throw err;
    }
  }

  throw new AllKeysExhaustedError(taskType);
}
