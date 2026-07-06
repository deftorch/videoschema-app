import { geminiFetch } from "./client";

/**
 * Embedding multimodal (teks/gambar/video/audio -> satu ruang vektor) untuk
 * mencocokkan naskah dengan B-roll/stock footage secara semantik (persona B
 * — "Visionary", §2 & §4).
 */

export type EmbeddingTaskType =
  | "RETRIEVAL_QUERY"
  | "RETRIEVAL_DOCUMENT"
  | "SEMANTIC_SIMILARITY"
  | "CLASSIFICATION";

export async function embedText(params: {
  apiKey: string;
  modelId: string; // family: embedding
  text: string;
  taskType: EmbeddingTaskType;
  outputDimensionality?: number;
}): Promise<number[]> {
  const body = {
    content: { parts: [{ text: params.text }] },
    taskType: params.taskType,
    ...(params.outputDimensionality ? { outputDimensionality: params.outputDimensionality } : {}),
  };
  const result = await geminiFetch<{ embedding: { values: number[] } }>(
    `/v1beta/${params.modelId}:embedContent`,
    params.apiKey,
    body
  );
  return result.embedding.values;
}

/** Batch embedding — dipakai saat mengindeks banyak aset B-roll/stock sekali jalan. */
export async function embedTextBatch(params: {
  apiKey: string;
  modelId: string;
  texts: string[];
  taskType: EmbeddingTaskType;
  outputDimensionality?: number;
}): Promise<number[][]> {
  const body = {
    requests: params.texts.map((text) => ({
      model: params.modelId,
      content: { parts: [{ text }] },
      taskType: params.taskType,
      ...(params.outputDimensionality ? { outputDimensionality: params.outputDimensionality } : {}),
    })),
  };
  const result = await geminiFetch<{ embeddings: Array<{ values: number[] }> }>(
    `/v1beta/${params.modelId}:batchEmbedContents`,
    params.apiKey,
    body
  );
  return result.embeddings.map((e) => e.values);
}

/** Cosine similarity sederhana untuk ranking hasil retrieval aset. */
export function cosineSimilarity(a: number[], b: number[]): number {
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < a.length; i++) {
    const ai = a[i]!;
    const bi = b[i]!;
    dot += ai * bi;
    normA += ai * ai;
    normB += bi * bi;
  }
  return dot / (Math.sqrt(normA) * Math.sqrt(normB));
}
