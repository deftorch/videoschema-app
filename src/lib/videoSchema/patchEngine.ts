import { and, eq, desc } from "drizzle-orm";
import { applyPatch, type Operation as JsonPatchOp } from "fast-json-patch";
import { db } from "@/db/client";
import { videoProjects, videoSchemaVersions, videoProjectBranches } from "@/db/schema";
import { VideoSchema } from "./types";
import {
  validateFullSchema,
  checkLocks,
  checkReferences,
  resolveAllPatchPaths,
  ValidationError,
} from "./validator";

/** Keputusan proyek: snapshot penuh dibuat setiap 20 patch sejak snapshot
 * leluhur terdekat, supaya rekonstruksi tidak perlu replay ratusan patch. */
export const CHECKPOINT_INTERVAL = 20;

export type PatchSource = "ai_worker" | "ai_edit" | "user_ui" | "user_nl" | "system";

export type CommitResult =
  | { ok: true; versionId: string; seq: number; schema: VideoSchema; snapshotted: boolean }
  | { ok: false; errors: ValidationError[] };

// ---------------------------------------------------------------------------
// Rekonstruksi: snapshot terdekat + replay patch di atasnya.
// ---------------------------------------------------------------------------

export async function reconstructSchemaAtVersion(versionId: string): Promise<VideoSchema> {
  const chain: { patchOps: JsonPatchOp[] | null; schemaJson: unknown | null; isSnapshot: boolean }[] = [];

  let currentId: string | null = versionId;
  let snapshotSchema: unknown | null = null;

  while (currentId) {
    const [row] = await db
      .select()
      .from(videoSchemaVersions)
      .where(eq(videoSchemaVersions.id, currentId))
      .limit(1);
    if (!row) throw new Error(`Versi ${currentId} tidak ditemukan.`);

    chain.push({
      patchOps: (row.patchOps as JsonPatchOp[] | null) ?? null,
      schemaJson: row.schemaJson ?? null,
      isSnapshot: row.isSnapshot,
    });

    if (row.isSnapshot) {
      snapshotSchema = row.schemaJson;
      break;
    }
    currentId = row.parentId;
  }

  if (snapshotSchema === null) {
    throw new Error("Rantai versi tidak memiliki snapshot leluhur — data korup.");
  }

  // chain terkumpul dari target -> akar (snapshot). Balik urutannya, lalu
  // replay patch dari yang paling awal (setelah snapshot) ke target.
  chain.reverse();
  let schema = structuredClone(snapshotSchema) as VideoSchema;
  for (const node of chain) {
    if (node.isSnapshot) continue; // node snapshot sendiri sudah jadi basis
    if (node.patchOps && node.patchOps.length > 0) {
      const result = applyPatch(schema, node.patchOps, false, false);
      schema = result.newDocument as VideoSchema;
    }
  }
  return schema;
}

// ---------------------------------------------------------------------------
// Branch helpers
// ---------------------------------------------------------------------------

export async function getOrCreateMainBranch(projectId: string, rootVersionId: string) {
  const [existing] = await db
    .select()
    .from(videoProjectBranches)
    .where(and(eq(videoProjectBranches.projectId, projectId), eq(videoProjectBranches.name, "main")))
    .limit(1);
  if (existing) return existing;

  const [created] = await db
    .insert(videoProjectBranches)
    .values({ projectId, name: "main", headVersionId: rootVersionId, isDefault: true })
    .returning();
  if (!created) throw new Error("Gagal membuat branch 'main'.");
  return created;
}

export async function getBranch(projectId: string, branchId: string) {
  const [branch] = await db
    .select()
    .from(videoProjectBranches)
    .where(and(eq(videoProjectBranches.projectId, projectId), eq(videoProjectBranches.id, branchId)))
    .limit(1);
  if (!branch) throw new Error(`Branch ${branchId} tidak ditemukan di project ${projectId}.`);
  return branch;
}

