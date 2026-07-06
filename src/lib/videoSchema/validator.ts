import { VideoSchema, VideoSchemaV2, ELEMENT_ARRAYS, ElementArrayName } from "./types";
import type { Operation as JsonPatchOp } from "fast-json-patch";

export type ValidationError = {
  code:
    | "SCHEMA_INVALID"
    | "LOCKED_ELEMENT"
    | "MISSING_REFERENCE"
    | "OVERLAP_CLIP_TRACK"
    | "DANGLING_TRANSITION_REF";
  message: string;
  path?: string;
};

export type ValidationResult =
  | { valid: true; schema: VideoSchema }
  | { valid: false; errors: ValidationError[] };

/**
 * Path pada patch bisa memakai selector "@<id>" di posisi index array supaya
 * robust terhadap reorder/insert (RFC 6902 murni hanya kenal index numerik,
 * yang rapuh kalau dua patch disusun berurutan tanpa tahu index terbaru).
 *
 * Contoh: "/clips/@clip_02/startTime" -> "/clips/3/startTime"
 * (index 3 dicari live dari state `schema` SAAT resolve, bukan di-cache).
 */
export function resolvePatchPath(schema: VideoSchema, path: string): string {
  const segments = path.split("/").filter((s) => s.length > 0);
  if (segments.length < 2) return path;
  const arrayName = segments[0] as ElementArrayName;
  if (!ELEMENT_ARRAYS.includes(arrayName)) return path;

  const idSelector = segments[1];
  if (!idSelector || !idSelector.startsWith("@")) return path;
  const targetId = idSelector.slice(1);

  const arr = (schema as any)[arrayName] as Array<{ id: string }>;
  const index = arr.findIndex((el) => el.id === targetId);
  if (index === -1) {
    // Biarkan lolos sebagai path tak valid — akan ditangkap oleh checkReferences.
    return path;
  }
  segments[1] = String(index);
  return "/" + segments.join("/");
}

export function resolveAllPatchPaths(schema: VideoSchema, ops: JsonPatchOp[]): JsonPatchOp[] {
  return ops.map((op) => ({ ...op, path: resolvePatchPath(schema, op.path) } as JsonPatchOp));
}

/**
 * 3a. Cek lock — tolak kalau path (setelah resolve) menyentuh elemen locked:true.
 * `bypassLock=true` dipakai untuk patch yang berasal dari user langsung
 * (source 'user_ui' | 'user_nl'), karena user boleh mengubah/melepas lock
 * miliknya sendiri. Untuk patch dari AI (source 'ai_worker' | 'ai_edit'),
 * bypassLock harus false.
 */
export function checkLocks(
  schema: VideoSchema,
  resolvedOps: JsonPatchOp[],
  bypassLock: boolean
): ValidationError[] {
  if (bypassLock) return [];
  const errors: ValidationError[] = [];

  for (const op of resolvedOps) {
    const segments = op.path.split("/").filter((s) => s.length > 0);
    if (segments.length < 2) continue;
    const arrayName = segments[0] as ElementArrayName;
    if (!ELEMENT_ARRAYS.includes(arrayName)) continue;
    const index = Number(segments[1]);
    if (Number.isNaN(index)) continue;
    const arr = (schema as any)[arrayName] as Array<{ id: string; locked?: boolean }>;
    const el = arr[index];
    if (el?.locked === true) {
      errors.push({
        code: "LOCKED_ELEMENT",
        message: `Elemen ${arrayName}[${index}] (id=${el.id}) terkunci (locked:true), patch ditolak.`,
        path: op.path,
      });
    }
  }
  return errors;
}

/**
 * 3b. Cek referensi ID — path 'remove'/'replace'/'move'/'copy' (from & path)
 * harus menunjuk elemen yang benar-benar ada di array target.
 */
