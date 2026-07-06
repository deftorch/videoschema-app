import { geminiFetch } from "./client";

/**
 * TTS native Gemini punya batas durasi output per panggilan (§5). Voiceover
 * panjang WAJIB di-chunk per segmen di sini (orchestrator), dan
 * `voiceovers[].duration` di VideoSchema dihitung ulang dari audio hasil
 * generate (bukan diperkirakan dari panjang teks) untuk sinkronisasi akurat.
 *
 * Dikontrol lewat gaya "sutradara": Audio Profile (voiceId dasar) + Scene
 * (konteks adegan) + Director's Notes (styleDirection bebas, mis. "bicara
 * lebih cepat dan bersemangat di kalimat terakhir").
 */

const MAX_CHARS_PER_TTS_CALL = 900; // batas aman konservatif, sesuaikan dari dokumentasi resmi

export type TtsSegmentInput = {
  text: string;
  voiceId: string;
  speakerLabel?: string; // untuk multi-speaker dalam satu panggilan
  styleDirection?: string; // "director's notes"
};

export type TtsResult = {
  audioBase64: string; // PCM/opus base64, tergantung mimeType
  mimeType: string;
  durationSeconds: number;
};

function chunkText(text: string, maxChars: number): string[] {
  if (text.length <= maxChars) return [text];
  const sentences = text.split(/(?<=[.!?])\s+/);
  const chunks: string[] = [];
  let current = "";
  for (const s of sentences) {
    if ((current + " " + s).trim().length > maxChars) {
      if (current) chunks.push(current.trim());
      current = s;
    } else {
      current = (current + " " + s).trim();
    }
  }
  if (current) chunks.push(current.trim());
  return chunks;
}

/** Estimasi kasar durasi dari ukuran payload audio — diganti probe metadata
 * audio riil di produksi (mis. via ffprobe) sebelum dipakai untuk sinkronisasi. */
function estimateDurationFromBase64(audioBase64: string, mimeType: string): number {
  const bytes = (audioBase64.length * 3) / 4;
  const bytesPerSecond = mimeType.includes("pcm") ? 24000 * 2 : 16000; // sangat kasar, ganti dengan probe riil
  return bytes / bytesPerSecond;
}

async function synthesizeSingleCall(params: {
  apiKey: string;
  modelId: string; // family: tts
  segments: TtsSegmentInput[];
  multiSpeaker: boolean;
  speakingRate?: number;
}): Promise<TtsResult> {
  const { apiKey, modelId, segments, multiSpeaker, speakingRate = 1.0 } = params;

  const directorNotes = segments
    .map((s) => (s.styleDirection ? `[${s.speakerLabel ?? s.voiceId}] Arahan: ${s.styleDirection}` : null))
    .filter(Boolean)
    .join("\n");

  const scriptText = segments
    .map((s) => (multiSpeaker && s.speakerLabel ? `${s.speakerLabel}: ${s.text}` : s.text))
    .join("\n");

  const speechConfig = multiSpeaker
    ? {
        multiSpeakerVoiceConfig: {
          speakerVoiceConfigs: [...new Map(segments.map((s) => [s.speakerLabel ?? s.voiceId, s])).values()].map(
            (s) => ({
              speaker: s.speakerLabel ?? s.voiceId,
              voiceConfig: { prebuiltVoiceConfig: { voiceName: s.voiceId } },
            })
          ),
        },
      }
    : {
        voiceConfig: { prebuiltVoiceConfig: { voiceName: segments[0]?.voiceId } },
      };

  const body = {
    contents: [
      {
        role: "user",
        parts: [{ text: directorNotes ? `${directorNotes}\n\n${scriptText}` : scriptText }],
      },
    ],
    generationConfig: {
      responseModalities: ["AUDIO"],
      speechConfig,
      speakingRate,
    },
  };

  const result = await geminiFetch<{
    candidates: Array<{ content: { parts: Array<{ inlineData?: { data: string; mimeType: string } }> } }>;
  }>(`/v1beta/${modelId}:generateContent`, apiKey, body);

  const inline = result.candidates?.[0]?.content?.parts?.find((p) => p.inlineData)?.inlineData;
  if (!inline) throw new Error("Gemini tidak mengembalikan audio untuk permintaan TTS ini.");

  return {
    audioBase64: inline.data,
    mimeType: inline.mimeType,
    durationSeconds: estimateDurationFromBase64(inline.data, inline.mimeType),
  };
}

/**
 * Entry point voiceover: chunk otomatis kalau teks kepanjangan untuk satu
 * panggilan TTS, lalu kembalikan array segmen audio + total durasi.
 */
export async function synthesizeVoiceover(params: {
  apiKey: string;
  modelId: string;
  voiceId: string;
  text: string;
  styleDirection?: string;
  speakingRate?: number;
}): Promise<{ segments: TtsResult[]; totalDurationSeconds: number }> {
  const chunks = chunkText(params.text, MAX_CHARS_PER_TTS_CALL);
  const segments: TtsResult[] = [];

  for (const chunk of chunks) {
    const result = await synthesizeSingleCall({
      apiKey: params.apiKey,
      modelId: params.modelId,
      multiSpeaker: false,
      speakingRate: params.speakingRate,
      segments: [{ text: chunk, voiceId: params.voiceId, styleDirection: params.styleDirection }],
    });
    segments.push(result);
  }

  return {
    segments,
    totalDurationSeconds: segments.reduce((sum, s) => sum + s.durationSeconds, 0),
  };
}

/** Multi-speaker dalam SATU panggilan (native Gemini TTS) — dipakai untuk
 * dialog pendek yang harus terdengar seperti percakapan asli, bukan
 * sambungan beberapa file audio mono-speaker. */
export async function synthesizeMultiSpeakerDialogue(params: {
  apiKey: string;
  modelId: string;
  segments: TtsSegmentInput[];
  speakingRate?: number;
}): Promise<TtsResult> {
  return synthesizeSingleCall({
    apiKey: params.apiKey,
    modelId: params.modelId,
    multiSpeaker: true,
    speakingRate: params.speakingRate,
    segments: params.segments,
  });
}
