import { db } from "../src/db/client";
import { modelFamilyOverrides } from "../src/db/schema";

/**
 * Jalankan: npx tsx scripts/seed.ts
 * (Opsional — resolveModelFamily() di lib/keyManagement/modelFamily.ts sudah
 * punya heuristik fallback by name kalau tabel ini kosong. Seed ini hanya
 * mempercepat & mempertegas untuk model yang namanya tidak jelas familinya.)
 */
async function main() {
  const overrides = [
    { modelIdPattern: "models/gemini-%-pro%", family: "reasoning_planner" },
    { modelIdPattern: "models/gemini-%-flash%", family: "fast_multimodal" },
    { modelIdPattern: "models/gemini-%-tts%", family: "tts" },
    { modelIdPattern: "models/text-embedding-%", family: "embedding" },
    { modelIdPattern: "models/gemini-embedding-%", family: "embedding" },
  ];

  for (const o of overrides) {
    await db
      .insert(modelFamilyOverrides)
      .values(o)
      .onConflictDoUpdate({ target: modelFamilyOverrides.modelIdPattern, set: { family: o.family } });
  }

  console.log(`Seed selesai: ${overrides.length} override family ditulis.`);
}

main().then(() => process.exit(0)).catch((err) => {
  console.error(err);
  process.exit(1);
});
