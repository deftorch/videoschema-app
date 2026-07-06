import { NextRequest, NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { db } from "@/db/client";
import { userApiKeys } from "@/db/schema";
import { encryptApiKey } from "@/lib/keyManagement/crypto";

export async function GET(req: NextRequest) {
  const userId = req.nextUrl.searchParams.get("userId");
  if (!userId) return NextResponse.json({ error: "userId wajib diisi." }, { status: 400 });

  const rows = await db.select().from(userApiKeys).where(eq(userApiKeys.userId, userId));
  // Hanya kirim metadata — TIDAK PERNAH encryptedKey/plaintext ke frontend.
  const safe = rows.map((r) => ({
    id: r.id,
    label: r.label,
    status: r.status,
    cooldownUntil: r.cooldownUntil,
    lastUsedAt: r.lastUsedAt,
    consecutiveErrors: r.consecutiveErrors,
    addedAt: r.addedAt,
  }));
  return NextResponse.json({ keys: safe });
}

export async function POST(req: NextRequest) {
  const { userId, label, apiKey } = (await req.json()) as { userId: string; label: string; apiKey: string };
  if (!userId || !label || !apiKey) {
    return NextResponse.json({ error: "userId, label, dan apiKey wajib diisi." }, { status: 400 });
  }

  const [created] = await db
    .insert(userApiKeys)
    .values({ userId, label, encryptedKey: encryptApiKey(apiKey), status: "active" })
    .returning({ id: userApiKeys.id, label: userApiKeys.label, status: userApiKeys.status });

  return NextResponse.json({ key: created });
}

export async function DELETE(req: NextRequest) {
  const keyId = req.nextUrl.searchParams.get("keyId");
  if (!keyId) return NextResponse.json({ error: "keyId wajib diisi." }, { status: 400 });

  await db.update(userApiKeys).set({ status: "revoked" }).where(eq(userApiKeys.id, keyId));
  return NextResponse.json({ ok: true });
}