async function nextSeq(projectId: string): Promise<number> {
  const [row] = await db
    .select({ seq: videoSchemaVersions.seq })
    .from(videoSchemaVersions)
    .where(eq(videoSchemaVersions.projectId, projectId))
    .orderBy(desc(videoSchemaVersions.seq))
    .limit(1);
  return (row?.seq ?? 0) + 1;
}

// ---------------------------------------------------------------------------
// Inisialisasi project baru: versi root (snapshot penuh) + branch 'main'.
// ---------------------------------------------------------------------------

export async function initProjectSchema(
  projectId: string,
  initialSchema: VideoSchema,
  createdBy: string
) {
  const validated = validateFullSchema(initialSchema);
  if (!validated.valid) {
    throw new Error("Schema awal tidak valid: " + JSON.stringify(validated.errors));
  }

  const [root] = await db
    .insert(videoSchemaVersions)
    .values({
      projectId,
      parentId: null,
      seq: 1,
      patchesSinceSnapshot: 0,
      isSnapshot: true,
      schemaJson: validated.schema,
      patchOps: null,
      source: "system",
      validationStatus: "passed",
      createdBy,
    })
    .returning();
  if (!root) throw new Error("Gagal membuat versi root project.");

  const branch = await getOrCreateMainBranch(projectId, root.id);
  await db
    .update(videoProjects)
    .set({ activeBranchId: branch.id, updatedAt: new Date() })
    .where(eq(videoProjects.id, projectId));

  return { version: root, branch };
}

// ---------------------------------------------------------------------------
// Commit patch — jantung edit-loop (§8 protokol NL -> JSON Patch).
// ---------------------------------------------------------------------------

export async function commitPatch(params: {
  projectId: string;
  branchId: string;
  patchOps: JsonPatchOp[];
  source: PatchSource;
  nlInstruction?: string;
  createdBy: string;
  /** true hanya untuk patch yang berasal langsung dari aksi user (source
   * user_ui/user_nl) yang boleh menyentuh elemen locked miliknya sendiri. */
  bypassLock?: boolean;
}): Promise<CommitResult> {
  const branch = await getBranch(params.projectId, params.branchId);
  const [headRow] = await db
    .select()
    .from(videoSchemaVersions)
    .where(eq(videoSchemaVersions.id, branch.headVersionId))
    .limit(1);
  if (!headRow) throw new Error("Head version tidak ditemukan.");

  const currentSchema = await reconstructSchemaAtVersion(branch.headVersionId);

  // 3b (path harus tunjuk elemen yang ada) — di-resolve dulu (selector @id).
  const resolvedOps = resolveAllPatchPaths(currentSchema, params.patchOps);

  // 3a. Cek lock.
  const lockErrors = checkLocks(currentSchema, resolvedOps, params.bypassLock ?? false);
  if (lockErrors.length > 0) return { ok: false, errors: lockErrors };

  // 3b. Cek referensi ID.
  const refErrors = checkReferences(currentSchema, resolvedOps);
  if (refErrors.length > 0) return { ok: false, errors: refErrors };

  // Terapkan patch di atas copy (mutate=false, validate=false — kita validasi manual).
  let candidate: unknown;
  try {
    const result = applyPatch(structuredClone(currentSchema), resolvedOps, false, false);
    candidate = result.newDocument;
  } catch (err) {
    return {
      ok: false,
      errors: [{ code: "MISSING_REFERENCE", message: `Gagal menerapkan patch: ${(err as Error).message}` }],
    };
  }

  // 3c + 3d. Validasi bentuk (enum/tipe) + overlap waktu SETELAH semua op diterapkan.
  const validated = validateFullSchema(candidate);
  if (!validated.valid) return { ok: false, errors: validated.errors };

  const patchesSinceSnapshot = headRow.patchesSinceSnapshot + 1;
  const shouldSnapshot = patchesSinceSnapshot >= CHECKPOINT_INTERVAL;
  const seq = await nextSeq(params.projectId);

  const [newVersion] = await db
    .insert(videoSchemaVersions)
    .values({
      projectId: params.projectId,
      parentId: headRow.id,
      seq,
      patchesSinceSnapshot: shouldSnapshot ? 0 : patchesSinceSnapshot,
      isSnapshot: shouldSnapshot,
      schemaJson: shouldSnapshot ? validated.schema : null,
      patchOps: resolvedOps,
      source: params.source,
      nlInstruction: params.nlInstruction,
      validationStatus: "passed",
      createdBy: params.createdBy,
    })
    .returning();
  if (!newVersion) throw new Error("Gagal menyimpan versi baru.");

  await db
    .update(videoProjectBranches)
    .set({ headVersionId: newVersion.id })
    .where(eq(videoProjectBranches.id, branch.id));

  await db
    .update(videoProjects)
    .set({ updatedAt: new Date() })
    .where(eq(videoProjects.id, params.projectId));

  return {
    ok: true,
    versionId: newVersion.id,
    seq: newVersion.seq,
    schema: validated.schema,
    snapshotted: shouldSnapshot,
  };
}

