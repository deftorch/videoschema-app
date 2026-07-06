import { NextRequest, NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { db } from "@/db/client";
import { videoSchemaVersions, videoProjectBranches } from "@/db/schema";

export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id: projectId } = await params;

  const versions = await db
    .select({
      id: videoSchemaVersions.id,
      parentId: videoSchemaVersions.parentId,
      seq: videoSchemaVersions.seq,
      isSnapshot: videoSchemaVersions.isSnapshot,
      source: videoSchemaVersions.source,
      nlInstruction: videoSchemaVersions.nlInstruction,
      createdAt: videoSchemaVersions.createdAt,
    })
    .from(videoSchemaVersions)
    .where(eq(videoSchemaVersions.projectId, projectId));

  const branches = await db
    .select()
    .from(videoProjectBranches)
    .where(eq(videoProjectBranches.projectId, projectId));

  return NextResponse.json({ versions, branches });
}
