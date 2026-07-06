import { NextRequest, NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { db } from "@/db/client";
import { videoProjects } from "@/db/schema";
import { initProjectSchema } from "@/lib/videoSchema/patchEngine";
import { masterPlanToSkeletonSchema } from "@/lib/videoSchema/fromMasterPlan";
import type { MasterPlan } from "@/lib/ai/masterPlan";

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { userId } = (await req.json()) as { userId: string };

  const [project] = await db.select().from(videoProjects).where(eq(videoProjects.id, id)).limit(1);
  if (!project) return NextResponse.json({ error: "Project tidak ditemukan." }, { status: 404 });
  if (!project.masterPlan) {
    return NextResponse.json({ error: "Project belum punya Master Plan untuk disetujui." }, { status: 400 });
  }

  const plan = project.masterPlan as MasterPlan;
  const skeleton = masterPlanToSkeletonSchema(plan);

  const { version, branch } = await initProjectSchema(id, skeleton, userId);
  if (!version || !branch) {
    return NextResponse.json({ error: "Gagal inisialisasi schema/branch." }, { status: 500 });
  }

  await db.update(videoProjects).set({ status: "detailing" }).where(eq(videoProjects.id, id));

  return NextResponse.json({ versionId: version.id, branchId: branch.id, schema: skeleton });
}
