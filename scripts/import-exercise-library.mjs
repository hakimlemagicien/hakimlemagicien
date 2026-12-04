#!/usr/bin/env node
/**
 * Import the owner's curated exercise library (owner request 2026-12-04).
 *
 * Input: a manifest built from the owner's local folder «مكتبة-التمارين» (one entry per exercise, clips
 * already compressed to 720p H.264 without audio + a webp thumbnail per clip) and a media directory.
 *
 *   node scripts/import-exercise-library.mjs --env staging --manifest <manifest.json> --media <dir> [--apply] [--hide-others]
 *
 * Without --apply nothing is written (dry run). For each entry:
 *   * existing external_id → keep names/group, set the real video (+ thumbnail), merge place + extra tags;
 *   * new external_id      → insert the exercise, then upload its video;
 *   * clip role "female"   → exercises/<ID>/female/exercise.mp4 + metadata.media_variants.FEMALE.VIDEO.
 * --hide-others sets is_active = false on every exercise that is neither in the manifest nor already has a
 * real video (video_status = 'ready'). Nothing is deleted: client history keeps its exercise rows.
 */
import { createClient } from "@supabase/supabase-js";
import fs from "node:fs";
import path from "node:path";

const ENVS = {
  staging: { file: ".env.staging.local", ref: "dxerwrdpcflpnjvsnrjq" },
  production: { file: ".env.production.local", ref: "ufgrbpakuemamggwypdh" },
};
const BUCKET = "exercise-media";
const BODYWEIGHT = new Set(["NO_EQUIPMENT", "MAT"]);

function arg(name, fallback = null) {
  const i = process.argv.indexOf(`--${name}`);
  if (i === -1) return fallback;
  const next = process.argv[i + 1];
  return next && !next.startsWith("--") ? next : true;
}

function loadEnv(file) {
  const out = {};
  for (const line of fs.readFileSync(file, "utf8").split("\n")) {
    const m = line.match(/^([A-Z0-9_]+)=(.*)$/);
    if (m) out[m[1]] = m[2].replace(/^["']|["']$/g, "");
  }
  return out;
}

const envName = arg("env");
if (!ENVS[envName]) throw new Error("--env staging|production is required");
const manifestPath = arg("manifest");
const mediaDir = arg("media");
const apply = Boolean(arg("apply", false));
const hideOthers = Boolean(arg("hide-others", false));
if (!manifestPath || !mediaDir) throw new Error("--manifest and --media are required");

const env = loadEnv(ENVS[envName].file);
const url = env.SUPABASE_URL || env.VITE_SUPABASE_URL;
if (!url?.includes(ENVS[envName].ref)) {
  throw new Error(`${envName} must point at ${ENVS[envName].ref}; got ${url}`);
}
const supabase = createClient(url, env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } });
const manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
const now = () => new Date().toISOString();
const report = { env: envName, apply, created: [], updated: [], female: [], hidden: [], errors: [] };

async function must(promise, label) {
  const { data, error } = await promise;
  if (error) throw new Error(`${label}: ${error.message}`);
  return data;
}

async function upload(objectPath, file, contentType) {
  const body = fs.readFileSync(file);
  if (!apply) return body.length;
  await must(
    supabase.storage.from(BUCKET).upload(objectPath, body, { upsert: true, contentType, cacheControl: "3600" }),
    `upload ${objectPath}`,
  );
  return body.length;
}

const groups = await must(supabase.from("exercise_muscle_groups").select("id, code"), "muscle groups");
const groupId = Object.fromEntries(groups.map((g) => [g.code, g.id]));
const rows = [];
for (let from = 0; ; from += 1000) {
  const page = await must(
    supabase.from("exercises").select("id, external_id, slug, is_active, video_status, video_version, v2_metadata_status, location_compatibility, metadata").range(from, from + 999),
    "exercises",
  );
  rows.push(...page);
  if (page.length < 1000) break;
}
const byExternal = new Map(rows.map((r) => [r.external_id, r]));
console.log(`[${envName}] ${rows.length} exercises, manifest ${manifest.length} entries, apply=${apply}`);

