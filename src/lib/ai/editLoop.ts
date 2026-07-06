import { z } from "zod";
import { generateObject } from "ai";
import { createGoogleGenerativeAI } from "@ai-sdk/google";
import type { Operation as JsonPatchOp } from "fast-json-patch";
import { VideoSchema } from "../videoSchema/types";
import { commitPatch, PatchSource } from "../videoSchema/patchEngine";
import type { ValidationError } from "../videoSchema/validator";

/**
 * Protokol edit loop (§8):
 *   NL instruksi -> [1] context assembly (subset relevan) -> [2] LLM call
 *   (model flash cukup) -> structured output patchOps -> [3] validasi
 *   deterministik (patchEngine.commitPatch) -> [4] commit ATAU 1x re-prompt
 *   otomatis dengan error sebagai konteks, lalu balik ke user (JANGAN retry
 *   tanpa batas).
 *
 * `op: "test"` RFC 6902 sengaja TIDAK dibuka ke model — pengecekan
 * prasyarat dilakukan di layer kode (validator), bukan didelegasikan ke model.
 */

const PatchOpSchema = z.object({
  op: z.enum(["add", "remove", "replace"]),
  path: z.string(),
  value: z.unknown().optional(),
});

export const EditLoopResponseSchema = z.object({
  patchOps: z.array(PatchOpSchema),
  userFacingSummary: z.string(),
  clarificationNeeded: z.string().nullable(),
});
export type EditLoopResponse = z.infer<typeof EditLoopResponseSchema>;

function google(apiKey: string) {
  return createGoogleGenerativeAI({ apiKey });
}

/**
 * [1] Context assembly — kirim SUBSET schema yang relevan saja (bukan
 * seluruh JSON) supaya prompt tetap ringkas & murah. Heuristik sederhana:
 * kirim metadata + globalSettings selalu, plus elemen yang punya kata kunci
 * dari instruksi user di teks/id-nya. Untuk skala hobby ini cukup; untuk
 * schema besar, ganti dengan retrieval yang lebih pintar.
 */
export function assembleRelevantContext(schema: VideoSchema, nlInstruction: string) {
  const keywords = nlInstruction.toLowerCase().split(/\s+/).filter((w) => w.length > 2);
  const isRelevant = (haystack: string) => keywords.some((k) => haystack.toLowerCase().includes(k));

  return {
    metadata: schema.metadata,
    globalSettings: schema.globalSettings,
    voiceovers: schema.voiceovers.filter((v) => isRelevant(v.text) || isRelevant(v.id)),
    clips: schema.clips.filter((c) => isRelevant(c.id) || isRelevant(c.source)),
    texts: schema.texts.filter((t) => isRelevant(t.text) || isRelevant(t.id)),
    stickers: schema.stickers.filter((s) => isRelevant(s.name) || isRelevant(s.id)),
    audio: schema.audio.filter((a) => isRelevant(a.id)),
    // Selalu sertakan daftar ID lengkap per array supaya model tidak
    // berhalusinasi path ke id yang tidak ada (dicek ulang oleh validator).
    allElementIds: {
      voiceovers: schema.voiceovers.map((v) => v.id),
      clips: schema.clips.map((c) => c.id),
      texts: schema.texts.map((t) => t.id),
      stickers: schema.stickers.map((s) => s.id),
      audio: schema.audio.map((a) => a.id),
    },
  };
}

async function callEditLoopModel(params: {
  apiKey: string;
  modelId: string;
  nlInstruction: string;
  context: unknown;
  priorErrors?: ValidationError[];
}) {
  const provider = google(params.apiKey);

  const errorContext = params.priorErrors?.length
    ? `\n\nPercobaan sebelumnya GAGAL validasi dengan error berikut, perbaiki patchOps kamu:\n${JSON.stringify(
        params.priorErrors,
        null,
        2
      )}`
    : "";

  const { object } = await generateObject({
    model: provider(params.modelId),
    schema: EditLoopResponseSchema,
    temperature: 0.2,
    prompt: [
      "Kamu mengubah VideoSchema lewat JSON Patch (RFC 6902), HANYA op add/remove/replace (op 'test' tidak tersedia).",
      "Path array boleh memakai selector '@<id>' di posisi index, mis. \"/clips/@clip_02/startTime\", supaya tidak perlu tahu index numerik pasti.",
      "Kalau instruksi user AMBIGU, isi clarificationNeeded dan kosongkan patchOps — jangan menebak.",
      "Konteks schema saat ini (subset relevan):",
      JSON.stringify(params.context, null, 2),
      errorContext,
      "",
      `Instruksi user: ${params.nlInstruction}`,
    ].join("\n"),
  });

  return object as EditLoopResponse;
}

export type EditLoopResult =
  | { status: "committed"; versionId: string; seq: number; schema: VideoSchema; summary: string }
  | { status: "clarification_needed"; question: string }
  | { status: "validation_failed"; errors: ValidationError[]; attemptedPatch: JsonPatchOp[] };

export async function runEditLoop(params: {
  apiKey: string;
  modelId: string; // family: fast_multimodal — "model flash cukup" (§8)
  projectId: string;
  branchId: string;
  currentSchema: VideoSchema;
  nlInstruction: string;
  createdBy: string;
  source?: PatchSource;
}): Promise<EditLoopResult> {
  const context = assembleRelevantContext(params.currentSchema, params.nlInstruction);

  // Percobaan pertama.
  let response = await callEditLoopModel({
    apiKey: params.apiKey,
    modelId: params.modelId,
    nlInstruction: params.nlInstruction,
    context,
  });

  if (response.clarificationNeeded) {
    return { status: "clarification_needed", question: response.clarificationNeeded };
  }

  let commit = await commitPatch({
    projectId: params.projectId,
    branchId: params.branchId,
    patchOps: response.patchOps as JsonPatchOp[],
    source: params.source ?? "ai_edit",
    nlInstruction: params.nlInstruction,
    createdBy: params.createdBy,
  });

  if (commit.ok) {
    return {
      status: "committed",
      versionId: commit.versionId,
      seq: commit.seq,
      schema: commit.schema,
      summary: response.userFacingSummary,
    };
  }

  // [4] Gagal -> TEPAT SATU re-prompt otomatis dengan error sebagai konteks.
  response = await callEditLoopModel({
    apiKey: params.apiKey,
    modelId: params.modelId,
    nlInstruction: params.nlInstruction,
    context,
    priorErrors: commit.errors,
  });

  if (response.clarificationNeeded) {
    return { status: "clarification_needed", question: response.clarificationNeeded };
  }

  commit = await commitPatch({
    projectId: params.projectId,
    branchId: params.branchId,
    patchOps: response.patchOps as JsonPatchOp[],
    source: params.source ?? "ai_edit",
    nlInstruction: params.nlInstruction,
    createdBy: params.createdBy,
  });

  if (commit.ok) {
    return {
      status: "committed",
      versionId: commit.versionId,
      seq: commit.seq,
      schema: commit.schema,
      summary: response.userFacingSummary,
    };
  }

  // Masih gagal setelah 1x re-prompt -> balik ke user, JANGAN retry tanpa batas.
  return { status: "validation_failed", errors: commit.errors, attemptedPatch: response.patchOps as JsonPatchOp[] };
}
