import { NextRequest, NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { db } from "@/db/client";
import { userModelPreferences } from "@/db/schema";
import { resolveModelFamily, validateModelConfig, ModelFamily } from "@/lib/keyManagement/modelFamily";

export async function GET(req: NextRequest) {
  const userId = req.nextUrl.searchParams.get("userId");
  if (!userId) return NextResponse.json({ error: "userId wajib diisi." }, { status: 400 });
  const rows = await db.select().from(userModelPreferences).where(eq(userModelPreferences.userId, userId));
  return NextResponse.json({ preferences: rows });
}

/**
 * Validasi #1 (saat disimpan). Validasi #2 terjadi lagi tepat sebelum
 * dipakai memanggil Gemini (lihat getPreferredModel di modelFamily.ts).
 */
export async function PUT(req: NextRequest) {
  const { userId, taskType, modelId, config } = (await req.json()) as {
    userId: string;
    taskType: ModelFamily;
    modelId: string;
    config: unknown;
  };

  const family = await resolveModelFamily(modelId);
  if (family !== taskType && taskType !== "generic") {
    return NextResponse.json(
      { error: `Model "${modelId}" terdeteksi sebagai family "${family}", bukan "${taskType}".` },
      { status: 400 }
    );
  }

  const validatedConfig = await validateModelConfig(family, config);

  const [existing] = await db
    .select()
    .from(userModelPreferences)
    .where(and(eq(userModelPreferences.userId, userId), eq(userModelPreferences.taskType, taskType)))
    .limit(1);

  if (existing) {
    const [updated] = await db
      .update(userModelPreferences)
      .set({ modelId, config: validatedConfig, updatedAt: new Date() })
      .where(eq(userModelPreferences.id, existing.id))
      .returning();
    return NextResponse.json({ preference: updated });
  }

  const [created] = await db
    .insert(userModelPreferences)
    .values({ userId, taskType, modelId, config: validatedConfig })
    .returning();
  return NextResponse.json({ preference: created });
}
