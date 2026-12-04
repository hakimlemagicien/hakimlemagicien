import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import {
  EXERCISE_THUMBNAIL_MAX_BYTES,
  EXERCISE_VIDEO_MAX_BYTES,
  canonicalPathForAsset,
  isCanonicalExerciseMediaPath,
  replaceConfirmCopy,
  thumbnailStatusFromPath,
  validateExerciseMediaFile,
  videoStatusLabel,
  videoSizeGuidance,
  mediaDraftPath,
} from "./admin-exercise-media-contract";
import { resolveAdminExerciseListThumbSrc } from "./admin-exercise-media";

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message);
}

const mp4 = { name: "clip.mp4", type: "video/mp4", size: 1024 } as File;
const empty = { name: "clip.mp4", type: "video/mp4", size: 0 } as File;
const hugeVideo = { name: "clip.mp4", type: "video/mp4", size: EXERCISE_VIDEO_MAX_BYTES + 1 } as File;
const webm = { name: "clip.webm", type: "video/webm", size: 1024 } as File;
const png = { name: "shot.png", type: "image/png", size: 2048 } as File;
const gif = { name: "shot.gif", type: "image/gif", size: 2048 } as File;
const hugeImg = { name: "shot.png", type: "image/png", size: EXERCISE_THUMBNAIL_MAX_BYTES + 1 } as File;

assert(validateExerciseMediaFile(mp4, "exercise_video") === null, "T1 valid mp4");
assert(validateExerciseMediaFile(mp4, "instructions_video") === null, "T8 instructions same video rules");
assert(validateExerciseMediaFile(png, "thumbnail") === null, "T9 valid png");
assert(validateExerciseMediaFile(empty, "exercise_video")?.code === "empty_file", "empty rejected");
assert(validateExerciseMediaFile(hugeVideo, "exercise_video") === null, "T17 video size is advisory, not a hard block");
assert(validateExerciseMediaFile(hugeImg, "thumbnail")?.code === "too_large", "T17 oversized image");
assert(validateExerciseMediaFile(webm, "exercise_video")?.code === "invalid_type", "T15 invalid video");
assert(validateExerciseMediaFile(gif, "thumbnail")?.code === "invalid_type", "T16 invalid image");

assert(canonicalPathForAsset("CH-001", "exercise_video") === "exercises/CH-001/exercise.mp4", "T5 path from id");
assert(canonicalPathForAsset("ch-001", "exercise_video") === "exercises/CH-001/exercise.mp4", "id normalized");
assert(canonicalPathForAsset("CH-001", "instructions_video") === "exercises/CH-001/instructions.mp4", "instructions path");
assert(canonicalPathForAsset("CH-001", "thumbnail") === "exercises/CH-001/thumbnail.webp", "thumb path");
assert(isCanonicalExerciseMediaPath("CH-001", "exercises/CH-001/exercise.mp4", "exercise_video"), "canonical ok");
assert(!isCanonicalExerciseMediaPath("CH-001", "exercises/OTHER/exercise.mp4", "exercise_video"), "T14 no arbitrary path");
assert(!isCanonicalExerciseMediaPath("CH-001", "../secret.mp4", "exercise_video"), "no traversal");

assert(replaceConfirmCopy("CH-001", "exercise_video").body.includes("CH-001"), "confirm keeps id");
assert(replaceConfirmCopy("CH-001", "exercise_video").body.includes("نفس التمرين"), "confirm keeps identity");
assert(videoStatusLabel("ready") === "جاهز", "arabic ready");
assert(thumbnailStatusFromPath(null) === "missing", "T12 missing thumb");
assert(thumbnailStatusFromPath("exercises/CH-001/thumbnail.webp") === "ready", "thumb ready from path");
assert(videoSizeGuidance(6.4 * 1024 * 1024).tone === "optimized", "T26 6.4MB optimized");
assert(videoSizeGuidance(10 * 1024 * 1024).tone === "warning", "T26 10MB warning");
assert(videoSizeGuidance(20 * 1024 * 1024).tone === "high", "T26 20MB high warning");
assert(mediaDraftPath("SH-005", "revision-1", "exercise_video") === "exercises/SH-005/versions/revision-1/exercise_video.mp4", "versioned draft path");
assert(mediaDraftPath("SH-005", "revision-2", "exercise_video", "mp4", "FEMALE") === "exercises/SH-005/female/versions/revision-2/exercise_video.mp4", "female draft path is isolated");
assert(mediaDraftPath("SH-005", "revision-3", "mistake_01", "webp", "FEMALE").includes("/female/versions/"), "female mistake media is isolated");

