import {
  pgTable,
  uuid,
  text,
  timestamp,
  integer,
  boolean,
  jsonb,
  primaryKey,
  uniqueIndex,
  index,
} from "drizzle-orm/pg-core";

// ---------------------------------------------------------------------------
// Users (skeleton minimal — sesuaikan dengan auth provider yang dipakai)
// ---------------------------------------------------------------------------

export const users = pgTable("users", {
  id: uuid("id").primaryKey().defaultRandom(),
  email: text("email").notNull().unique(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

// ---------------------------------------------------------------------------
// Proyek video
// ---------------------------------------------------------------------------

export const videoProjects = pgTable("video_projects", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: uuid("user_id").notNull().references(() => users.id),
  persona: text("persona"), // A_raw_materials | B_visionary | C_blank_slate
  status: text("status").notNull().default("briefing"), // briefing|planning|detailing|editing|rendering|done
  /** Riwayat chat fase briefing (sebelum Master Plan dibuat). Array of
   * { role: 'user'|'ai', text, attachments? }. Disimpan sebagai jsonb —
   * cukup untuk skala hobby, tidak perlu tabel terpisah. */
  briefingHistory: jsonb("briefing_history").notNull().default([]),
  /** Aset (terutama video) yang di-upload user selama briefing sebagai
   * konteks. { fileUri, mimeType, kind, summary? } — fileUri mengarah ke
   * Gemini File API (sementara, ~48 jam, cukup untuk sesi briefing). */
  briefingAssets: jsonb("briefing_assets").notNull().default([]),
  /** Ringkasan brief terstruktur — diperbarui tiap giliran briefing oleh AI,
   * dipakai sebagai input Master Plan pipeline. */
  understoodBrief: jsonb("understood_brief"),
  /** Tahap 1 pipeline Master Plan — arah kreatif sebelum scene ditentukan. */
  creativeStrategy: jsonb("creative_strategy"),
  masterPlan: jsonb("master_plan"),
  /** Tahap 3 pipeline — hasil self-critique terhadap Master Plan. */
  planCritique: jsonb("plan_critique"),
  /** Cabang yang sedang aktif dilihat/diedit user (default = cabang 'main'). */
  activeBranchId: uuid("active_branch_id"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

// ---------------------------------------------------------------------------
// Versioning VideoSchema — BRANCHING (bukan linear).
//
// Setiap versi adalah node di sebuah pohon (DAG dengan satu parent):
// - root project punya 1 versi awal (parent_id = null, is_snapshot = true).
// - setiap patch yang commit membuat NODE BARU beranak dari versi aktif
//   cabang saat itu (bukan overwrite) -> undo = pindah pointer cabang ke
//   parent; redo = pindah ke salah satu child (butuh child_id kalau >1 anak,
//   yaitu ketika user pernah undo lalu mengedit ke arah berbeda).
// - snapshot periodik (schema_json terisi penuh) dibuat setiap
//   CHECKPOINT_INTERVAL=20 patch dari snapshot leluhur terdekat, supaya
//   rekonstruksi tidak perlu replay ratusan patch dari akar.
// ---------------------------------------------------------------------------

export const videoSchemaVersions = pgTable(
  "video_schema_versions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    projectId: uuid("project_id").notNull().references(() => videoProjects.id),
    parentId: uuid("parent_id"),
    /** Nomor urut GLOBAL per project (naik terus, TIDAK dipakai untuk urutan
     * linear time-travel — hanya untuk tampilan histori/debug). */
    seq: integer("seq").notNull(),
    /** Berapa patch sejak snapshot leluhur terdekat (di node ini sendiri). */
    patchesSinceSnapshot: integer("patches_since_snapshot").notNull().default(0),
    isSnapshot: boolean("is_snapshot").notNull().default(false),
    /** Terisi hanya kalau isSnapshot=true (materialized schema penuh). */
    schemaJson: jsonb("schema_json"),
    /** Terisi untuk semua node kecuali root (RFC 6902 ops relatif ke parent). */
    patchOps: jsonb("patch_ops"),
    source: text("source").notNull(), // ai_worker | ai_edit | user_ui | user_nl | system
    nlInstruction: text("nl_instruction"),
    validationStatus: text("validation_status").notNull().default("passed"), // pending|passed|rejected
    validationErrors: jsonb("validation_errors"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    createdBy: uuid("created_by").references(() => users.id),
  },
  (t) => ({
    projectSeqIdx: uniqueIndex("uq_versions_project_seq").on(t.projectId, t.seq),
    parentIdx: index("idx_versions_parent").on(t.parentId),
    projectIdx: index("idx_versions_project").on(t.projectId),
  })
);

/**
 * Cabang (branch) — pointer "head" yang bisa banyak per project.
 * Undo = head pindah ke parent versi saat ini. Redo = head pindah ke child.
 * Bikin cabang baru = fork dari versi manapun di histori (mis. user mau
 * bereksperimen dari titik 10 versi lalu tanpa kehilangan cabang utama).
 */
export const videoProjectBranches = pgTable(
  "video_project_branches",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    projectId: uuid("project_id").notNull().references(() => videoProjects.id),
    name: text("name").notNull().default("main"),
    headVersionId: uuid("head_version_id").notNull(),
    isDefault: boolean("is_default").notNull().default(false),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => ({
    projectNameIdx: uniqueIndex("uq_branches_project_name").on(t.projectId, t.name),
  })
);

export const videoElementLocks = pgTable(
  "video_element_locks",
  {
    projectId: uuid("project_id").notNull().references(() => videoProjects.id),
    elementArray: text("element_array").notNull(),
    elementId: text("element_id").notNull(),
    lockedBy: uuid("locked_by").notNull().references(() => users.id),
    lockedAt: timestamp("locked_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => ({
    pk: primaryKey({ columns: [t.projectId, t.elementArray, t.elementId] }),
  })
);

// ---------------------------------------------------------------------------
// BYOK — API key Gemini milik user, multi-akun + failover
// ---------------------------------------------------------------------------

export const userApiKeys = pgTable("user_api_keys", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: uuid("user_id").notNull().references(() => users.id),
  label: text("label").notNull(),
  encryptedKey: text("encrypted_key").notNull(), // AES-GCM, lihat lib/keyManagement/crypto.ts
  status: text("status").notNull().default("active"), // active | cooldown | revoked
  cooldownUntil: timestamp("cooldown_until", { withTimezone: true }),
  lastUsedAt: timestamp("last_used_at", { withTimezone: true }),
  consecutiveErrors: integer("consecutive_errors").notNull().default(0),
  addedAt: timestamp("added_at", { withTimezone: true }).notNull().defaultNow(),
});

// ---------------------------------------------------------------------------
// Cache daftar model Gemini (ListModels) + preferensi & override family
// ---------------------------------------------------------------------------

export const geminiModelsCache = pgTable("gemini_models_cache", {
  modelId: text("model_id").primaryKey(), // mis. "models/gemini-3.1-flash"
  displayName: text("display_name"),
  supportedGenerationMethods: jsonb("supported_generation_methods"),
  inputTokenLimit: integer("input_token_limit"),
  outputTokenLimit: integer("output_token_limit"),
  raw: jsonb("raw"),
  fetchedAt: timestamp("fetched_at", { withTimezone: true }).notNull().defaultNow(),
});

export const modelFamilyOverrides = pgTable("model_family_overrides", {
  modelIdPattern: text("model_id_pattern").primaryKey(), // mis. 'gemini-3.1-pro-%'
  family: text("family").notNull(), // reasoning_planner | fast_multimodal | tts | embedding | generic
});

export const userModelPreferences = pgTable(
  "user_model_preferences",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id").notNull().references(() => users.id),
    taskType: text("task_type").notNull(), // reasoning_planner | fast_multimodal | tts | embedding
    modelId: text("model_id").notNull(),
    config: jsonb("config").notNull().default({}),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => ({
    userTaskIdx: uniqueIndex("uq_prefs_user_task").on(t.userId, t.taskType),
  })
);