// ---------------------------------------------------------------------------
// Undo / redo — BRANCHING (pointer di pohon versi, bukan history linear).
// ---------------------------------------------------------------------------

export async function undo(projectId: string, branchId: string) {
  const branch = await getBranch(projectId, branchId);
  const [head] = await db
    .select()
    .from(videoSchemaVersions)
    .where(eq(videoSchemaVersions.id, branch.headVersionId))
    .limit(1);
  if (!head) throw new Error("Head version tidak ditemukan.");
  if (!head.parentId) {
    return { ok: false as const, reason: "Sudah di versi paling awal, tidak ada yang bisa di-undo." };
  }

  await db
    .update(videoProjectBranches)
    .set({ headVersionId: head.parentId })
    .where(eq(videoProjectBranches.id, branch.id));

  const schema = await reconstructSchemaAtVersion(head.parentId);
  return { ok: true as const, versionId: head.parentId, schema };
}

export async function listChildren(versionId: string) {
  return db.select().from(videoSchemaVersions).where(eq(videoSchemaVersions.parentId, versionId));
}

/**
 * Redo bisa AMBIGU kalau versi saat ini punya >1 anak (terjadi setelah user
 * undo lalu membuat edit baru — cabang lama tetap ada di pohon). Kalau
 * ambigu dan `childVersionId` tidak diisi, fungsi ini mengembalikan daftar
 * kandidat supaya UI bisa menampilkan pilihan ke user.
 */
export async function redo(projectId: string, branchId: string, childVersionId?: string) {
  const branch = await getBranch(projectId, branchId);
  const children = await listChildren(branch.headVersionId);

  if (children.length === 0) {
    return { ok: false as const, reason: "Tidak ada yang bisa di-redo dari titik ini." };
  }

  let target = children[0]!; // aman: sudah dicek children.length === 0 di atas
  if (children.length > 1) {
    if (!childVersionId) {
      return { ok: "ambiguous" as const, candidates: children };
    }
    const found = children.find((c) => c.id === childVersionId);
    if (!found) throw new Error("childVersionId bukan anak dari head saat ini.");
    target = found;
  }

  await db
    .update(videoProjectBranches)
    .set({ headVersionId: target.id })
    .where(eq(videoProjectBranches.id, branch.id));

  const schema = await reconstructSchemaAtVersion(target.id);
  return { ok: true as const, versionId: target.id, schema };
}

/**
 * Fork cabang baru dari versi manapun di histori — mendukung eksperimen
 * "draft" tanpa mengganggu cabang utama.
 */
export async function createBranch(projectId: string, fromVersionId: string, name: string) {
  const [created] = await db
    .insert(videoProjectBranches)
    .values({ projectId, name, headVersionId: fromVersionId, isDefault: false })
    .returning();
  return created;
}

export async function getCurrentSchema(projectId: string, branchId: string): Promise<VideoSchema> {
  const branch = await getBranch(projectId, branchId);
  return reconstructSchemaAtVersion(branch.headVersionId);
}
