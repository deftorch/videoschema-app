"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";

type Persona = "A_raw_materials" | "B_visionary" | "C_blank_slate";

const PERSONA_OPTIONS: { value: Persona; label: string; desc: string }[] = [
  { value: "A_raw_materials", label: "A — Sudah punya video", desc: "Belum punya ide, AI jadi kurator konten." },
  { value: "B_visionary", label: "B — Sudah punya ide", desc: "Belum punya footage, AI jadi sutradara + pencari aset." },
  { value: "C_blank_slate", label: "C — Belum punya keduanya", desc: "AI jadi konsultan kreatif dari nol." },
];

export default function HomePage() {
  const router = useRouter();
  const [userId, setUserId] = useState("");
  const [persona, setPersona] = useState<Persona>("C_blank_slate");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const saved = localStorage.getItem("videoschema_user_id");
    if (saved) setUserId(saved);
  }, []);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError(null);
    localStorage.setItem("videoschema_user_id", userId);

    try {
      const res = await fetch("/api/projects", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ userId, persona }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "Gagal membuat project.");
      router.push(`/project/${data.project.id}`);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  }

  return (
    <main style={styles.main}>
      <div style={styles.header}>
        <span style={styles.eyebrow}>VIDEOSCHEMA</span>
        <h1 style={styles.h1}>AI menyusun JSON. Kamu yang memutuskan bentuk akhirnya.</h1>
        <p style={styles.sub}>
          Sebelum Master Plan dibuat, kamu ngobrol dulu sama AI — ceritakan idenya, upload video kalau
          ada, sampai AI benar-benar paham. Baru setelah itu kamu yang menekan tombol mulai.
        </p>
      </div>

      <form onSubmit={handleSubmit} style={styles.form}>
        <label style={styles.label}>
          User ID (demo, tanpa auth)
          <input
            style={styles.input}
            value={userId}
            onChange={(e) => setUserId(e.target.value)}
            placeholder="mis. uuid user kamu"
            required
          />
        </label>

        <fieldset style={styles.fieldset}>
          <legend style={styles.legend}>Kondisi kamu sekarang</legend>
          {PERSONA_OPTIONS.map((opt) => (
            <label key={opt.value} style={styles.radioRow(persona === opt.value)}>
              <input
                type="radio"
                name="persona"
                value={opt.value}
                checked={persona === opt.value}
                onChange={() => setPersona(opt.value)}
              />
              <span>
                <strong>{opt.label}</strong>
                <div style={styles.radioDesc}>{opt.desc}</div>
              </span>
            </label>
          ))}
        </fieldset>

        {error && <div style={styles.errorBox}>{error}</div>}

        <button type="submit" disabled={loading} style={styles.submitBtn}>
          {loading ? "Membuat project…" : "Mulai ngobrol dengan AI"}
        </button>
      </form>
    </main>
  );
}

const styles: Record<string, any> = {
  main: {
    maxWidth: 720,
    margin: "0 auto",
    padding: "64px 24px 96px",
  },
  header: { marginBottom: 40 },
  eyebrow: {
    fontFamily: "var(--font-mono)",
    fontSize: 12,
    letterSpacing: "0.12em",
    color: "var(--accent)",
  },
  h1: { fontSize: 34, lineHeight: 1.2, margin: "12px 0 12px", fontWeight: 700 },
  sub: { color: "var(--text-muted)", fontSize: 16, lineHeight: 1.6 },
  form: { display: "flex", flexDirection: "column", gap: 24 },
  label: { display: "flex", flexDirection: "column", gap: 8, fontSize: 14, color: "var(--text-muted)" },
  input: {
    background: "var(--panel)",
    border: "1px solid var(--border)",
    borderRadius: 6,
    padding: "10px 12px",
    color: "var(--text)",
    fontSize: 15,
  },
  fieldset: { border: "1px solid var(--border)", borderRadius: 8, padding: 16, display: "flex", flexDirection: "column", gap: 10 },
  legend: { fontSize: 13, color: "var(--text-muted)", padding: "0 6px" },
  radioRow: (active: boolean) => ({
    display: "flex",
    gap: 10,
    alignItems: "flex-start",
    padding: 10,
    borderRadius: 6,
    background: active ? "var(--panel-raised)" : "transparent",
    cursor: "pointer",
  }),
  radioDesc: { color: "var(--text-muted)", fontSize: 13, marginTop: 2 },
  errorBox: {
    background: "rgba(226,87,76,0.1)",
    border: "1px solid var(--danger)",
    color: "var(--danger)",
    borderRadius: 6,
    padding: "10px 12px",
    fontSize: 14,
  },
  submitBtn: {
    background: "var(--accent)",
    color: "#1a1400",
    fontWeight: 600,
    border: "none",
    borderRadius: 6,
    padding: "12px 20px",
    fontSize: 15,
    cursor: "pointer",
  },
};

