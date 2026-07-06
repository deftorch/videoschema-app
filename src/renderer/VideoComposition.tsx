import { AbsoluteFill, Sequence, Video, Audio, Img } from "remotion";
import { VideoSchema } from "../lib/videoSchema/types";
import React from "react";
import { loadFont } from "@remotion/google-fonts/Inter";

// Load default font used in schema
loadFont();

export const VideoComposition: React.FC<{ schema: VideoSchema }> = ({
  schema,
}) => {
  const fps = schema.metadata.fps;

  return (
    <AbsoluteFill style={{ backgroundColor: schema.metadata.backgroundColor }}>
      {/* 1. RENDER BACKGROUND MUSIC */}
      {schema.globalSettings?.backgroundMusic?.source && (
        <Audio
          src={schema.globalSettings.backgroundMusic.source}
          volume={schema.globalSettings.backgroundMusic.volume}
          loop={schema.globalSettings.backgroundMusic.loop}
        />
      )}

      {/* 2. RENDER VIDEO/IMAGE CLIPS */}
      {schema.clips.map((clip) => {
        const startFrame = Math.round(clip.startTime * fps);
        const durationInFrames = Math.round(clip.duration * fps);

        return (
          <Sequence
            key={clip.id}
            from={startFrame}
            durationInFrames={durationInFrames}
            style={{ zIndex: clip.zIndex }}
          >
            <AbsoluteFill
              style={{
                justifyContent: "center",
                alignItems: "center",
                // Animasi sederhana (opsional, bisa dikembangkan)
                transform: `scale(${clip.scale})`,
              }}
            >
              {clip.type === "video" ? (
                <Video
                  src={clip.source}
                  style={{
                    objectFit: clip.fit,
                    width: "100%",
                    height: "100%",
                  }}
                  startFrom={Math.round(clip.sourceStartTime * fps)}
                />
              ) : (
                <Img
                  src={clip.source}
                  style={{
                    objectFit: clip.fit,
                    width: "100%",
                    height: "100%",
                  }}
                />
              )}
            </AbsoluteFill>
          </Sequence>
        );
      })}

      {/* 3. RENDER TEXT OVERLAYS */}
      {schema.texts.map((textItem) => {
        const startFrame = Math.round(textItem.startTime * fps);
        const durationInFrames = Math.round(textItem.duration * fps);

        return (
          <Sequence
            key={textItem.id}
            from={startFrame}
            durationInFrames={durationInFrames}
            style={{ zIndex: textItem.zIndex }}
          >
            <AbsoluteFill>
              <div
                style={{
                  position: "absolute",
                  left: `${textItem.position.x}%`,
                  top: `${textItem.position.y}%`,
                  color: textItem.color,
                  fontSize: `${textItem.fontSize}px`,
                  fontFamily: textItem.fontFamily,
                  fontWeight: "bold",
                  whiteSpace: "pre-wrap",
                  // Center the text based on its coordinate
                  transform: "translate(-50%, -50%)",
                  textShadow: "2px 2px 4px rgba(0,0,0,0.5)",
                }}
              >
                {textItem.text}
              </div>
            </AbsoluteFill>
          </Sequence>
        );
      })}

      {/* 4. RENDER VOICEOVERS & AUDIO SFX */}
      {schema.voiceovers.map((vo) => {
        const startFrame = Math.round(vo.startTime * fps);
        return (
          <Sequence key={vo.id} from={startFrame}>
            {/* Pada praktek nyata, butuh URL audio hasil generasi TTS. 
                Di schema ini, idealnya URL disimpan di field tambahan misal `source` 
                saat voiceover sudah ter-generate. */}
            {/* <Audio src={vo.source_url_generated_by_tts} /> */}
          </Sequence>
        );
      })}

      {schema.audio.map((audioClip) => {
        const startFrame = Math.round(audioClip.startTime * fps);
        const durationInFrames = Math.round(audioClip.duration * fps);
        return (
          <Sequence
            key={audioClip.id}
            from={startFrame}
            durationInFrames={durationInFrames}
          >
            <Audio src={audioClip.source} volume={audioClip.volume} />
          </Sequence>
        );
      })}

      {/* 5. RENDER STICKERS */}
      {schema.stickers.map((sticker) => {
        const startFrame = Math.round(sticker.startTime * fps);
        const durationInFrames = Math.round(sticker.duration * fps);

        return (
          <Sequence
            key={sticker.id}
            from={startFrame}
            durationInFrames={durationInFrames}
            style={{ zIndex: sticker.zIndex }}
          >
             <AbsoluteFill>
              <Img
                src={sticker.source}
                style={{
                  position: "absolute",
                  left: `${sticker.position.x}%`,
                  top: `${sticker.position.y}%`,
                  transform: `translate(-50%, -50%) scale(${sticker.scale})`,
                }}
              />
            </AbsoluteFill>
          </Sequence>
        );
      })}
    </AbsoluteFill>
  );
};
