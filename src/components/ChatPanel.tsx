"use client";

import { useState } from "react";

type ChatEntry =
  | { role: "user"; text: string }
  | { role: "ai"; text: string; kind: "committed" | "clarification" | "error" };

export function ChatPanel({
  onSubmitInstruction,
  disabled,
}: {
  onSubmitInstruction: (instruction: string) => Promise<
    | { status: "committed"; summary: string }
    | { status: "clarification_needed"; question: string }
    | { status: "validation_failed"; errors: unknown[] }
  >;
  disabled: boolean;
}) {
  const [entries, setEntries] = useState<ChatEntry[]>([
    { role: "ai", kind: "committed", text: "Ceritakan perubahan yang kamu mau, aku ubah jadi patch JSON." },
  ]);
  const [input, setInput] = useState("");
  const [sending, setSending] = useState(false);

  async function handleSend() {
    if (!input.trim() || sending) return;
    const instruction = input.trim();
    setInput("");
    setEntries((prev) => [...prev, { role: "user", text: instruction }]);
    setSending(true);

    try {
      const result = await onSubmitInstruction(instruction);
      if (result.status === "committed") {
        setEntries((prev) => [...prev, { role: "ai", kind: "committed", text: result.summary }]);
      } else if (result.status === "clarification_needed") {
        setEntries((prev) => [...prev, { role: "ai", kind: "clarification", text: result.question }]);
      } else {
        setEntries((prev) => [
          ...prev,
          {
            role: "ai",
            kind: "error",
            text: `Patch ditolak validator: ${JSON.stringify(result.errors)}`,
          },
        ]);
      }
    } catch (err) {
      setEntries((prev) => [...prev, { role: "ai", kind: "error", text: (err as Error).message }]);
    } finally {
      setSending(false);
    }
  }

  return (
    <div style={styles.wrap}>
      <div style={styles.log}>
        {entries.map((e, i) => (
          <div key={i} style={styles.bubble(e.role, e.role === "ai" ? e.kind : undefined)}>
            {e.text}
          </div>
        ))}
      </div>
      <div style={styles.inputRow}>
        <textarea
          style={styles.textarea}
          value={input}
          placeholder="mis. Perpanjang scene pembuka jadi 4 detik, dan ganti warna teks judul jadi kuning"
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey) {
              e.preventDefault();
              handleSend();
            }
          }}
          disabled={disabled}
          rows={2}
        />
        <button style={styles.sendBtn} onClick={handleSend} disabled={disabled || sending}>
          {sending ? "…" : "Kirim"}
        </button>
      </div>
    </div>
  );
}

const styles: Record<string, any> = {
  wrap: { display: "flex", flexDirection: "column", height: "100%" },
  log: { flex: 1, overflowY: "auto", display: "flex", flexDirection: "column", gap: 10, padding: 16 },
  bubble: (role: string, kind?: string) => ({
    alignSelf: role === "user" ? "flex-end" : "flex-start",
    maxWidth: "85%",
    padding: "10px 14px",
    borderRadius: 10,
    fontSize: 14,
    lineHeight: 1.5,
    background: role === "user" ? "var(--panel-raised)" : kind === "error" ? "rgba(226,87,76,0.1)" : "var(--panel)",
    border: `1px solid ${kind === "error" ? "var(--danger)" : kind === "clarification" ? "var(--accent)" : "var(--border)"}`,
    color: "var(--text)",
  }),
  inputRow: { display: "flex", gap: 8, padding: 12, borderTop: "1px solid var(--border)" },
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
    background: "var(--accent)",
    color: "#1a1400",
    border: "none",
    borderRadius: 6,
    padding: "0 18px",
    fontWeight: 600,
    cursor: "pointer",
  },
};
