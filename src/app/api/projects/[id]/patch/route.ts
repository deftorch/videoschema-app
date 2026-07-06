import { NextRequest, NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { db } from "@/db/client";
import { videoProjects } from "@/db/schema";
import { runEditLoop } from "@/lib/ai/editLoop";
import { commitPatch } from "@/lib/videoSchema/patchEngine";
import { getPreferredModel } from "@/lib/keyManagement/modelFamily";
import { callGeminiWithFailover } from "@/lib/keyManagement/failover";
import { getCurrentSchema } from "@/lib/videoSchema/patchEngine";

/**
 * POST body:
 * - { mode: "nl", userId, branchId, instruction }          -> AI edit loop (§8)
 * - { mode: "direct", userId, branchId, patchOps }          -> patch langsung
 *   dari UI (mis. drag durasi di timeline), bypassLock=true karena user
 *   boleh mengubah elemen miliknya sendiri termasuk yang dia kunci.
 */
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id: projectId } = await params;
  const body = await req.json();

  const [project] = await db.select().from(videoProjects).where(eq(videoProjects.id, projectId)).limit(1);
  if (!project) return NextResponse.json({ error: "Project tidak ditemukan." }, { status: 404 });

  if (body.mode === "direct") {
    const result = await commitPatch({
      projectId,
      branchId: body.branchId,
      patchOps: body.patchOps,
      source: "user_ui",
      createdBy: body.userId,
      bypassLock: true,
    });
    if (!result.ok) return NextResponse.json({ status: "validation_failed", errors: result.errors }, { status: 422 });
    return NextResponse.json({ status: "committed", ...result });
  }

  if (body.mode === "nl") {
    const currentSchema = await getCurrentSchema(projectId, body.branchId);
    const { modelId } = await getPreferredModel(body.userId, "fast_multimodal");

    const result = await callGeminiWithFailover(body.userId, "fast_multimodal", (apiKey) =>
      runEditLoop({
        apiKey,
        modelId,
        projectId,
        branchId: body.branchId,
        currentSchema,
        nlInstruction: body.instruction,
        createdBy: body.userId,
        source: "ai_edit",
      })
    );

    const statusCode = result.status === "validation_failed" ? 422 : 200;
    return NextResponse.json(result, { status: statusCode });
  }

  return NextResponse.json({ error: 'mode harus "nl" atau "direct".' }, { status: 400 });
}
