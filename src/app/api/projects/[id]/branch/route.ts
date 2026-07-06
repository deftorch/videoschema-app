import { NextRequest, NextResponse } from "next/server";
import { createBranch } from "@/lib/videoSchema/patchEngine";

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id: projectId } = await params;
  const { fromVersionId, name } = (await req.json()) as { fromVersionId: string; name: string };
  const branch = await createBranch(projectId, fromVersionId, name);
  return NextResponse.json({ branch });
}
