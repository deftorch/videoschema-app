import { generateCreativeStrategy } from "./creativeStrategy";
import { generateMasterPlan, type MasterPlan } from "./masterPlan";
import { critiqueMasterPlan, reviseMasterPlan, type PlanCritique } from "./planReflection";
import type { BriefingTurn } from "./briefing";

export type MasterPlanPipelineResult = {
  strategy: Awaited<ReturnType<typeof generateCreativeStrategy>>;
  plan: MasterPlan;
  critique: PlanCritique;
  wasRevised: boolean;
};

/**
 * Sequential pipeline (Plan-and-Execute + Reflection, lihat
 * agentic-ai-design-patterns skill §1): 3 panggilan model berantai, tiap
 * tahap dapat konteks dari tahap sebelumnya. TIDAK paralel — tahap 2 secara
 * struktural butuh output tahap 1 selesai dulu.
 */
export async function runMasterPlanPipeline(params: {
  apiKey: string;
  reasoningModelId: string; // family: reasoning_planner
  persona: "A_raw_materials" | "B_visionary" | "C_blank_slate";
  briefingHistory: { role: "user" | "ai"; text: string }[];
  understoodBrief: NonNullable<BriefingTurn["understoodBrief"]>;
  reasoningEffort?: "low" | "medium" | "high";
}): Promise<MasterPlanPipelineResult> {
  // Tahap 1: Creative Strategy.
  const strategy = await generateCreativeStrategy({
    apiKey: params.apiKey,
    modelId: params.reasoningModelId,
    persona: params.persona,
    briefingHistory: params.briefingHistory,
    understoodBrief: params.understoodBrief,
    reasoningEffort: params.reasoningEffort,
  });

  // Tahap 2: Scene breakdown, dikondisikan oleh strategi.
  let plan = await generateMasterPlan({
    apiKey: params.apiKey,
    modelId: params.reasoningModelId,
    persona: params.persona,
    understoodBrief: params.understoodBrief,
    strategy,
    reasoningEffort: params.reasoningEffort,
  });

  // Tahap 3: Reflection — maksimal SATU putaran revisi (bukan loop tanpa batas).
  let critique = await critiqueMasterPlan({
    apiKey: params.apiKey,
    modelId: params.reasoningModelId,
    strategy,
    plan,
  });

  let wasRevised = false;
  if (!critique.meetsStrategy && critique.revisionInstruction) {
    plan = await reviseMasterPlan({
      apiKey: params.apiKey,
      modelId: params.reasoningModelId,
      strategy,
      previousPlan: plan,
      revisionInstruction: critique.revisionInstruction,
    });
    wasRevised = true;
    // Re-critique sekali untuk ditampilkan ke user (bukan untuk revisi lagi).
    critique = await critiqueMasterPlan({ apiKey: params.apiKey, modelId: params.reasoningModelId, strategy, plan });
  }

  return { strategy, plan, critique, wasRevised };
}
