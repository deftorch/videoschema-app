/**
 * Klien tipis ke Gemini REST API — dipanggil LANGSUNG (bukan lewat AI SDK
 * generik) khusus untuk worker: video-analysis, TTS, embedding.
 *
 * Alasan (keputusan proyek, lihat dokumen desain §10 & §15): fitur-fitur ini
 * (native multi-speaker TTS + director's notes, `videoMetadata.fps` custom,
 * `media_resolution`, `embedContent` dengan `taskType`) belum/berisiko belum
 * ter-abstraksi penuh lewat provider AI SDK generik (`@ai-sdk/google`).
 * Orkestrasi tingkat atas (Master Plan, edit-loop NL->Patch) TETAP memakai
 * AI SDK generik (`generateObject`) — lihat lib/ai/*.
 *
 * Cek ulang ai.google.dev/gemini-api/docs sebelum production — API berubah.
 */

const DEFAULT_BASE = process.env.GEMINI_API_BASE ?? "https://generativelanguage.googleapis.com";

export class GeminiApiError extends Error {
  constructor(
    message: string,
    public status: number,
    public isQuotaOrRateLimit: boolean,
    public isAuth: boolean
  ) {
    super(message);
    this.name = "GeminiApiError";
  }
}

function classifyStatus(status: number) {
  return {
    isQuotaOrRateLimit: status === 429 || status === 503,
    isAuth: status === 401 || status === 403,
  };
}

export async function geminiFetch<T = unknown>(
  path: string,
  apiKey: string,
  body: unknown,
  opts: { method?: "GET" | "POST"; base?: string } = {}
): Promise<T> {
  const base = opts.base ?? DEFAULT_BASE;
  const method = opts.method ?? "POST";
  const url = `${base}${path}`;

  const res = await fetch(url, {
    method,
    headers: {
      "Content-Type": "application/json",
      "x-goog-api-key": apiKey,
    },
    body: method === "GET" ? undefined : JSON.stringify(body),
  });

  if (!res.ok) {
    const text = await res.text().catch(() => "");
    const { isQuotaOrRateLimit, isAuth } = classifyStatus(res.status);
    throw new GeminiApiError(
      `Gemini API error ${res.status}: ${text.slice(0, 500)}`,
      res.status,
      isQuotaOrRateLimit,
      isAuth
    );
  }
  return res.json() as Promise<T>;
}

/** Endpoint ListModels — dasar auto-update daftar model (§11). */
export async function listGeminiModels(apiKey: string) {
  return geminiFetch<{
    models: Array<{
      name: string;
      displayName?: string;
      supportedGenerationMethods?: string[];
      inputTokenLimit?: number;
      outputTokenLimit?: number;
    }>;
  }>("/v1beta/models", apiKey, undefined, { method: "GET" });
}

// ---------------------------------------------------------------------------
// Konversi timestamp — Gemini video understanding memakai format MM:SS
// (atau H:MM:SS) di DALAM prompt teks, bukan angka detik mentah.
// ---------------------------------------------------------------------------

export function secondsToTimestamp(totalSeconds: number): string {
  const h = Math.floor(totalSeconds / 3600);
  const m = Math.floor((totalSeconds % 3600) / 60);
  const s = Math.floor(totalSeconds % 60);
  const mm = String(m).padStart(2, "0");
  const ss = String(s).padStart(2, "0");
  return h > 0 ? `${h}:${mm}:${ss}` : `${mm}:${ss}`;
}

export function timestampToSeconds(ts: string): number {
  const parts = ts.split(":").map(Number);
  if (parts.length === 3) return parts[0]! * 3600 + parts[1]! * 60 + parts[2]!;
  if (parts.length === 2) return parts[0]! * 60 + parts[1]!;
  throw new Error(`Format timestamp tidak dikenal: "${ts}"`);
}
