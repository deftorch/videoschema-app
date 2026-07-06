"use client";

import { useRef, useState } from "react";

type HistoryEntry = { role: "user" | "ai"; text: string };
type UnderstoodBrief = {
  niche: string;
  goal: string;
  tone: string;
  targetPlatform: string;
  targetAudience?: string;
  mustHave: string[];
  avoid: string[];
  notes?: string;
} | null;

export function BriefingChat({
  projectId,
  userId,
  initialHistory,
  initialUnderstoodBrief,
  onStartMasterPlan,
  generating,
}: {
  projectId: string;
  userId: string;
  initialHistory: HistoryEntry[];
  initialUnderstoodBrief: UnderstoodBrief;
  onStartMasterPlan: () => void;
  generating: boolean;
}) {
  const [history, setHistory] = useState<HistoryEntry[]>(
    initialHistory.length > 0
      ? initialHistory
      : [{ role: "ai", text: "Ceritakan video yang kamu mau buat — boleh sambil upload video kalau ada bahan mentahnya." }]
  );
  const [understoodBrief, setUnderstoodBrief] = useState<UnderstoodBrief>(initialUnderstoodBrief);
  const [readyForPlan, setReadyForPlan] = useState(false);
  const [input, setInput] = useState("");
  const [sending, setSending] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [pendingVideoLabel, setPendingVideoLabel] = useState<string | null>(null);
  const pendingAssetRef = useRef<{ fileUri: string; mimeType: string; kind: "video" } | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  async function handleUploadVideo(file: File) {
    setUploading(true);
    try {
      const form = new FormData();
      form.append("userId", userId);
      form.append("file", file);
      const res = await fetch("/api/uploads/video", { method: "POST", body: form });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "Gagal upload video.");
      pendingAssetRef.current = { fileUri: data.fileUri, mimeType: data.mimeType, kind: "video" };
      setPendingVideoLabel(file.name);
    } catch (err) {
      alert((err as Error).message);
    } finally {
      setUploading(false);
    }
  }

  async function handleSend() {
    if (!input.trim() || sending) return;
    const message = input.trim();
    const asset = pendingAssetRef.current;
    setInput("");
    pendingAssetRef.current = null;
    setPendingVideoLabel(null);
    setHistory((prev) => [...prev, { role: "user", text: asset ? `${message}\n📎 ${asset.fileUri}` : message }]);
    setSending(true);

    try {
      const res = await fetch(`/api/projects/${projectId}/briefing`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ userId, message, newAssets: asset ? [asset] : undefined }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "Gagal mengirim pesan.");
      setHistory((prev) => [...prev, { role: "ai", text: data.aiMessage }]);
      setReadyForPlan(data.readyForPlan);
      setUnderstoodBrief(data.understoodBrief);
    } catch (err) {
      setHistory((prev) => [...prev, { role: "ai", text: `⚠ ${(err as Error).message}` }]);
    } finally {
      setSending(false);
    }
  }

  return (
    <div style={styles.wrap}>
      <div style={styles.log}>
        {history.map((h, i) => (
          <div key={i} style={styles.bubble(h.role)}>
            {h.text}
          </div>
        ))}
      </div>

      {understoodBrief && (
        <div style={styles.briefCard}>
          <div style={styles.briefLabel}>Yang AI pahami sejauh ini</div>
          <div style={styles.briefRow}><b>Niche:</b> {understoodBrief.niche}</div>
          <div style={styles.briefRow}><b>Goal:</b> {understoodBrief.goal}</div>
          <div style={styles.briefRow}><b>Tone:</b> {understoodBrief.tone}</div>
          <div style={styles.briefRow}><b>Platform:</b> {understoodBrief.targetPlatform}</div>
          {understoodBrief.mustHave.length > 0 && (
            <div style={styles.briefRow}><b>Wajib ada:</b> {understoodBrief.mustHave.join(", ")}</div>
          )}
          {understoodBrief.avoid.length > 0 && (
            <div style={styles.briefRow}><b>Hindari:</b> {understoodBrief.avoid.join(", ")}</div>
          )}
        </div>
      )}

      {pendingVideoLabel && <div style={styles.pendingFile}>📎 {pendingVideoLabel} siap dikirim bareng pesan berikutnya</div>}

      <div style={styles.inputRow}>
        <input
          ref={fileInputRef}
          type="file"
          accept="video/*"
          style={{ display: "none" }}
          onChange={(e) => e.target.files?.[0] && handleUploadVideo(e.target.files[0])}
        />
        <button
          type="button"
          style={styles.attachBtn}
          onClick={() => fileInputRef.current?.click()}
          disabled={uploading}
          title="Upload video sebagai konteks"
        >
          {uploading ? "…" : "📎"}
        </button>
        <textarea
          style={styles.textarea}
          value={input}
          placeholder="Ceritakan idenya…"
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey) {
              e.preventDefault();
              handleSend();
            }
          }}
          rows={2}
        />
        <button style={styles.sendBtn} onClick={handleSend} disabled={sending}>
          {sending ? "…" : "Kirim"}
        </button>
      </div>

      <div style={styles.startRow}>
        {readyForPlan && <span style={styles.readyBadge}>✓ AI merasa sudah cukup paham</span>}
        <button
          style={styles.startBtn}
          onClick={onStartMasterPlan}
          disabled={!understoodBrief || generating}
          title={!understoodBrief ? "Lanjutkan ngobrol dulu sampai ada arah yang jelas" : undefined}
        >
          {generating ? "AI sedang menyusun strategi…" : "Mulai buat Master Plan"}
        </button>
      </div>
    </div>
  );
}

