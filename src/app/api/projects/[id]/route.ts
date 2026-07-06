import { NextRequest, NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { db } from "@/db/client";
import { videoProjects, videoProjectBranches } from "@/db/schema";
import { getCurrentSchema } from "@/lib/videoSchema/patchEngine";

export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;

  const [project] = await db.select().from(videoProjects).where(eq(videoProjects.id, id)).limit(1);
  if (!project) return NextResponse.json({ error: "Project tidak ditemukan." }, { status: 404 });

  const branches = await db.select().from(videoProjectBranches).where(eq(videoProjectBranches.projectId, id));

  let schema = null;
  if (project.activeBranchId) {
    schema = await getCurrentSchema(id, project.activeBranchId);
  }

  return NextResponse.json({ project, branches, schema });
}
