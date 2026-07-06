import { Composition } from "remotion";
import { VideoComposition } from "./VideoComposition";
import { VideoSchema } from "../lib/videoSchema/types";

// Konfigurasi default (fallback)
const DEFAULT_FPS = 30;
const DEFAULT_DURATION_IN_FRAMES = 150; // 5 detik

const sampleSchema: VideoSchema = {
  metadata: {
    schemaVersion: 1,
    title: "Test AI Video",
    platform: "tiktok",
    width: 1080,
    height: 1920,
    duration: 5,
    fps: 30,
    backgroundColor: "#111111",
  },
  globalSettings: {
    colorGrade: "none",
    watermark: { enabled: false, position: { x: 90, y: 90 }, opacity: 0.8 },
    chapters: [],
    backgroundMusic: { volume: 0.5, loop: true },
  },
  voiceovers: [],
  clips: [
    {
      id: "clip-1",
      zIndex: 0,
      locked: false,
      type: "image",
      source: "https://images.unsplash.com/photo-1618005182384-a83a8bd57fbe?q=80&w=1080&auto=format&fit=crop", // Gambar pemandangan abstrak
      sourceStartTime: 0,
      startTime: 0,
      duration: 5,
      fit: "cover",
      scale: 1.0,
      animation: "zoom_in_slow",
      effects: [],
      keyframes: {},
    },
  ],
  audio: [],
  texts: [
    {
      id: "text-1",
      zIndex: 1,
      locked: false,
      text: "Hello VideoSchema AI! 🚀",
      startTime: 0.5, // Mulai pada detik 0.5
      duration: 4,
      position: { x: 50, y: 50 }, // Tengah layar
      fontSize: 70,
      fontFamily: "Inter",
      color: "#FFD700",
      animation: "fade_in",
    },
    {
      id: "text-2",
      zIndex: 1,
      locked: false,
      text: "Merender lewat Remotion",
      startTime: 2,
      duration: 3,
      position: { x: 50, y: 65 },
      fontSize: 40,
      fontFamily: "Inter",
      color: "#FFFFFF",
      animation: "fade_in",
    }
  ],
  stickers: [],
  transitions: [],
};

export const RemotionRoot: React.FC = () => {
  // Melempar data schema mock yang sudah kita buat
  const fallbackSchema = sampleSchema;

  return (
    <>
      <Composition
        id="VideoSchemaRenderer"
        component={VideoComposition}
        // Durasi, lebar, tinggi, dan fps idealnya dipassing secara dinamis saat render
        // Di sini kita kasih nilai default agar tidak error di Remotion Studio
        durationInFrames={Math.round(fallbackSchema.metadata.duration * DEFAULT_FPS) || DEFAULT_DURATION_IN_FRAMES}
        fps={fallbackSchema.metadata.fps || DEFAULT_FPS}
        width={fallbackSchema.metadata.width || 1080}
        height={fallbackSchema.metadata.height || 1920}
        defaultProps={{
          schema: fallbackSchema,
        }}
      />
    </>
  );
};