const skipImport = Boolean(arg("skip-import", false));
for (const entry of skipImport ? [] : manifest) {
  const id = entry.external_id;
  try {
    let row = byExternal.get(id);
    const standard = entry.clips.find((c) => c.role === "standard");
    const female = entry.clips.find((c) => c.role === "female");
    const tags = {
      also_types: [...new Set([...(row?.metadata?.also_types ?? []), ...entry.also_types])].sort(),
      also_muscles: [...new Set([...(row?.metadata?.also_muscles ?? []), ...entry.also_muscles])].sort(),
    };
    const places = [...new Set([...(row?.location_compatibility ?? []), ...entry.places])].sort();

    if (!row) {
      const bodyweight = BODYWEIGHT.has(entry.equipment);
      const insert = {
        external_id: id,
        slug: entry.slug ?? `${id.toLowerCase()}`,
        name_ar: entry.name_ar,
        name_en: entry.name_en,
        muscle_group_id: groupId[entry.group],
        exercise_type: entry.exercise_type,
        equipment: entry.equipment,
        required_equipment: bodyweight ? [] : [entry.equipment],
        equipment_state: bodyweight ? "NO_EQUIPMENT" : "HAS_EQUIPMENT",
        is_bodyweight: bodyweight,
        difficulty: "beginner",
        location_compatibility: places,
        metadata: { ...tags, source: "owner_library_2026_12" },
        is_active: true,
      };
      if (!insert.muscle_group_id) throw new Error(`unknown group ${entry.group}`);
      if (apply) {
        row = await must(supabase.from("exercises").insert(insert).select("id, external_id, video_version, metadata, location_compatibility").single(), `insert ${id}`);
      } else {
        row = { id: null, external_id: id, video_version: 1, metadata: insert.metadata, location_compatibility: places };
      }
      report.created.push(`${id} ${entry.name_ar}`);
    }

    const update = { is_active: true, location_compatibility: places, metadata: { ...(row.metadata ?? {}), ...tags } };
    if (standard) {
      const objectPath = `exercises/${id}/exercise.mp4`;
      const size = await upload(objectPath, path.join(mediaDir, `${standard.clip}.mp4`), "video/mp4");
      const thumbPath = `exercises/${id}/thumbnail.webp`;
      await upload(thumbPath, path.join(mediaDir, `${standard.clip}.webp`), "image/webp");
      Object.assign(update, {
        video_status: "ready",
        video_path: objectPath,
        video_file_size: size,
        video_mime_type: "video/mp4",
        video_updated_at: now(),
        video_version: (row.video_version ?? 1) + 1,
        thumbnail_path: thumbPath,
      });
      update.metadata.owner_clip = standard.clip;
    }
    if (female) {
      const objectPath = `exercises/${id}/female/exercise.mp4`;
      await upload(objectPath, path.join(mediaDir, `${female.clip}.mp4`), "video/mp4");
      const prev = row.metadata?.media_variants?.FEMALE?.VIDEO ?? {};
      update.metadata.media_variants = {
        ...(row.metadata?.media_variants ?? {}),
        FEMALE: {
          ...(row.metadata?.media_variants?.FEMALE ?? {}),
          VIDEO: { path: objectPath, status: "READY", version: (prev.version ?? 0) + 1, media_type: "VIDEO", updated_at: now() },
        },
      };
      update.metadata.owner_female_clip = female.clip;
      report.female.push(`${id} ${female.clip}`);
    }
    if (apply) await must(supabase.from("exercises").update(update).eq("external_id", id), `update ${id}`);
    if (!report.created.at(-1)?.startsWith(id)) report.updated.push(`${id} ${entry.name_ar}`);
    process.stdout.write(".");
  } catch (err) {
    report.errors.push(`${id}: ${err.message}`);
    process.stdout.write("x");
  }
}
console.log();

if (hideOthers) {
  const keep = new Set(manifest.map((e) => e.external_id));
  const toHide = rows.filter((r) => r.is_active && !keep.has(r.external_id) && r.video_status !== "ready");
  for (const r of toHide) {
    if (apply) {
      // An APPROVED row must stay eligible (eligibility includes is_active), so a hidden exercise drops to
      // REVIEW_REQUIRED; the previous status is kept in metadata so it can be restored if re-activated.
      const patch = { is_active: false };
      if (r.v2_metadata_status === "APPROVED") {
        patch.v2_metadata_status = "REVIEW_REQUIRED";
        patch.metadata = { ...(r.metadata ?? {}), hidden_owner_library_2026_12: { previous_v2_status: "APPROVED" } };
      }
      const { error } = await supabase.from("exercises").update(patch).eq("id", r.id);
      if (error) { report.errors.push(`hide ${r.external_id}: ${error.message}`); continue; }
    }
    report.hidden.push(r.external_id);
  }
}

const out = `exercise-library-import-${envName}-${apply ? "apply" : "dry"}.json`;
fs.writeFileSync(path.join(path.dirname(manifestPath), out), JSON.stringify(report, null, 1));
console.log(`created ${report.created.length}, updated ${report.updated.length}, female ${report.female.length}, hidden ${report.hidden.length}, errors ${report.errors.length}`);
if (report.errors.length) console.log(report.errors.join("\n"));
