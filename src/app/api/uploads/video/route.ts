import { NextRequest, NextResponse } from "next/server";
import { uploadVideoToGemini, waitUntilFileActive } from "@/lib/gemini/fileUpload";
import { callGeminiWithFailover } from "@/lib/keyManagement/failover";

/**
 * Video di-upload LANGSUNG ke Gemini File API (bukan Blob/R2) karena
 * kegunaannya di fase briefing cuma sebagai konteks percakapan sementara
 * (~48 jam). Penyimpanan permanen aset (kalau dibutuhkan nanti untuk
 * rendering) adalah keputusan storage terpisah — lihat catatan di README.
 *
 * multipart/form-data: fields `userId`, `file`.
 */
export async function POST(req: NextRequest) {
  const form = await req.formData();
  const userId = form.get("userId");
  const file = form.get("file");

  if (typeof userId !== "string" || !(file instanceof File)) {
    return NextResponse.json({ error: "userId dan file wajib diisi." }, { status: 400 });
  }

  if (!file.type.startsWith("video/")) {
    return NextResponse.json({ error: "File harus berformat video." }, { status: 400 });
  }

  const bytes = Buffer.from(await file.arrayBuffer());

  const handle = await callGeminiWithFailover(userId, "fast_multimodal", async (apiKey) => {
    const uploaded = await uploadVideoToGemini({
      apiKey,
      fileBytes: bytes,
      mimeType: file.type,
      displayName: file.name,
    });
    if (uploaded.state === "ACTIVE") return uploaded;
    return waitUntilFileActive({ apiKey, fileName: uploaded.name });
  });

  return NextResponse.json({
    fileUri: handle.fileUri,
    mimeType: handle.mimeType,
    kind: "video" as const,
  });
}