assert(
  resolveAdminExerciseListThumbSrc({
    externalId: "CH-001",
    thumbnailPath: null,
    signedUrls: {},
    storageFetchDone: true,
  }) === null,
  "T11 no bundled stage still once the temporary packs are removed",
);
assert(
  resolveAdminExerciseListThumbSrc({
    externalId: "CH-001",
    thumbnailPath: "exercises/CH-001/thumbnail.webp",
    signedUrls: { "exercises/CH-001/thumbnail.webp": "https://signed.example/thumb.webp" },
    storageFetchDone: true,
  }) === "https://signed.example/thumb.webp",
  "storage override wins over stage still",
);
assert(
  resolveAdminExerciseListThumbSrc({
    externalId: "CH-001",
    thumbnailPath: "exercises/CH-001/thumbnail.webp",
    signedUrls: {},
    storageFetchDone: false,
  }) === null,
  "wait for signed url before fallback",
);
assert(
  resolveAdminExerciseListThumbSrc({
    externalId: "BI-001",
    thumbnailPath: null,
    signedUrls: {},
    storageFetchDone: true,
  }) === null,
  "no bundled Core 100 list thumb once the temporary packs are removed",
);
assert(
  resolveAdminExerciseListThumbSrc({
    externalId: "MO-001",
    thumbnailPath: null,
    signedUrls: {},
    storageFetchDone: true,
  }) === null,
  "non-Core-100 without storage thumb stays empty until asset created",
);

const manager = [
  "src/components/admin/libraries/ExerciseLibraryManager.tsx",
  "src/components/admin/libraries/exercise-library/ExerciseDetailSheet.tsx",
  "src/components/admin/libraries/exercise-library/ExerciseAddWizard.tsx",
  "src/components/admin/libraries/exercise-library/AdvancedFields.tsx",
  "src/components/admin/libraries/exercise-library/FilterSheet.tsx",
].map((file) => readFileSync(resolve(process.cwd(), file), "utf8")).join("\n");
// Exercise library redesign (owner request 2026-12-01): photo grid / list, gender toggle, filter sheet.
assert(manager.includes("resolvePreferredExerciseStillThumb"), "T11 list thumbnail resolver (gender-aware still)");
assert(manager.includes("ExerciseMedia"), "detail preview plays the real videos");
assert(manager.includes("ExerciseMediaPanel"), "media panel");
assert(manager.includes("cc-xl-card"), "T21 photo card");
assert(manager.includes("cc-xl-row"), "compact list row");
assert(manager.includes("ExerciseDetailSheet"), "exercise opens as a dedicated sheet");
assert(manager.includes("خروج بدون حفظ"), "closing the exercise sheet keeps the unsaved-change guard");
assert(!manager.includes("htmlFor=\"video_path\""), "T22 no manual video path field");
assert(manager.includes("بحث التمارين"), "T18 search preserved");
assert(manager.includes("\"muscles\"") && manager.includes("\"difficulties\"") && manager.includes("\"equipment\""), "T19 filters preserved");
assert(manager.includes("عرض المزيد"), "T20 long results load progressively");
assert(manager.includes("مستخدم في برامج"), "filter: used in published programs");
assert(manager.includes("\"female\"") && manager.includes("نساء"), "female (women) toggle");
assert(manager.includes("رجال"), "standard (men) toggle");
assert(manager.includes("suggestAdminExerciseExternalId"), "new exercise id is server-suggested");

const panel = readFileSync(resolve(process.cwd(), "src/components/admin/libraries/ExerciseMediaPanel.tsx"), "utf8");
assert(panel.includes("نشر المسودة"), "explicit publish");
assert(panel.includes("استعادة السابق"), "previous version restore");
assert(panel.includes("معاينة داخل التطبيق"), "customer preview");
assert(panel.includes("AdminClientExercisePreview"), "preview reuses the client exercise screen");
assert(panel.includes("إطار عرض العميل: 1:1 مربع"), "admin video editor documents the square client frame");
assert(panel.includes("1080×1080"), "square upload guidance is explicit");
assert(panel.includes('mediaVariant === "FEMALE"'), "media editor isolates female media");
assert(panel.includes('mediaVariant === "STANDARD" && exerciseHasRealMotionVideo'), "female media never inherits the standard bundled-video fallback");
assert(!panel.includes('${mediaVariant === "FEMALE" ? "female/" : ""}video/exercise.mp4'), "female video availability is driven only by female variant metadata");
assert(panel.includes("الغلاف التلقائي من الفيديو"), "real video becomes the automatic thumbnail preview");
assert(panel.includes("صور «تجنب هذه الأخطاء»"), "mistake images are editable in the editor");
assert(panel.includes('asset: "mistake_01"'), "mistake 01 upload is wired");
assert(panel.includes('asset: "mistake_02"'), "mistake 02 upload is wired");
assert(panel.includes("الصورة الحالية من حزمة التطبيق"), "bundled A/B/C images are not reported as missing");
assert(!panel.includes("autoPlay"), "T22 no autoplay");

const clientPreview = readFileSync(resolve(process.cwd(), "src/components/admin/programs/AdminClientExercisePreview.tsx"), "utf8");
assert(clientPreview.includes("aspect-square"), "client preview keeps the runtime 1:1 media frame");
assert(clientPreview.includes("ExerciseStageGuide"), "client preview includes the real movement guide");
assert(clientPreview.includes("mediaOverride?.videoUrl"), "draft video is rendered in the client preview");
assert(clientPreview.includes("mediaOverride?.thumbnailUrl"), "draft thumbnail is rendered in the client preview");
assert(clientPreview.includes("mediaOverride?.thumbnailVideoUrl"), "real video supplies a safe automatic preview frame");
assert(clientPreview.includes("mediaOverride.mistakeImageUrls"), "draft mistake images are rendered in the client preview");
assert(clientPreview.includes("z-[220]"), "client preview stays above the mobile admin editor");

