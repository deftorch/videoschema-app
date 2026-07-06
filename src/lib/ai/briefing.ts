import { z } from "zod";
import { generateObject } from "ai";
import { createGoogleGenerativeAI } from "@ai-sdk/google";
import { geminiFetch } from "../gemini/client";

/**
 * Fase briefing — SEBELUM Master Plan dibuat. Tujuannya bukan menghasilkan
 * JSON video, tapi memastikan AI benar-benar paham apa yang user mau:
 * niche, goal, tone, batasan, dan (kalau ada) isi video yang di-upload.
 *
 * Percabangan sengaja dipertahankan sesuai batas arsitektur:
 * - Ada video di konteks -> Gemini API LANGSUNG (harus "menonton" video,
 *   ini kapabilitas video-analysis, bukan orkestrasi teks).
 * - Teks murni -> AI SDK generik (orkestrasi percakapan biasa).
 * Keduanya divalidasi lewat schema Zod yang SAMA supaya kontrak output
 * konsisten di kedua jalur.
 */

export const BriefingTurnSchema = z.object({
  aiMessage: z.string(),
  /** Penilaian AI sendiri — ditampilkan sebagai sinyal di UI, TAPI user
   * tetap yang menekan tombol "Mulai buat Master Plan" kapan pun dia mau. */
  readyForPlan: z.boolean(),
  understoodBrief: z
    .object({
      niche: z.string(),
      goal: z.string(),
      tone: z.string(),
      targetPlatform: z.enum(["tiktok", "instagram_reels", "youtube_shorts", "youtube_landscape", "custom"]),
      targetAudience: z.string().optional(),
      mustHave: z.array(z.string()).default([]),
      avoid: z.array(z.string()).default([]),
      notes: z.string().optional(),
    })
    .nullable(),
});
export type BriefingTurn = z.infer<typeof BriefingTurnSchema>;

export type BriefingHistoryEntry = { role: "user" | "ai"; text: string };
export type BriefingAsset = { fileUri: string; mimeType: string; kind: "video" | "image"; summary?: string };

const SYSTEM_INSTRUCTION = [
  "Kamu adalah kolaborator kreatif yang menggali brief video pendek dari user LEWAT PERCAKAPAN,",
  "bukan lewat form. Tugasmu: pastikan kamu benar-benar paham niche, tujuan, tone, audiens, dan",
  "batasan (must-have/avoid) sebelum user lanjut ke pembuatan Master Plan.",
  "Ajukan SATU pertanyaan tajam per giliran kalau info masih kurang — jangan interogasi panjang.",
  "Jangan asal setuju; kalau brief user masih vague/generic, tantang dengan pertanyaan konkret",
  "(mis. 'menarik' itu definisinya apa buat audiens kamu — lucu? bikin penasaran? emosional?).",
  "Set readyForPlan=true HANYA kalau kamu sudah punya cukup untuk menyusun niche/goal/tone/platform",
  "yang jelas dan actionable. understoodBrief WAJIB diisi begitu kamu punya perkiraan awal — perbarui",
  "terus tiap giliran, jangan tunggu sampai 'selesai' baru diisi.",
].join(" ");

function google(apiKey: string) {
  return createGoogleGenerativeAI({ apiKey });
}

function buildConversationText(history: BriefingHistoryEntry[], newMessage: string) {
  const transcript = history.map((h) => `${h.role === "user" ? "User" : "AI"}: ${h.text}`).join("\n");
  return `${SYSTEM_INSTRUCTION}\n\nRiwayat percakapan sejauh ini:\n${transcript || "(belum ada)"}\n\nUser: ${newMessage}`;
}

async function runTextOnlyTurn(params: {
  apiKey: string;
  modelId: string;
  history: BriefingHistoryEntry[];
  newMessage: string;
}): Promise<BriefingTurn> {
  const provider = google(params.apiKey);
  const { object } = await generateObject({
    model: provider(params.modelId),
    schema: BriefingTurnSchema,
    temperature: 0.7,
    prompt: buildConversationText(params.history, params.newMessage),
  });
  return object;
}

async function runVideoAwareTurn(params: {
  apiKey: string;
  modelId: string;
  history: BriefingHistoryEntry[];
  newMessage: string;
  assets: BriefingAsset[];
}): Promise<BriefingTurn> {
  const videoParts = params.assets
    .filter((a) => a.kind === "video")
    .map((a) => ({ fileData: { fileUri: a.fileUri, mimeType: a.mimeType } }));

  const responseSchemaJson = {
    type: "object",
    properties: {
      aiMessage: { type: "string" },
      readyForPlan: { type: "boolean" },
      understoodBrief: {
        type: "object",
        nullable: true,
        properties: {
          niche: { type: "string" },
          goal: { type: "string" },
          tone: { type: "string" },
          targetPlatform: {
            type: "string",
            enum: ["tiktok", "instagram_reels", "youtube_shorts", "youtube_landscape", "custom"],
          },
          targetAudience: { type: "string" },
          mustHave: { type: "array", items: { type: "string" } },
          avoid: { type: "array", items: { type: "string" } },
          notes: { type: "string" },
        },
      },
    },
    required: ["aiMessage", "readyForPlan", "understoodBrief"],
  };

  const body = {
    contents: [
      {
        role: "user",
        parts: [
          ...videoParts,
          { text: buildConversationText(params.history, params.newMessage) + "\n\nVideo di atas adalah materi yang di-upload user — rujuk isinya secara konkret kalau relevan." },
        ],
      },
    ],
    generationConfig: {
      temperature: 0.7,
      responseMimeType: "application/json",
      responseSchema: responseSchemaJson,
    },
  };

  const result = await geminiFetch<{ candidates: Array<{ content: { parts: Array<{ text?: string }> } }> }>(
    `/v1beta/${params.modelId}:generateContent`,
    params.apiKey,
    body
  );

  const text = result.candidates?.[0]?.content?.parts?.find((p) => p.text)?.text;
  if (!text) throw new Error("Gemini tidak mengembalikan respons untuk giliran briefing ini.");
  return BriefingTurnSchema.parse(JSON.parse(text));
}

export async function runBriefingTurn(params: {
  apiKey: string;
  modelId: string; // family: fast_multimodal
  history: BriefingHistoryEntry[];
  newMessage: string;
  assets: BriefingAsset[];
}): Promise<BriefingTurn> {
  const hasVideo = params.assets.some((a) => a.kind === "video");
  if (hasVideo) {
    return runVideoAwareTurn({
      apiKey: params.apiKey,
      modelId: params.modelId,
      history: params.history,
      newMessage: params.newMessage,
      assets: params.assets,
    });
  }
  return runTextOnlyTurn({
    apiKey: params.apiKey,
    modelId: params.modelId,
    history: params.history,
    newMessage: params.newMessage,
  });
}
