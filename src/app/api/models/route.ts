import { NextRequest, NextResponse } from "next/server";
import { db } from "@/db/client";
import { geminiModelsCache } from "@/db/schema";
import { syncGeminiModelsCache } from "@/lib/keyManagement/syncModelsCache";

export async function GET() {
  const models = await db.select().from(geminiModelsCache);
  return NextResponse.json({ models });
}

/**
 * Trigger sync manual (dipanggil juga oleh cron periodik terpisah, lihat
 * dokumentasi §11 — endpoint ListModels). Body: { apiKey } — salah satu key
 * aktif dari pool mana pun, cukup untuk baca daftar model publik.
 */
export async function POST(req: NextRequest) {
  const { apiKey } = (await req.json()) as { apiKey: string };
  if (!apiKey) return NextResponse.json({ error: "apiKey wajib diisi." }, { status: 400 });
  const result = await syncGeminiModelsCache(apiKey);
  return NextResponse.json(result);
}