const managerApi = readFileSync(resolve(process.cwd(), "src/lib/admin/admin-exercise-media-manager.ts"), "utf8");
assert(managerApi.includes("mediaDraftPath"), "uploads use immutable version path");
assert(managerApi.includes("admin_stage_exercise_media"), "upload only stages draft");
assert(managerApi.includes("admin_publish_exercise_media"), "publish is explicit");
assert(managerApi.includes("projectedLaunchVideoUsage"), "500MB accounting projection");
assert(managerApi.includes("admin_stage_exercise_media_v2"), "variant-aware staging RPC");
assert(managerApi.includes("admin_publish_exercise_media_v2"), "variant-aware publishing RPC");

const catalogSql = readFileSync(resolve(process.cwd(), "supabase/migrations/20260922130000_admin_exercise_catalog_gender_template_and_id.sql"), "utf8");
assert(catalogSql.includes("template_id"), "published template filtering is server enforced");
assert(catalogSql.includes("media_variant"), "gender media variant filtering is server enforced");
assert(catalogSql.includes("admin_suggest_exercise_external_id"), "server suggests collision-aware external id");
assert(catalogSql.includes("exercise_media_versions_one_draft_idx"), "draft uniqueness is per exercise and variant");
assert(catalogSql.includes("exercise_id, media_variant"), "male/female version histories are isolated");
assert(catalogSql.includes("_exercise_media_admin_allowed"), "new RPCs remain admin/staff permission guarded");
assert(!catalogSql.includes("GRANT EXECUTE ON FUNCTION public.admin_suggest_exercise_external_id(UUID) TO anon"), "anonymous id suggestion denied");

const completeMediaSql = readFileSync(resolve(process.cwd(), "supabase/migrations/20260922173000_exercise_media_complete_square_v1.sql"), "utf8");
assert(completeMediaSql.includes("mistake_01"), "mistake media is accepted by the secure staging RPC");
assert(completeMediaSql.includes("MISTAKE_IMAGES"), "female mistake media is persisted independently");
assert(completeMediaSql.includes("'video_path',p.display_video_path"), "catalog returns the real video for automatic thumbnails");
assert(!completeMediaSql.includes("TO anon"), "new media mutations are not granted to anonymous users");

const styles = ["src/styles.css", "src/styles-app.css", "src/styles-admin.css"].map((f) => readFileSync(resolve(process.cwd(), f), "utf8")).join("\n");
assert(styles.includes(".cc-dialog-scrim") && styles.includes("z-index: 240"), "publish confirmation is above the mobile editor");
assert(styles.includes(".cc-media-card__preview") && styles.includes("aspect-ratio: 1 / 1"), "admin media previews are square");

const managerSql = readFileSync(resolve(process.cwd(), "supabase/migrations/20260921120000_admin_exercise_media_manager_v1.sql"), "utf8");
assert(managerSql.includes("exercise_media_versions"), "version table exists");
assert(managerSql.includes("state='previous'"), "previous version retained");
assert(managerSql.includes("FOR UPDATE"), "publish is transaction locked");
assert(managerSql.includes("storage.objects"), "publish validates uploaded assets");
assert(managerSql.includes("EXERCISE_MEDIA_PUBLISHED"), "publish audit");
assert(!managerSql.includes("UPDATE public.program_template_exercises"), "templates unchanged");
assert(!managerSql.includes("UPDATE public.client_program_exercises"), "client snapshots unchanged");

const sql = readFileSync(resolve(process.cwd(), "supabase/migrations/20260901040000_admin_exercise_media_replace.sql"), "utf8");
assert(sql.includes("external_id = v_existing.external_id"), "T5/T6 identity guard");
assert(sql.includes("name_ar = v_existing.name_ar"), "T6 name unchanged");
assert(!sql.includes("client_program"), "T25 no assignment rewrite");
assert(sql.includes("EXERCISE_VIDEO_REPLACED"), "audit video");
assert(sql.includes("EXERCISE_THUMBNAIL_REPLACED"), "audit thumb");
assert(sql.includes("video_status = 'ready'"), "T3 ready after video");
assert(!sql.includes("strategy_matrix"), "T23 matrix untouched");

const mediaTs = readFileSync(resolve(process.cwd(), "src/lib/platform/exercise-media.ts"), "utf8");
assert(mediaTs.includes("buildRealThumbnailPath"), "thumb contract");

const a8 = readFileSync(resolve(process.cwd(), "src/lib/admin/admin-a8.test.ts"), "utf8");
assert(a8.includes("detectExerciseSensitiveChanges"), "T23 a8 still matrix/library safety");

console.log("admin-exercise-media.test.ts: all assertions passed");
