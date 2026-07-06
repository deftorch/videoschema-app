import { z } from "zod";
import { generateObject } from "ai";
import { createGoogleGenerativeAI } from "@ai-sdk/google";
import type { CreativeStrategy } from "./creativeStrategy";
import { MasterPlanSchema, type MasterPlan } from "./masterPlan";

/**
 * Tahap 3/3 — Reflection (lihat agentic-ai-design-patterns §1): satu putaran
 * self-critique terhadap output Tahap 2, dibandingkan ke strategi Tahap 1.
 *
 * SENGAJA dibatasi MAKSIMAL 1x revisi otomatis (anti-pattern yang dihindari:
 * unbounded reflect-retry loop). Kalau revisi masih belum lolos kriteria,
 * plan hasil revisi tetap dipakai apa adanya — user yang keputusan akhir,
 * bukan model yang muter terus sampai "puas sendiri".
 */

export const PlanCritiqueSchema = z.object({
  meetsStrategy: z.boolean(),
  strengths: z.array(z.string()),
  weaknesses: z.array(z.string()),
  /** Kalau meetsStrategy=false, ini instruksi konkret untuk revisi — bukan
   * revisi itu sendiri (revisi tetap dihasilkan lewat panggilan terpisah
   * yang schema-nya sama seperti Tahap 2, untuk konsistensi struktur). */
  revisionInstruction: z.string().nullable(),
});
export type PlanCritique = z.infer<typeof PlanCritiqueSchema>;

function google(apiKey: string) {
  return createGoogleGenerativeAI({ apiKey });
}

export async function critiqueMasterPlan(params: {
  apiKey: string;
  modelId: string;
  strategy: CreativeStrategy;
  plan: MasterPlan;
}): Promise<PlanCritique> {
  const provider = google(params.apiKey);
  const { object } = await generateObject({
    model: provider(params.modelId),
    schema: PlanCritiqueSchema,
    temperature: 0.4,
    prompt: [
      "Kamu adalah reviewer internal. Nilai apakah Master Plan berikut BENAR-BENAR menjalankan",
      "Creative Strategy-nya, atau cuma struktur generik yang kebetulan valid secara skema.",
      "Cek spesifik: apakah scene pertama benar-benar eksekusi hookStrategy (bukan cuma 'perkenalan'),",
      "apakah pacing/durasi scene bervariasi sesuai visualDirection.pacing (bukan rata semua),",
      "apakah emotionalArc tercermin di urutan purpose scene.",
      "Bersikap kritis — approve (meetsStrategy=true) HANYA kalau memang sudah kuat.",
      "",
      `Creative Strategy: ${JSON.stringify(params.strategy, null, 2)}`,
      `Master Plan: ${JSON.stringify(params.plan, null, 2)}`,
    ].join("\n"),
  });
  return object;
}

/** Revisi Master Plan berdasarkan instruksi kritik — schema sama seperti
 * Tahap 2 supaya kontrak output konsisten. */
export async function reviseMasterPlan(params: {
  apiKey: string;
  modelId: string;
  strategy: CreativeStrategy;
  previousPlan: MasterPlan;
  revisionInstruction: string;
}): Promise<MasterPlan> {
  const provider = google(params.apiKey);
  const { object } = await generateObject({
    model: provider(params.modelId),
    schema: MasterPlanSchema,
    temperature: 0.8,
    prompt: [
      "Revisi Master Plan berikut berdasarkan catatan reviewer. Pertahankan bagian yang sudah baik,",
      "perbaiki HANYA yang disebut di revisionInstruction.",
      "",
      `Creative Strategy (acuan): ${JSON.stringify(params.strategy, null, 2)}`,
      `Master Plan sebelumnya: ${JSON.stringify(params.previousPlan, null, 2)}`,
      `Catatan reviewer: ${params.revisionInstruction}`,
    ].join("\n"),
  });
  return object;
}