const styles: Record<string, any> = {
  wrap: { display: "flex", flexDirection: "column", height: "100%" },
  log: { flex: 1, overflowY: "auto", display: "flex", flexDirection: "column", gap: 10, padding: 16 },
  bubble: (role: string) => ({
    alignSelf: role === "user" ? "flex-end" : "flex-start",
    maxWidth: "90%",
    padding: "10px 14px",
    borderRadius: 10,
    fontSize: 14,
    lineHeight: 1.5,
    whiteSpace: "pre-wrap",
    background: role === "user" ? "var(--panel-raised)" : "var(--panel)",
    border: "1px solid var(--border)",
    color: "var(--text)",
  }),
  briefCard: {
    margin: "0 16px 12px",
    padding: 12,
    borderRadius: 8,
    background: "var(--panel-raised)",
    border: "1px solid var(--accent-dim)",
    fontSize: 12,
    display: "flex",
    flexDirection: "column",
    gap: 4,
  },
  briefLabel: { fontFamily: "var(--font-mono)", color: "var(--accent)", fontSize: 10, letterSpacing: "0.05em", marginBottom: 4 },
  briefRow: { color: "var(--text-muted)" },
  pendingFile: { margin: "0 16px 8px", fontSize: 12, color: "var(--branch)" },
  inputRow: { display: "flex", gap: 8, padding: "0 16px 12px" },
  attachBtn: {
    background: "var(--panel-raised)",
    border: "1px solid var(--border)",
    borderRadius: 6,
    padding: "0 12px",
    cursor: "pointer",
    fontSize: 16,
  },
  textarea: {
    flex: 1,
    background: "var(--panel)",
    border: "1px solid var(--border)",
    borderRadius: 6,
    padding: "8px 10px",
    color: "var(--text)",
    fontFamily: "inherit",
    fontSize: 14,
    resize: "none",
  },
  sendBtn: {
    background: "var(--panel-raised)",
    border: "1px solid var(--border)",
    color: "var(--text)",
    borderRadius: 6,
    padding: "0 18px",
    fontWeight: 600,
    cursor: "pointer",
  },
  startRow: {
    display: "flex",
    alignItems: "center",
    gap: 12,
    padding: "12px 16px",
    borderTop: "1px solid var(--border)",
  },
  readyBadge: { fontSize: 12, color: "var(--success)" },
  startBtn: {
    marginLeft: "auto",
    background: "var(--accent)",
    color: "#1a1400",
    border: "none",
    borderRadius: 6,
    padding: "10px 18px",
    fontWeight: 600,
    cursor: "pointer",
  },
};
