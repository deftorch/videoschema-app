"use client";

type VersionRow = {
  id: string;
  parentId: string | null;
  seq: number;
  isSnapshot: boolean;
  source: string;
  nlInstruction: string | null;
};

export function VersionGraph({
  versions,
  activeVersionId,
  onUndo,
  onRedo,
}: {
  versions: VersionRow[];
  activeVersionId: string | null;
  onUndo: () => void;
  onRedo: () => void;
}) {
  const sorted = [...versions].sort((a, b) => a.seq - b.seq);

  return (
    <div style={styles.wrap}>
      <div style={styles.header}>
        <span style={styles.title}>Riwayat (branching)</span>
        <div style={styles.controls}>
          <button style={styles.ctrlBtn} onClick={onUndo} title="Undo">
            ↩ Undo
          </button>
          <button style={styles.ctrlBtn} onClick={onRedo} title="Redo">
            Redo ↪
          </button>
        </div>
      </div>

      <div style={styles.graph}>
        {sorted.map((v) => {
          const isActive = v.id === activeVersionId;
          return (
            <div key={v.id} style={styles.node(isActive)}>
              <div style={styles.dot(v.isSnapshot, isActive)} />
              <div style={styles.meta}>
                <span style={styles.seq}>v{v.seq}</span>
                <span style={styles.source}>{v.source}</span>
                {v.nlInstruction && <span style={styles.instruction}>"{v.nlInstruction.slice(0, 40)}"</span>}
                {v.isSnapshot && <span style={styles.snapshotBadge}>snapshot</span>}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

const styles: Record<string, any> = {
  wrap: { display: "flex", flexDirection: "column", height: "100%" },
  header: { display: "flex", justifyContent: "space-between", alignItems: "center", padding: "12px 16px", borderBottom: "1px solid var(--border)" },
  title: { fontSize: 12, fontFamily: "var(--font-mono)", color: "var(--text-muted)", letterSpacing: "0.05em" },
  controls: { display: "flex", gap: 6 },
  ctrlBtn: {
    background: "var(--panel-raised)",
    border: "1px solid var(--border)",
    color: "var(--text)",
    borderRadius: 6,
    padding: "4px 10px",
    fontSize: 12,
    cursor: "pointer",
  },
  graph: { flex: 1, overflowY: "auto", padding: "12px 16px", position: "relative" },
  node: (active: boolean) => ({
    display: "flex",
    gap: 10,
    alignItems: "flex-start",
    padding: "6px 0",
    borderLeft: `2px solid ${active ? "var(--accent)" : "var(--border)"}`,
    paddingLeft: 12,
    marginLeft: 4,
  }),
  dot: (isSnapshot: boolean, active: boolean) => ({
    width: 8,
    height: 8,
    borderRadius: "50%",
    marginTop: 4,
    background: active ? "var(--accent)" : isSnapshot ? "var(--branch)" : "var(--border)",
    flexShrink: 0,
  }),
  meta: { display: "flex", flexDirection: "column", gap: 2 },
  seq: { fontFamily: "var(--font-mono)", fontSize: 12, color: "var(--text)" },
  source: { fontSize: 10, color: "var(--text-muted)", textTransform: "uppercase" },
  instruction: { fontSize: 12, color: "var(--text-muted)", fontStyle: "italic" },
  snapshotBadge: {
    fontSize: 9,
    color: "var(--branch)",
    border: "1px solid var(--branch)",
    borderRadius: 4,
    padding: "1px 4px",
    width: "fit-content",
  },
};
