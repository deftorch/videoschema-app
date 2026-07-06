import { geminiFetch } from "./client";

/**
 * response_schema selaras 1:1 dengan clips[]/texts[] VideoSchema (§7).
 * `sourceStartTime`/`sourceEndTime` = waktu di video SUMBER;
 * `relativeStartTime` di suggestedTexts = relatif ke awal momen (bukan ke
 * timeline output final — konversi ke startTime output dilakukan saat
 * momen dijahit ke VideoSchema, bukan oleh model).
 */
export const VIDEO_MOMENT_RESPONSE_SCHEMA = {
  type: "object",
  properties: {
    detectedMoments: {
      type: "array",
      items: {
        type: "object",
        properties: {
          momentId: { type: "string" },
          sourceStartTime: { type: "number" },
          sourceEndTime: { type: "number" },
          momentType: {
            type: "string",
            enum: ["hook", "punchline", "emotional_peak", "key_insight", "call_to_action", "transition_point"],
          },
          confidenceScore: { type: "number" },
          suggestedClipReason: { type: "string" },
          transcriptText: { type: "string" },
          speakerLabel: { type: "string" },
          dominantEmotion: {
            type: "string",
            enum: ["neutral", "excited", "surprised", "serious", "humorous", "sad", "angry"],
          },
          suggestedClip: {
            type: "object",
            properties: {
              type: { type: "string", enum: ["video"] },
              sourceStartTime: { type: "number" },
              duration: { type: "number" },
              fit: { type: "string", enum: ["cover", "contain", "fill"] },
              suggestedAnimation: {
                type: "string",
                enum: ["none", "zoom_in_slow", "zoom_out_slow", "pan_left", "pan_right"],
              },
            },
            required: ["type", "sourceStartTime", "duration"],
          },
          suggestedTexts: {
            type: "array",
            items: {
              type: "object",
              properties: {
                text: { type: "string" },
                relativeStartTime: { type: "number" },
                duration: { type: "number" },
                emphasisLevel: { type: "string", enum: ["normal", "highlight", "keyword_pop"] },
              },
              required: ["text", "relativeStartTime", "duration"],
            },
          },
        },
        required: ["momentId", "sourceStartTime", "sourceEndTime", "momentType", "confidenceScore", "transcriptText"],
      },
    },
    videoSummary: {
      type: "object",
      properties: {
        overallTopic: { type: "string" },
        totalSpeakers: { type: "integer" },
        contentPacing: { type: "string", enum: ["slow", "moderate", "fast"] },
      },
    },
  },
  required: ["detectedMoments", "videoSummary"],
} as const;

export type VideoMomentAnalysis = {
  detectedMoments: Array<{
    momentId: string;
    sourceStartTime: number;
    sourceEndTime: number;
    momentType: string;
    confidenceScore: number;
    suggestedClipReason?: string;
    transcriptText: string;
    speakerLabel?: string;
    dominantEmotion?: string;
    suggestedClip?: { type: "video"; sourceStartTime: number; duration: number; fit?: string; suggestedAnimation?: string };
    suggestedTexts?: Array<{ text: string; relativeStartTime: number; duration: number; emphasisLevel?: string }>;
  }>;
  videoSummary: { overallTopic?: string; totalSpeakers?: number; contentPacing?: string };
};

export type VideoChunk = {
  /** Prefix unik untuk mencegah collision momentId antar-chunk saat fan-in (§7). */
  chunkPrefix: string;
  fileUri: string; // hasil upload ke Gemini File API, atau URI publik
  mimeType: string;
  /** Sampling FPS untuk analisis video ini — turunkan untuk konten statis,
   * naikkan untuk aksi cepat (§5). Default Gemini: 1 FPS. */
  fps?: number;
  mediaResolution?: "low" | "medium" | "high";
}

/**
 * Analisis satu chunk video. Video panjang di-chunk oleh ORCHESTRATOR
 * (bukan model) sebelum masuk sini — satu video per request untuk hasil
 * optimal (§5).
 */
export async function analyzeVideoChunk(params: {
  apiKey: string;
  modelId: string; // family: fast_multimodal, mis. "models/gemini-3.1-flash"
  chunk: VideoChunk;
  temperature?: number;
}): Promise<VideoMomentAnalysis> {
  const { apiKey, modelId, chunk, temperature = 0.4 } = params;

  const prompt = [
    "Analisis video ini dan deteksi momen-momen kuat untuk dijadikan short-form clip.",
    "Gunakan format timestamp MM:SS (atau H:MM:SS) HANYA di teks penjelasan;",
    `field numerik (sourceStartTime/sourceEndTime) tetap dalam DETIK.`,
    `Beri setiap momentId prefix "${chunk.chunkPrefix}_" untuk mencegah collision antar-chunk.`,
  ].join(" ");

  const body = {
    contents: [
      {
        role: "user",
        parts: [
          {
            fileData: { fileUri: chunk.fileUri, mimeType: chunk.mimeType },
            videoMetadata: chunk.fps ? { fps: chunk.fps } : undefined,
          },
          { text: prompt },
        ],
      },
    ],
    generationConfig: {
      temperature,
      responseMimeType: "application/json",
      responseSchema: VIDEO_MOMENT_RESPONSE_SCHEMA,
      ...(chunk.mediaResolution ? { mediaResolution: chunk.mediaResolution.toUpperCase() } : {}),
    },
  };

  const result = await geminiFetch<{ candidates: Array<{ content: { parts: Array<{ text?: string }> } }> }>(
    `/v1beta/${modelId}:generateContent`,
    apiKey,
    body
  );

  const text = result.candidates?.[0]?.content?.parts?.find((p) => p.text)?.text;
  if (!text) throw new Error("Gemini tidak mengembalikan structured output untuk analisis video.");
  return JSON.parse(text) as VideoMomentAnalysis;
}

/**
 * Fan-out ke banyak chunk lalu fan-in hasilnya. Orchestrator (Master Plan
 * flow) yang memanggil ini secara paralel per chunk.
 */
export async function mergeChunkAnalyses(analyses: VideoMomentAnalysis[]): Promise<VideoMomentAnalysis> {
  return {
    detectedMoments: analyses.flatMap((a) => a.detectedMoments),
    videoSummary: analyses[0]?.videoSummary ?? {},
  };
}
