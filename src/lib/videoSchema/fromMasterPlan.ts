import { nanoid } from "nanoid";
import { VideoSchemaV2, VideoSchema } from "./types";
import type { MasterPlan } from "../ai/masterPlan";

/**
 * Master Plan yang disetujui -> kerangka VideoSchema (skeleton). Setiap
 * scene jadi SATU clip placeholder berurutan di timeline (zIndex=0, "track"
 * utama) — detail penuh (voiceover/teks/aset asli) diisi belakangan oleh 3
 * worker paralel (§4) lewat patch, bukan menimpa skeleton ini langsung.
 */
export function masterPlanToSkeletonSchema(plan: MasterPlan): VideoSchema {
  let cursor = 0;
  const clips = plan.scenes.map((scene) => {
    const clip = {
      id: `clip_${scene.sceneId}_${nanoid(6)}`,
      type: "video" as const,
      source: "pending://placeholder",
      sourceStartTime: 0,
      startTime: cursor,
      duration: scene.estimatedDurationSeconds,
      fit: "cover" as const,
      scale: 1.0,
      animation: "none" as const,
      effects: [] as never[],
      keyframes: {},
      zIndex: 0,
      locked: false,
    };
    cursor += scene.estimatedDurationSeconds;
    return clip;
  });

  return VideoSchemaV2.parse({
    metadata: {
      schemaVersion: 1,
      title: plan.title,
      platform: plan.targetPlatform,
      duration: cursor,
    },
    globalSettings: {},
    voiceovers: [],
    clips,
    audio: [],
    texts: [],
    stickers: [],
    transitions: [],
  });
}
