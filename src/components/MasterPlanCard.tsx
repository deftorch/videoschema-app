"use client";

import type { MasterPlan } from "@/lib/ai/masterPlan";
import type { CreativeStrategy } from "@/lib/ai/creativeStrategy";
import type { PlanCritique } from "@/lib/ai/planReflection";

export function MasterPlanCard({
  strategy,
  plan,
  critique,
  wasRevised,
  onApprove,
  approving,
}: {
  strategy: CreativeStrategy;
  plan: MasterPlan;
  critique: PlanCritique | null;
  wasRevised?: boolean;
  onApprove: () => void;
  approving: boolean;
}) {
  return (
    <div style={styles.stack}>
      <div style={styles.card}>
        <div style={styles.eyebrow}>TAHAP 1 · CREATIVE STRATEGY</div>
        <div style={styles.strategyRow}><b>Hook:</b> {strategy.hookStrategy}</div>
        <div style={styles.strategyRow}><b>Kenapa audiens peduli:</b> {strategy.targetAudienceInsight}</div>
        <div style={styles.strategyRow}><b>Tone:</b> {strategy.toneOfVoice}</div>
        <div style={styles.strategyRow}>
          <b>Visual:</b> pacing {strategy.visualDirection.pacing}, mood {strategy.visualDirection.colorMood}
        </div>
        <div style={styles.pillRow}>
          {strategy.contentPillars.map((p, i) => (
            <span key={i} style={styles.pill}>{p}</span>
          ))}
        </div>
      </div>

      <div style={styles.card}>
        <div style={styles.eyebrow}>TAHAP 2 · MASTER PLAN</div>
        <h2 style={styles.title}>{plan.title}</h2>
        <p style={styles.goal}>{plan.goal}</p>

        <ol style={styles.sceneList}>
          {plan.scenes.map((s, i) => (
            <li key={s.sceneId} style={styles.sceneItem}>
              <span style={styles.sceneIndex}>{String(i + 1).padStart(2, "0")}</span>
              <div>
                <div style={styles.scenePurpose}>{s.purpose.replace(/_/g, " ")}</div>
                <div style={styles.sceneSummary}>{s.summary}</div>
                <div style={styles.sceneRationale}>↳ {s.strategyRationale}</div>
                <div style={styles.sceneMeta}>~{s.estimatedDurationSeconds}s</div>
              </div>
            </li>
          ))}
        </ol>

        {plan.clarificationNeeded && <div style={styles.clarification}>⚠ {plan.clarificationNeeded}</div>}
      </div>

      {critique && (
        <div style={styles.card}>
          <div style={styles.eyebrow}>
            TAHAP 3 · SELF-CRITIQUE {wasRevised && <span style={styles.revisedBadge}>direvisi 1x</span>}
          </div>
          <div style={critique.meetsStrategy ? styles.verdictGood : styles.verdictWeak}>
            {critique.meetsStrategy ? "✓ Sesuai strategi" : "△ Ada catatan"}
          </div>
          {critique.strengths.length > 0 && (
            <div style={styles.critiqueRow}><b>Kekuatan:</b> {critique.strengths.join("; ")}</div>
          )}
          {critique.weaknesses.length > 0 && (
            <div style={styles.critiqueRow}><b>Catatan:</b> {critique.weaknesses.join("; ")}</div>
          )}
        </div>
      )}

      <button style={styles.approveBtn} onClick={onApprove} disabled={approving}>
        {approving ? "Membuat kerangka…" : "Setujui & mulai edit"}
      </button>
    </div>
  );
}

const styles: Record<string, any> = {
  stack: { display: "flex", flexDirection: "column", gap: 16, padding: 20 },
  card: { background: "var(--panel)", border: "1px solid var(--border)", borderRadius: 10, padding: 20 },
  eyebrow: { fontFamily: "var(--font-mono)", fontSize: 11, letterSpacing: "0.1em", color: "var(--accent)", display: "flex", gap: 8, alignItems: "center" },
  strategyRow: { fontSize: 13, color: "var(--text-muted)", marginTop: 8, lineHeight: 1.5 },
  pillRow: { display: "flex", flexWrap: "wrap", gap: 6, marginTop: 12 },
  pill: { fontSize: 11, background: "var(--panel-raised)", border: "1px solid var(--border)", borderRadius: 20, padding: "3px 10px", color: "var(--text)" },
  title: { margin: "8px 0 4px", fontSize: 20 },
  goal: { color: "var(--text-muted)", fontSize: 14, marginBottom: 16 },
  sceneList: { listStyle: "none", padding: 0, margin: 0, display: "flex", flexDirection: "column", gap: 12 },
  sceneItem: { display: "flex", gap: 12 },
  sceneIndex: { fontFamily: "var(--font-mono)", color: "var(--branch)", fontSize: 13, paddingTop: 2 },
  scenePurpose: { fontSize: 13, textTransform: "uppercase", letterSpacing: "0.04em", color: "var(--text-muted)" },
  sceneSummary: { fontSize: 14, marginTop: 2 },
  sceneRationale: { fontSize: 12, color: "var(--branch)", marginTop: 4, fontStyle: "italic" },
  sceneMeta: { fontFamily: "var(--font-mono)", fontSize: 12, color: "var(--text-muted)", marginTop: 4 },
  clarification: { marginTop: 16, color: "var(--danger)", fontSize: 13 },
  revisedBadge: { fontSize: 9, color: "var(--branch)", border: "1px solid var(--branch)", borderRadius: 4, padding: "1px 5px", textTransform: "none", letterSpacing: 0 },
  verdictGood: { color: "var(--success)", fontSize: 14, fontWeight: 600, marginTop: 10 },
  verdictWeak: { color: "var(--accent)", fontSize: 14, fontWeight: 600, marginTop: 10 },
  critiqueRow: { fontSize: 13, color: "var(--text-muted)", marginTop: 8, lineHeight: 1.5 },
  approveBtn: {
    background: "var(--accent)",
    color: "#1a1400",
    border: "none",
    borderRadius: 6,
    padding: "12px 18px",
    fontWeight: 600,
    cursor: "pointer",
    fontSize: 15,
  },
};
