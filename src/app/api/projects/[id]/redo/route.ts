import { NextRequest, NextResponse } from "next/server";
import { redo } from "@/lib/videoSchema/patchEngine";

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id: projectId } = await params;
  const { branchId, childVersionId } = (await req.json()) as { branchId: string; childVersionId?: string };
  const result = await redo(projectId, branchId, childVersionId);

  if (result.ok === "ambiguous") {
    return NextResponse.json(
      { status: "ambiguous", candidates: result.candidates },
      { status: 300 }
    );
  }
  if (!result.ok) return NextResponse.json(result, { status: 409 });
  return NextResponse.json(result);
}
