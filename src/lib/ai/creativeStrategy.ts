import { z } from "zod";
import { generateObject } from "ai";
import { createGoogleGenerativeAI } from "@ai-sdk/google";
import type { BriefingTurn } from "./briefing";

/**
 * Tahap 1/3 Master Plan pipeline (Plan-and-Execute dengan reasoning model).
 * Dipisah dari scene breakdown supaya model benar-benar "mikir dulu" soal
 * APA yang bikin video ini menarik, SEBELUM terjebak menyusun daftar scene.
 * Kalau digabung jadi satu prompt, model cenderung lompat langsung ke
 * struktur generik tanpa mempertimbangkan hook/emosi/visual secara eksplisit.
 */

export const CreativeStrategySchema = z.object({
  hookStrategy: z.string().describe("3 detik pertama harus bagaimana supaya orang tidak scroll"),
  emotionalArc: z.array(
    z.object({
      beat: z.string(),
      targetEmotion: z.string(),
    })
  ),
  targetAudienceInsight: z.string().describe("Kenapa audiens spesifik ini akan peduli"),
  contentPillars: z.array(z.string()).describe("2-4 hal konkret yang bikin konten ini bernilai ditonton"),
  toneOfVoice: z.string(),
  visualDirection: z.object({
    pacing: z.enum(["slow", "moderate", "fast", "escalating"]),
    colorMood: z.string(),
    onScreenTextStyle: z.string(),
  }),
  risks: z.array(z.string()).describe("Hal yang bisa bikin video ini gagal/generik, untuk diwaspadai di tahap berikutnya"),
});
export type CreativeStrategy = z.infer<typeof CreativeStrategySchema>;

function google(apiKey: string) {
  return createGoogleGenerativeAI({ apiKey });
}

export async function generateCreativeStrategy(params: {
  apiKey: string;
  modelId: string; // family: reasoning_planner
  persona: "A_raw_materials" | "B_visionary" | "C_blank_slate";
  briefingHistory: { role: "user" | "ai"; text: string }[];
  understoodBrief: NonNullable<BriefingTurn["understoodBrief"]>;
  reasoningEffort?: "low" | "medium" | "high";
}) {
  const provider = google(params.apiKey);
  const transcript = params.briefingHistory.map((h) => `${h.role === "user" ? "User" : "AI"}: ${h.text}`).join("\n");

  const { object } = await generateObject({
    model: provider(params.modelId),
    schema: CreativeStrategySchema,
    temperature: 1.0,
    prompt: [
      "Kamu adalah creative strategist untuk video pendek. JANGAN susun daftar scene di tahap ini —",
      "fokus HANYA pada strategi: kenapa video ini akan menarik, bukan struktur teknisnya.",
      "Pertimbangkan retensi (hook 3 detik pertama), variasi visual biar tidak monoton, dan alur emosi",
      "yang naik-turun (bukan flat sepanjang video).",
      "",
      `Persona user: ${params.persona}`,
      `Brief terstruktur: ${JSON.stringify(params.understoodBrief, null, 2)}`,
      "",
      "Transkrip percakapan briefing:",
      transcript,
    ].join("\n"),
  });

  return object;
}
