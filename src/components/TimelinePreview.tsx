"use client";

import type { VideoSchema } from "@/lib/videoSchema/types";

const TRACK_COLORS: Record<number, string> = {
  0: "var(--accent)",
  1: "var(--branch)",
  2: "#9b6bd9",
};

export function TimelinePreview({ schema }: { schema: VideoSchema | null }) {
  if (!schema) {
    return <div style={styles.empty}>Belum ada VideoSchema — setujui Master Plan dulu.</div>;
  }

  const totalDuration = Math.max(schema.metadata.duration, 1);
  const pxPerSecond = 620 / totalDuration;

  const clipTracks = Array.from(new Set(schema.clips.map((c) => c.zIndex))).sort();

  return (
    <div style={styles.wrap}>
      <div style={styles.canvasInfo}>
        <span style={styles.canvasLabel}>{schema.metadata.platform}</span>
        <span style={styles.canvasMeta}>
          {schema.metadata.width}×{schema.metadata.height} · {schema.metadata.fps}fps · {schema.metadata.duration.toFixed(1)}s
        </span>
      </div>

      <div style={styles.ruler}>
        {Array.from({ length: Math.ceil(totalDuration) + 1 }, (_, s) => (
          <span key={s} style={{ position: "absolute", left: s * pxPerSecond, ...styles.tick }}>
            {s % 5 === 0 ? `${s}s` : ""}
          </span>
        ))}
      </div>

      {clipTracks.map((track) => (
        <div key={`clip-track-${track}`} style={styles.trackRow}>
          <span style={styles.trackLabel}>clips · z{track}</span>
          <div style={styles.trackLane}>
            {schema.clips
              .filter((c) => c.zIndex === track)
              .map((c) => (
                <div
                  key={c.id}
                  title={`${c.id} (${c.startTime}s–${(c.startTime + c.duration).toFixed(1)}s)`}
                  style={{
                    position: "absolute",
                    left: c.startTime * pxPerSecond,
                    width: Math.max(c.duration * pxPerSecond, 4),
                    ...styles.clipBlock(TRACK_COLORS[track % 3], c.locked),
                  }}
                >
                  {c.id}
                </div>
              ))}
          </div>
        </div>
      ))}

      <div style={styles.trackRow}>
        <span style={styles.trackLabel}>texts (boleh overlap)</span>
        <div style={styles.trackLane}>
          {schema.texts.map((t) => (
            <div
              key={t.id}
              title={t.text}
              style={{
                position: "absolute",
                left: t.startTime * pxPerSecond,
                width: Math.max(t.duration * pxPerSecond, 4),
                top: (t.zIndex % 3) * 10,
                ...styles.textBlock(t.locked),
              }}
            >
              {t.text.slice(0, 24)}
            </div>
          ))}
        </div>
      </div>

      <div style={styles.trackRow}>
        <span style={styles.trackLabel}>voiceovers</span>
        <div style={styles.trackLane}>
          {schema.voiceovers.map((v) => (
            <div
              key={v.id}
              title={v.text}
              style={{
                position: "absolute",
                left: v.startTime * pxPerSecond,
                width: Math.max(v.duration * pxPerSecond, 4),
                ...styles.audioBlock,
              }}
            >
              {v.id}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

const styles: Record<string, any> = {
  empty: { color: "var(--text-muted)", padding: 24, fontSize: 14 },
  wrap: { display: "flex", flexDirection: "column", gap: 4, padding: 16, overflowX: "auto" },
  canvasInfo: { display: "flex", justifyContent: "space-between", marginBottom: 8, fontFamily: "var(--font-mono)", fontSize: 12 },
  canvasLabel: { color: "var(--accent)", textTransform: "uppercase" },
  canvasMeta: { color: "var(--text-muted)" },
  ruler: { position: "relative", height: 18, borderBottom: "1px solid var(--border)", marginBottom: 8, minWidth: 640 },
  tick: { fontFamily: "var(--font-mono)", fontSize: 10, color: "var(--text-muted)" },
  trackRow: { display: "flex", alignItems: "center", gap: 8, minHeight: 32 },
  trackLabel: { width: 110, fontSize: 11, color: "var(--text-muted)", fontFamily: "var(--font-mono)", flexShrink: 0 },
  trackLane: { position: "relative", flex: 1, height: 26, minWidth: 640 },
  clipBlock: (color: string, locked: boolean) => ({
    height: 24,
    borderRadius: 4,
    background: color,
    color: "#1a1400",
    fontSize: 11,
    fontFamily: "var(--font-mono)",
    padding: "2px 6px",
    overflow: "hidden",
    whiteSpace: "nowrap",
    opacity: locked ? 0.55 : 1,
    border: locked ? "1px dashed #1a1400" : "none",
  }),
  textBlock: (locked: boolean) => ({
    height: 8,
    borderRadius: 3,
    background: "var(--branch)",
    color: "#0c1c22",
    fontSize: 9,
    fontFamily: "var(--font-mono)",
    padding: "1px 4px",
    overflow: "hidden",
    whiteSpace: "nowrap",
    opacity: locked ? 0.55 : 1,
  }),
  audioBlock: {
    height: 20,
    borderRadius: 4,
    background: "var(--panel-raised)",
    border: "1px solid var(--border)",
    color: "var(--text-muted)",
    fontSize: 10,
    fontFamily: "var(--font-mono)",
    padding: "2px 6px",
  },
};
