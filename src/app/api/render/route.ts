import { NextResponse } from "next/server";
import { renderVideoSchema } from "../../../lib/renderEngine/remotionRender";
import { VideoSchemaV2 } from "../../../lib/videoSchema/types";

export const maxDuration = 300; // Allow Vercel Function to run for 5 minutes (jika akun Pro)

export async function POST(req: Request) {
  try {
    const body = await req.json();
    
    // 1. Validasi JSON payload dari klien (harus format VideoSchemaV2)
    const parseResult = VideoSchemaV2.safeParse(body.schema);
    if (!parseResult.success) {
      return NextResponse.json(
        { error: "Invalid VideoSchema format", details: parseResult.error },
        { status: 400 }
      );
    }

    const schema = parseResult.data;

    // 2. Tentukan nama unik untuk file output
    const outputFilename = `render-${Date.now()}.mp4`;

    // 3. Panggil fungsi render Remotion secara sinkron/menunggu
    // PERINGATAN: Di lingkungan produksi/Vercel Serverless, ini idealnya
    // dialihkan (offload) ke Remotion Lambda atau antrean (Job Queue/Background Worker)
    // agar koneksi API tidak terputus (timeout). Untuk tahap demo/lokal, ini masih oke.
    const renderResult = await renderVideoSchema(schema, outputFilename);

    if (!renderResult.success) {
       return NextResponse.json(
        { error: "Rendering failed", details: renderResult.error },
        { status: 500 }
      );
    }

    // 4. Kembalikan URL video yang sudah jadi agar klien dapat mengunduhnya
    return NextResponse.json({
      success: true,
      message: "Video has been successfully rendered.",
      videoUrl: renderResult.url,
    });

  } catch (error) {
    console.error("API Render error:", error);
    return NextResponse.json(
      { error: "Internal Server Error" },
      { status: 500 }
    );
  }
}
