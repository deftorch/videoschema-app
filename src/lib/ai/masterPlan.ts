import { z } from "zod";
import { generateObject } from "ai";
import { createGoogleGenerativeAI } from "@ai-sdk/google";
import type { CreativeStrategy } from "./creativeStrategy";

/**
 * Tahap 2/3 Master Plan pipeline — menurunkan skeleton scene DARI Creative
 * Strategy (Tahap 1), bukan dari brief mentah. Hook strategy harus terlihat
 * jelas di scene pertama, emotional arc harus tercermin di urutan purpose
 * scene, dst — bukan daftar generik "intro-isi-penutup".
 *
 * Dipanggil lewat AI SDK GENERIK (`generateObject`) — orkestrasi teks murni,
 * beda dengan worker TTS/video-analysis/embedding yang manggil Gemini
 * langsung (lihat lib/gemini/*).
 */

export const MasterPlanSchema = z.object({
  title: z.string(),
  persona: z.enum(["A_raw_materials", "B_visionary", "C_blank_slate"]),
  niche: z.string(),
  goal: z.string(),
  targetPlatform: z.enum(["tiktok", "instagram_reels", "youtube_shorts", "youtube_landscape", "custom"]),
  estimatedDurationSeconds: z.number().positive(),
  scenes: z.array(
    z.object({
      sceneId: z.string(),
      purpose: z.enum(["hook", "context", "build_up", "climax", "resolution", "call_to_action"]),
      summary: z.string(),
      /** Bagaimana scene ini menjalankan strategi Tahap 1 secara konkret —
       * dipakai reviewer (Tahap 3) untuk cek konsistensi, dan ditampilkan
       * ke user supaya keputusan AI transparan, bukan kotak hitam. */
      strategyRationale: z.string(),
      estimatedDurationSeconds: z.number().positive(),
      needsVoiceover: z.boolean(),
      needsSourceVideoAnalysis: z.boolean(),
      needsAssetRetrieval: z.boolean(),
    })
  ),
  clarificationNeeded: z.string().nullable(),
});
export type MasterPlan = z.infer<typeof MasterPlanSchema>;

function google(apiKey: string) {
  return createGoogleGenerativeAI({ apiKey });
}

export async function generateMasterPlan(params: {
  apiKey: string;
  modelId: string; // family: reasoning_planner
  persona: "A_raw_materials" | "B_visionary" | "C_blank_slate";
  understoodBrief: { niche: string; goal: string; targetPlatform: MasterPlan["targetPlatform"] };
  strategy: CreativeStrategy;
  reasoningEffort?: "low" | "medium" | "high";
  temperature?: number;
  maxOutputTokens?: number;
}) {
  const provider = google(params.apiKey);

  const { object } = await generateObject({
    model: provider(params.modelId),
    schema: MasterPlanSchema,
    temperature: params.temperature ?? 1.0,
    maxTokens: params.maxOutputTokens ?? 8192,
    prompt: [
      `Persona user: ${params.persona}.`,
      "Susun skeleton scene yang MENJALANKAN Creative Strategy berikut secara konkret.",
      "Scene pertama HARUS mengeksekusi hookStrategy. Urutan purpose scene HARUS mengikuti emotionalArc.",
      "Variasikan durasi/pacing scene sesuai visualDirection.pacing — jangan semua scene durasinya sama rata.",
      "Isi strategyRationale tiap scene: bagian mana dari strategi yang scene ini jalankan.",
      "JANGAN tulis detail clip/text/voiceover penuh — itu diturunkan worker terpisah setelah ini disetujui.",
      "",
      `Brief: ${JSON.stringify(params.understoodBrief, null, 2)}`,
      `Creative Strategy: ${JSON.stringify(params.strategy, null, 2)}`,
    ].join("\n"),
  });

  return object;
}
