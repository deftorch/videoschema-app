import { NextRequest, NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { db } from "@/db/client";
import { videoProjects } from "@/db/schema";
import { runBriefingTurn, type BriefingHistoryEntry, type BriefingAsset } from "@/lib/ai/briefing";
import { getPreferredModel } from "@/lib/keyManagement/modelFamily";
import { callGeminiWithFailover } from "@/lib/keyManagement/failover";

/**
 * Body: { userId, message, newAssets?: [{ fileUri, mimeType, kind }] }
 * `newAssets` dipakai saat user baru saja upload video (lihat
 * /api/uploads/video) dan mereferensikannya di giliran ini.
 */
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id: projectId } = await params;
  const { userId, message, newAssets } = (await req.json()) as {
    userId: string;
    message: string;
    newAssets?: BriefingAsset[];
  };

  const [project] = await db.select().from(videoProjects).where(eq(videoProjects.id, projectId)).limit(1);
  if (!project) return NextResponse.json({ error: "Project tidak ditemukan." }, { status: 404 });
  if (project.status !== "briefing") {
    return NextResponse.json({ error: `Project sudah di status "${project.status}", briefing sudah selesai.` }, { status: 400 });
  }

  const history = (project.briefingHistory as BriefingHistoryEntry[]) ?? [];
  const assets = [...((project.briefingAssets as BriefingAsset[]) ?? []), ...(newAssets ?? [])];

  const { modelId } = await getPreferredModel(userId, "fast_multimodal");

  const turn = await callGeminiWithFailover(userId, "fast_multimodal", (apiKey) =>
    runBriefingTurn({ apiKey, modelId, history, newMessage: message, assets })
  );

  const updatedHistory: BriefingHistoryEntry[] = [
    ...history,
    { role: "user", text: message },
    { role: "ai", text: turn.aiMessage },
  ];

  await db
    .update(videoProjects)
    .set({
      briefingHistory: updatedHistory,
      briefingAssets: assets,
      understoodBrief: turn.understoodBrief ?? project.understoodBrief,
      updatedAt: new Date(),
    })
    .where(eq(videoProjects.id, projectId));

  return NextResponse.json({
    aiMessage: turn.aiMessage,
    readyForPlan: turn.readyForPlan,
    understoodBrief: turn.understoodBrief ?? project.understoodBrief,
  });
}
