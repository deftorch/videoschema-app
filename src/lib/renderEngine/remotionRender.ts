import { bundle } from "@remotion/bundler";
import { renderMedia, selectComposition } from "@remotion/renderer";
import path from "path";
import fs from "fs";
import { VideoSchema } from "../videoSchema/types";

// Kami asumsikan rendering ini dilakukan secara lokal atau server Node.js standar.
// Jika di deploy ke Vercel Serverless, Remotion Lambda akan menjadi pilihan yang lebih baik.

export async function renderVideoSchema(schema: VideoSchema, outputFilename: string) {
  try {
    // 1. Dapatkan letak entry file Remotion (Root.tsx)
    const entryPoint = path.resolve(process.cwd(), "src/remotion.tsx");
    
    console.log("Bundling Remotion project...");
    // 2. Bundling file React menggunakan Webpack/ESbuild internal Remotion
    const bundled = await bundle({
      entryPoint,
      // Konfigurasi Webpack bisa disesuaikan jika perlu
      webpackOverride: (config) => config,
    });

    console.log("Memilih Komposisi...");
    const compositionId = "VideoSchemaRenderer";
    const inputProps = { schema };

    // 3. Menarik komposisi dan menghitung durasi aktual berdasarkan JSON AI
    const composition = await selectComposition({
      serveUrl: bundled,
      id: compositionId,
      inputProps,
    });

    // 4. Pastikan direktori output ada
    const outputDir = path.resolve(process.cwd(), "public", "exports");
    if (!fs.existsSync(outputDir)) {
      fs.mkdirSync(outputDir, { recursive: true });
    }

    const outputPath = path.join(outputDir, outputFilename);

    console.log("Memulai rendering. Ini bisa memakan waktu...");
    // 5. Render komposisi menjadi .mp4 menggunakan Chromium & FFmpeg bawaan
    await renderMedia({
      composition,
      serveUrl: bundled,
      codec: "h264",
      outputLocation: outputPath,
      inputProps,
      onProgress: ({ progress }) => {
        // Pada aplikasi nyata, progres ini bisa dikirim via WebSocket (Socket.io) ke Frontend
        console.log(`Rendering progress: ${Math.round(progress * 100)}%`);
      },
    });

    console.log("Render selesai:", outputPath);
    return {
      success: true,
      url: `/exports/${outputFilename}`
    };

  } catch (error) {
    console.error("Gagal melakukan render:", error);
    return {
      success: false,
      error: error instanceof Error ? error.message : "Unknown render error"
    };
  }
}
