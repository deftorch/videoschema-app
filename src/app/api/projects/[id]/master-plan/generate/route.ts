import { NextRequest, NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { db } from "@/db/client";
import { videoProjects } from "@/db/schema";
import { runMasterPlanPipeline } from "@/lib/ai/masterPlanPipeline";
import { getPreferredModel } from "@/lib/keyManagement/modelFamily";
import { callGeminiWithFailover } from "@/lib/keyManagement/failover";
import type { BriefingHistoryEntry, BriefingTurn } from "@/lib/ai/briefing";

/**
 * Dipicu tombol "Mulai buat Master Plan" — TIDAK otomatis walau AI sudah
 * merasa readyForPlan=true (lihat briefing.ts). User yang memutuskan kapan
 * pindah dari percakapan bebas ke tahap terstruktur.
 */
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id: projectId } = await params;
  const { userId } = (await req.json()) as { userId: string };

  const [project] = await db.select().from(videoProjects).where(eq(videoProjects.id, projectId)).limit(1);
  if (!project) return NextResponse.json({ error: "Project tidak ditemukan." }, { status: 404 });

  const understoodBrief = project.understoodBrief as BriefingTurn["understoodBrief"];
  if (!understoodBrief) {
    return NextResponse.json(
      { error: "Belum ada brief yang cukup jelas dari percakapan. Lanjutkan chat briefing dulu." },
      { status: 400 }
    );
  }

  const { modelId, config } = await getPreferredModel(userId, "reasoning_planner");
  const history = (project.briefingHistory as BriefingHistoryEntry[]) ?? [];

  const result = await callGeminiWithFailover(userId, "reasoning_planner", (apiKey) =>
    runMasterPlanPipeline({
      apiKey,
      reasoningModelId: modelId,
      persona: project.persona as "A_raw_materials" | "B_visionary" | "C_blank_slate",
      briefingHistory: history,
      understoodBrief,
      reasoningEffort: (config as any).reasoningEffort,
    })
  );

  await db
    .update(videoProjects)
    .set({
      creativeStrategy: result.strategy,
      masterPlan: result.plan,
      planCritique: result.critique,
      status: "planning",
      updatedAt: new Date(),
    })
    .where(eq(videoProjects.id, projectId));

  return NextResponse.json(result);
}