export function checkReferences(schema: VideoSchema, resolvedOps: JsonPatchOp[]): ValidationError[] {
  const errors: ValidationError[] = [];

  const pointsToExisting = (path: string): boolean => {
    const segments = path.split("/").filter((s) => s.length > 0);
    if (segments.length < 2) return true; // path ke root array, bukan elemen spesifik
    const arrayName = segments[0] as ElementArrayName;
    if (!ELEMENT_ARRAYS.includes(arrayName)) return true; // bukan array elemen (mis. metadata)
    const index = Number(segments[1]);
    if (Number.isNaN(index)) return false;
    const arr = (schema as any)[arrayName] as unknown[];
    return index >= 0 && index < arr.length;
  };

  for (const op of resolvedOps) {
    if (op.op === "remove" || op.op === "replace") {
      if (!pointsToExisting(op.path)) {
        errors.push({
          code: "MISSING_REFERENCE",
          message: `Path "${op.path}" tidak menunjuk elemen yang ada (op:${op.op}).`,
          path: op.path,
        });
      }
    }
    if ((op.op === "move" || op.op === "copy") && "from" in op) {
      if (!pointsToExisting((op as any).from)) {
        errors.push({
          code: "MISSING_REFERENCE",
          message: `Path "from" "${(op as any).from}" tidak menunjuk elemen yang ada.`,
          path: (op as any).from,
        });
      }
    }
  }
  return errors;
}

/**
 * Cek referensi silang: transitions[].betweenClipId / andClipId harus
 * menunjuk id yang ada di clips[].
 */
export function checkDanglingTransitionRefs(schema: VideoSchema): ValidationError[] {
  const clipIds = new Set(schema.clips.map((c) => c.id));
  const errors: ValidationError[] = [];
  for (const t of schema.transitions) {
    if (!clipIds.has(t.betweenClipId)) {
      errors.push({
        code: "DANGLING_TRANSITION_REF",
        message: `Transition ${t.id} mereferensikan betweenClipId="${t.betweenClipId}" yang tidak ada di clips[].`,
      });
    }
    if (!clipIds.has(t.andClipId)) {
      errors.push({
        code: "DANGLING_TRANSITION_REF",
        message: `Transition ${t.id} mereferensikan andClipId="${t.andClipId}" yang tidak ada di clips[].`,
      });
    }
  }
  return errors;
}

type TimeRange = { startTime: number; duration: number };
function overlaps(a: TimeRange, b: TimeRange): boolean {
  const aEnd = a.startTime + a.duration;
  const bEnd = b.startTime + b.duration;
  return a.startTime < bEnd && b.startTime < aEnd;
}

/**
 * 3d. Cek overlap waktu SETELAH semua op diterapkan (bukan per-op).
 *
 * Aturan (Keputusan proyek):
 * - texts[]: overlap DIPERBOLEHKAN (layering efek teks adalah use case sah,
 *   mis. judul + subtitle animasi bersamaan). Tidak divalidasi sama sekali.
 * - clips[]: dua clip dengan zIndex SAMA dianggap berada di TRACK yang sama
 *   dan TIDAK BOLEH overlap waktu. clip dengan zIndex berbeda = track
 *   berbeda, overlap diperbolehkan (mis. picture-in-picture).
 */
export function checkClipTrackOverlap(schema: VideoSchema): ValidationError[] {
  const errors: ValidationError[] = [];
  const byTrack = new Map<number, typeof schema.clips>();

  for (const clip of schema.clips) {
    const bucket = byTrack.get(clip.zIndex) ?? [];
    bucket.push(clip);
    byTrack.set(clip.zIndex, bucket);
  }

  for (const [zIndex, clipsInTrack] of byTrack) {
    const sorted = [...clipsInTrack].sort((a, b) => a.startTime - b.startTime);
    for (let i = 0; i < sorted.length - 1; i++) {
      const a = sorted[i]!;
      const b = sorted[i + 1]!;
      if (overlaps(a, b)) {
        errors.push({
          code: "OVERLAP_CLIP_TRACK",
          message: `Clip "${a.id}" dan "${b.id}" overlap waktu pada track/zIndex=${zIndex} (track sama tidak boleh overlap).`,
        });
      }
    }
  }
  return errors;
}

/**
 * Validasi penuh satu VideoSchema: bentuk (Zod) + integritas referensi + overlap.
 * Dipanggil SETELAH patch diterapkan, sebelum commit ke DB.
 */
export function validateFullSchema(candidate: unknown): ValidationResult {
  const parsed = VideoSchemaV2.safeParse(candidate);
  if (!parsed.success) {
    return {
      valid: false,
      errors: parsed.error.issues.map((issue) => ({
        code: "SCHEMA_INVALID",
        message: `${issue.path.join(".")}: ${issue.message}`,
        path: issue.path.join("/"),
      })),
    };
  }

  const schema = parsed.data;
  const errors: ValidationError[] = [
    ...checkDanglingTransitionRefs(schema),
    ...checkClipTrackOverlap(schema),
  ];

  if (errors.length > 0) {
    return { valid: false, errors };
  }
  return { valid: true, schema };
}
