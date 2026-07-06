import { NextRequest, NextResponse } from "next/server";
import { db } from "@/db/client";
import { videoProjects } from "@/db/schema";
import { eq } from "drizzle-orm";

/**
 * Project sekarang mulai di status "briefing" — Master Plan TIDAK langsung
 * dibuat di sini. User chat dulu lewat /api/projects/[id]/briefing sampai
 * paham, baru trigger /api/projects/[id]/master-plan/generate secara eksplisit.
 */
export async function POST(req: NextRequest) {
  const { userId, persona } = (await req.json()) as {
    userId: string;
    persona: "A_raw_materials" | "B_visionary" | "C_blank_slate";
  };

  if (!userId || !persona) {
    return NextResponse.json({ error: "userId dan persona wajib diisi." }, { status: 400 });
  }

  const [project] = await db
    .insert(videoProjects)
    .values({ userId, persona, status: "briefing" })
    .returning();
  if (!project) return NextResponse.json({ error: "Gagal membuat project." }, { status: 500 });

  return NextResponse.json({ project });
}

export async function GET(req: NextRequest) {
  const userId = req.nextUrl.searchParams.get("userId");
  if (!userId) return NextResponse.json({ error: "userId wajib diisi." }, { status: 400 });
  const rows = await db.select().from(videoProjects).where(eq(videoProjects.userId, userId));
  return NextResponse.json({ projects: rows });
}
