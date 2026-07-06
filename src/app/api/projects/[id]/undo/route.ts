import { NextRequest, NextResponse } from "next/server";
import { undo } from "@/lib/videoSchema/patchEngine";

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id: projectId } = await params;
  const { branchId } = (await req.json()) as { branchId: string };
  const result = await undo(projectId, branchId);
  if (!result.ok) return NextResponse.json(result, { status: 409 });
  return NextResponse.json(result);
}
