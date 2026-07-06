"use client";

import { useEffect, useState, useCallback } from "react";
import { useParams } from "next/navigation";
import { BriefingChat } from "@/components/BriefingChat";
import { MasterPlanCard } from "@/components/MasterPlanCard";
import { TimelinePreview } from "@/components/TimelinePreview";
import { ChatPanel } from "@/components/ChatPanel";
import { VersionGraph } from "@/components/VersionGraph";
import type { VideoSchema } from "@/lib/videoSchema/types";

export default function ProjectPage() {
  const { id } = useParams<{ id: string }>();
  const [userId, setUserId] = useState("");
  const [project, setProject] = useState<any>(null);
  const [schema, setSchema] = useState<VideoSchema | null>(null);
  const [branchId, setBranchId] = useState<string | null>(null);
  const [versions, setVersions] = useState<any[]>([]);
  const [activeVersionId, setActiveVersionId] = useState<string | null>(null);
  const [approving, setApproving] = useState(false);
  const [generatingPlan, setGeneratingPlan] = useState(false);

  useEffect(() => {
    setUserId(localStorage.getItem("videoschema_user_id") ?? "");
  }, []);

  const refresh = useCallback(async () => {
    const res = await fetch(`/api/projects/${id}`);
    const data = await res.json();
    setProject(data.project);
    setSchema(data.schema);
    if (data.project?.activeBranchId) setBranchId(data.project.activeBranchId);

    const histRes = await fetch(`/api/projects/${id}/history`);
    const hist = await histRes.json();
    setVersions(hist.versions);
    const branch = hist.branches.find((b: any) => b.id === data.project?.activeBranchId);
    if (branch) setActiveVersionId(branch.headVersionId);
  }, [id]);

  useEffect(() => {
    if (id) refresh();
  }, [id, refresh]);

  async function handleGenerateMasterPlan() {
    setGeneratingPlan(true);
    try {
      const res = await fetch(`/api/projects/${id}/master-plan/generate`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ userId }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);
      await refresh();
    } catch (err) {
      alert((err as Error).message);
    } finally {
      setGeneratingPlan(false);
    }
  }

  async function handleApprove() {
    setApproving(true);
    try {
      const res = await fetch(`/api/projects/${id}/master-plan/approve`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ userId }),
      });
      if (!res.ok) throw new Error((await res.json()).error);
      await refresh();
    } catch (err) {
      alert((err as Error).message);
    } finally {
      setApproving(false);
    }
  }

  async function handleInstruction(instruction: string) {
    const res = await fetch(`/api/projects/${id}/patch`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ mode: "nl", userId, branchId, instruction }),
    });
    const data = await res.json();
    if (data.status === "committed") await refresh();
    return data;
  }

  async function handleUndo() {
    if (!branchId) return;
    const res = await fetch(`/api/projects/${id}/undo`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ branchId }),
    });
    const data = await res.json();
    if (data.ok) await refresh();
    else alert(data.reason);
  }

  async function handleRedo() {
    if (!branchId) return;
    const res = await fetch(`/api/projects/${id}/redo`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ branchId }),
    });
    const data = await res.json();
    if (data.status === "ambiguous") {
      alert(`Ada ${data.candidates.length} cabang setelah titik ini — pilih lewat riwayat versi.`);
      return;
    }
    if (data.ok) await refresh();
    else alert(data.reason);
  }

  if (!project) return <div style={{ padding: 40, color: "var(--text-muted)" }}>Memuat…</div>;

  return (
    <div style={styles.shell}>
      <div style={styles.leftPanel}>
        {project.status === "briefing" && (
          <BriefingChat
            projectId={id}
            userId={userId}
            initialHistory={project.briefingHistory ?? []}
            initialUnderstoodBrief={project.understoodBrief ?? null}
            onStartMasterPlan={handleGenerateMasterPlan}
            generating={generatingPlan}
          />
        )}
        {project.status === "planning" && project.masterPlan && (
          <div style={{ overflowY: "auto", height: "100%" }}>
            <MasterPlanCard
              strategy={project.creativeStrategy}
              plan={project.masterPlan}
              critique={project.planCritique}
              onApprove={handleApprove}
              approving={approving}
            />
          </div>
        )}
        {!["briefing", "planning"].includes(project.status) && (
          <ChatPanel onSubmitInstruction={handleInstruction} disabled={!branchId} />
        )}
      </div>

      <div style={styles.centerPanel}>
        <TimelinePreview schema={schema} />
      </div>

      <div style={styles.rightPanel}>
        <VersionGraph versions={versions} activeVersionId={activeVersionId} onUndo={handleUndo} onRedo={handleRedo} />
      </div>
    </div>
  );
}

const styles: Record<string, any> = {
  shell: { display: "grid", gridTemplateColumns: "420px 1fr 280px", height: "100vh" },
  leftPanel: { borderRight: "1px solid var(--border)", overflowY: "auto" },
  centerPanel: { overflowY: "auto", background: "var(--bg)" },
  rightPanel: { borderLeft: "1px solid var(--border)" },
};
