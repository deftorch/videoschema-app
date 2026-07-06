/**
 * Upload video ke Gemini File API — dipakai supaya video bisa dijadikan
 * konteks percakapan (briefing Q&A), terpisah dari `videoAnalysis.ts` yang
 * khusus ekstraksi momen terstruktur untuk skeleton schema.
 *
 * File API bersifat SEMENTARA (~48 jam) — cukup untuk sesi briefing, TIDAK
 * dipakai sebagai penyimpanan permanen (itu urusan Blob/R2 terpisah, lihat
 * catatan storage di README).
 */

const DEFAULT_BASE = process.env.GEMINI_API_BASE ?? "https://generativelanguage.googleapis.com";

export type GeminiFileHandle = {
  fileUri: string;
  name: string;
  mimeType: string;
  state: "PROCESSING" | "ACTIVE" | "FAILED";
};

/** Upload resumable 2 langkah: start (dapat upload URL) -> upload bytes. */
export async function uploadVideoToGemini(params: {
  apiKey: string;
  fileBytes: Buffer;
  mimeType: string;
  displayName: string;
}): Promise<GeminiFileHandle> {
  const startRes = await fetch(`${DEFAULT_BASE}/upload/v1beta/files`, {
    method: "POST",
    headers: {
      "x-goog-api-key": params.apiKey,
      "X-Goog-Upload-Protocol": "resumable",
      "X-Goog-Upload-Command": "start",
      "X-Goog-Upload-Header-Content-Length": String(params.fileBytes.length),
      "X-Goog-Upload-Header-Content-Type": params.mimeType,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ file: { display_name: params.displayName } }),
  });

  if (!startRes.ok) {
    throw new Error(`Gagal memulai upload ke Gemini File API: ${startRes.status} ${await startRes.text()}`);
  }

  const uploadUrl = startRes.headers.get("x-goog-upload-url");
  if (!uploadUrl) throw new Error("Gemini File API tidak mengembalikan upload URL.");

  const uploadRes = await fetch(uploadUrl, {
    method: "POST",
    headers: {
      "Content-Length": String(params.fileBytes.length),
      "X-Goog-Upload-Offset": "0",
      "X-Goog-Upload-Command": "upload, finalize",
    },
    body: new Uint8Array(params.fileBytes),
  });

  if (!uploadRes.ok) {
    throw new Error(`Gagal upload bytes video ke Gemini File API: ${uploadRes.status} ${await uploadRes.text()}`);
  }

  const result = (await uploadRes.json()) as { file: { uri: string; name: string; mimeType: string; state: string } };
  return {
    fileUri: result.file.uri,
    name: result.file.name,
    mimeType: result.file.mimeType,
    state: result.file.state as GeminiFileHandle["state"],
  };
}

/** Video butuh waktu diproses server-side sebelum bisa dipakai di
 * generateContent — poll sampai state ACTIVE (atau FAILED). */
export async function waitUntilFileActive(params: {
  apiKey: string;
  fileName: string; // "files/xxxxx"
  timeoutMs?: number;
  pollIntervalMs?: number;
}): Promise<GeminiFileHandle> {
  const timeoutMs = params.timeoutMs ?? 60_000;
  const pollIntervalMs = params.pollIntervalMs ?? 2000;
  const deadline = Date.now() + timeoutMs;

  while (Date.now() < deadline) {
    const res = await fetch(`${DEFAULT_BASE}/v1beta/${params.fileName}`, {
      headers: { "x-goog-api-key": params.apiKey },
    });
    if (!res.ok) throw new Error(`Gagal cek status file: ${res.status} ${await res.text()}`);
    const file = (await res.json()) as { uri: string; name: string; mimeType: string; state: string };

    if (file.state === "ACTIVE") {
      return { fileUri: file.uri, name: file.name, mimeType: file.mimeType, state: "ACTIVE" };
    }
    if (file.state === "FAILED") {
      throw new Error(`Pemrosesan video oleh Gemini gagal (file: ${params.fileName}).`);
    }
    await new Promise((r) => setTimeout(r, pollIntervalMs));
  }

  throw new Error(`Timeout menunggu video selesai diproses Gemini (${timeoutMs}ms).`);
}
