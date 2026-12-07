import { AnimatePresence } from "framer-motion";
import {
  EyeOff,
  FileText,
  ImagePlus,
  Images,
  Megaphone,
  Plus,
  RefreshCw,
  Settings2,
  Sparkles,
  Trash2,
  Video,
  X,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AdminErrorState } from "@/components/admin/AdminPage";
import { useCanAdmin } from "@/components/admin/StaffPermissionsContext";
import { LibrarySheet } from "@/components/admin/libraries/exercise-library/LibrarySheet";
import { ContentLibraryManager } from "@/components/admin/libraries/ContentLibraryManager";
import {
  deleteAdminDiscoverContent,
  emptyContentDraft,
  getAdminDiscoverContent,
  getContentGallery,
  listAdminDiscoverContent,
  saveAdminDiscoverContent,
  setAdminDiscoverContentStatus,
  setContentGallery,
  uploadContentCoverImage,
  type AdminContentDetail,
  type AdminContentListItem,
} from "@/lib/admin/admin-content-api";
import { QUIZ_GOALS } from "@/lib/admin/admin-templates-review";
import { translateLibraryError } from "@/lib/admin/admin-libraries";
import {
  parseDiscoverAudience,
  parseDiscoverGoals,
  type DiscoverAudience,
} from "@/lib/platform/discover-audience";

/**
 * Content studio — phone-first, "like posting on Instagram" (owner request 2026-12-07):
 * a 3-column grid of posts, and a composer: pick the kind (photos / article / video / promotion), add the
 * pictures, write the text, choose who sees it (everyone / men / women) and which goals (all or some),
 * then publish or keep as draft. The full editor stays one tap away for advanced fields.
 */

type PostKind = "photos" | "article" | "video" | "promo";

const KINDS: Array<{
  id: PostKind;
  type: string;
  label: string;
  hint: string;
  Icon: typeof Images;
}> = [
  {
    id: "photos",
    type: "daily_tip",
    label: "صور",
    hint: "صورة أو عدة صور مع نص قصير",
    Icon: Images,
  },
  { id: "article", type: "article", label: "مقال", hint: "نص أطول مع صورة غلاف", Icon: FileText },
  { id: "video", type: "video", label: "فيديو", hint: "رابط فيديو مع صورة غلاف", Icon: Video },
  {
    id: "promo",
    type: "promotional",
    label: "إعلان",
    hint: "عرض أو إعلان ترويجي",
    Icon: Megaphone,
  },
];

function kindOf(contentType: string): PostKind {
  if (contentType === "video") return "video";
  if (contentType === "promotional") return "promo";
  if (contentType === "article" || contentType === "recipe" || contentType === "success_story")
    return "article";
  return "photos";
}

const AUDIENCES: Array<{ id: DiscoverAudience; label: string }> = [
  { id: "all", label: "الجميع" },
  { id: "male", label: "الرجال فقط" },
  { id: "female", label: "النساء فقط" },
];

/** Goals offered for an audience (quiz goals; a goal shared by both genders appears once). */
export function goalOptions(audience: DiscoverAudience): Array<{ id: string; label: string }> {
  const list = QUIZ_GOALS.filter((g) => audience === "all" || g.gender === audience);
  const seen = new Map<string, string>();
  for (const g of list) if (!seen.has(g.goalId)) seen.set(g.goalId, g.label);
  return [...seen].map(([id, label]) => ({ id, label }));
}

type Filter = "all" | "published" | "draft" | "hidden";

const STATUS_LABEL: Record<string, string> = {
  published: "منشور",
  scheduled: "مجدول",
  draft: "مسودة",
  unpublished: "مخفي",
  archived: "مؤرشف",
};

export function ContentStudio() {
  const [rows, setRows] = useState<AdminContentListItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState<Filter>("all");
  const [editing, setEditing] = useState<AdminContentDetail | null>(null);
  const [advanced, setAdvanced] = useState(false);
  const canEdit = useCanAdmin("content.manage");

  const load = useCallback(() => {
    setLoading(true);
    setError(null);
    return listAdminDiscoverContent({ offset: 0, limit: 100 })
      .then((result) => setRows(result.rows))
      .catch((err) => setError(translateLibraryError(err)))
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const visible = useMemo(
    () =>
      rows.filter((r) => {
        if (filter === "published") return r.status === "published" || r.status === "scheduled";
        if (filter === "draft") return r.status === "draft";
        if (filter === "hidden") return r.status === "unpublished" || r.status === "archived";
        return r.status !== "archived";
      }),
    [rows, filter],
  );

  const openExisting = async (id: string) => {
    try {
      setEditing(await getAdminDiscoverContent(id));
    } catch (err) {
      setError(translateLibraryError(err));
    }
  };

  if (advanced) {
    return (
      <div dir="rtl" style={{ gridColumn: "1 / -1" }}>
        <button
          type="button"
          className="cc-xl-chip"
          style={{ marginBottom: 10 }}
          onClick={() => {
            setAdvanced(false);
            void load();
          }}
        >
          ← الرجوع إلى المنشورات
        </button>
        <ContentLibraryManager />
      </div>
    );
  }

  return (
    <div dir="rtl" className="cc-xl cc-cs" style={{ gridColumn: "1 / -1" }}>
      <header className="cc-ml__head">
        <div>
          <h1>المحتوى</h1>
          <p>انشر صوراً ومقالات وفيديوهات وإعلانات، واختر من يراها.</p>
        </div>
        <div className="cc-ml__head-actions">
          <button
            type="button"
            className="cc-ml__icon"
            aria-label="تحديث"
            onClick={() => void load()}
          >
            <RefreshCw aria-hidden />
          </button>
          {canEdit ? (
            <button
              type="button"
              className="cc-ml__icon"
              aria-label="المحرر المتقدم"
              onClick={() => setAdvanced(true)}
            >
              <Settings2 aria-hidden />
            </button>
          ) : null}
        </div>
      </header>

      {canEdit ? (
        <button
          type="button"
          className="cc-cs-new"
          onClick={() => setEditing(emptyContentDraft({ type: "daily_tip" }))}
        >
          <span>
            <Plus aria-hidden />
          </span>
          <b>منشور جديد</b>
          <small>صور · مقال · فيديو · إعلان</small>
        </button>
      ) : null}

      <div className="cc-xl-seg" style={{ marginBottom: 12 }}>
        {(
          [
            ["all", "الكل"],
            ["published", "منشور"],
            ["draft", "مسودات"],
            ["hidden", "مخفي"],
          ] as Array<[Filter, string]>
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            className={filter === id ? "is-on" : undefined}
            onClick={() => setFilter(id)}
          >
            {label}
          </button>
        ))}
      </div>

      {error ? <AdminErrorState message={error} onRetry={() => void load()} /> : null}

      {loading ? (
        <div className="cc-cs-grid">
          {Array.from({ length: 9 }, (_, i) => (
            <span key={i} className="cc-cs-tile cc-xl-card--skeleton" />
          ))}
        </div>
      ) : visible.length === 0 ? (
        <div className="cc-xl-empty">
          <b>لا توجد منشورات هنا</b>
          <p>ابدأ بمنشور جديد من الأعلى.</p>
        </div>
      ) : (
        <div className="cc-cs-grid">
          {visible.map((r) => {
            const audience = parseDiscoverAudience(r.type_payload?.audience) ?? "all";
            const goals = parseDiscoverGoals(r.type_payload?.goals);
            const kind = KINDS.find((k) => k.id === kindOf(r.content_type))!;
            return (
              <button
                key={r.id}
                type="button"
                className="cc-cs-tile"
                onClick={() => void openExisting(r.id)}
              >
                {r.cover_image_path ? (
                  <img src={r.cover_image_path} alt="" loading="lazy" decoding="async" />
                ) : (
                  <span className="cc-cs-tile__text">{r.title}</span>
                )}
                <span className="cc-cs-tile__kind" aria-label={kind.label}>
                  <kind.Icon aria-hidden />
                </span>
                <span className="cc-cs-tile__meta">
                  {r.status !== "published" ? <em>{STATUS_LABEL[r.status] ?? r.status}</em> : null}
                  <i data-audience={audience}>
                    {audience === "male" ? "رجال" : audience === "female" ? "نساء" : "الجميع"}
                    {goals.length ? ` · ${goals.length} أهداف` : ""}
                  </i>
                </span>
              </button>
            );
          })}
        </div>
      )}

      <AnimatePresence>
        {editing ? (
          <Composer
            key={editing.id || "new"}
            initial={editing}
            canEdit={canEdit}
            onClose={() => setEditing(null)}
            onSaved={() => {
              setEditing(null);
              void load();
            }}
          />
        ) : null}
      </AnimatePresence>
    </div>
  );
}

function Composer({
  initial,
  canEdit,
  onClose,
  onSaved,
}: {
  initial: AdminContentDetail;
  canEdit: boolean;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [draft, setDraft] = useState<AdminContentDetail>(initial);
  const [kind, setKind] = useState<PostKind>(kindOf(initial.content_type));
  const [busy, setBusy] = useState<null | "upload" | "save">(null);
  const [err, setErr] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const isNew = !initial.id;

  const images = getContentGallery(draft);
  const audience = parseDiscoverAudience(draft.type_payload.audience) ?? "all";
  const goals = parseDiscoverGoals(draft.type_payload.goals);
  const options = goalOptions(audience);
  const text = kind === "article" ? draft.body : draft.short_description;

  const patchPayload = (patch: Record<string, unknown>) =>
    setDraft((d) => ({ ...d, type_payload: { ...d.type_payload, ...patch } }));

  const setAudience = (next: DiscoverAudience) => {
    const allowed = new Set(goalOptions(next).map((g) => g.id));
    patchPayload({ audience: next, goals: goals.filter((g) => allowed.has(g)) });
  };
  const toggleGoal = (id: string) =>
    patchPayload({ goals: goals.includes(id) ? goals.filter((g) => g !== id) : [...goals, id] });

  const addImages = async (files: FileList | null) => {
    if (!files?.length) return;
    setBusy("upload");
    setErr(null);
    try {
      const urls: string[] = [];
      for (const file of [...files].slice(0, 10 - images.length)) {
        urls.push(await uploadContentCoverImage({ file, contentId: draft.id || null }));
      }
      setDraft((d) => setContentGallery(d, [...getContentGallery(d), ...urls]));
    } catch (e) {
      setErr(e instanceof Error ? e.message : translateLibraryError(e));
    } finally {
      setBusy(null);
    }
  };
  const removeImage = (url: string) =>
    setDraft((d) =>
      setContentGallery(
        d,
        getContentGallery(d).filter((u) => u !== url),
      ),
    );

  const save = async (status: "published" | "draft") => {
    setErr(null);
    const title = draft.title.trim();
    if (!title) return setErr("اكتب عنواناً للمنشور.");
    if (kind !== "article" && kind !== "video" && images.length === 0)
      return setErr("أضف صورة واحدة على الأقل.");
    if (kind === "video" && !draft.video_source?.trim()) return setErr("ضع رابط الفيديو.");
    const body = kind === "article" ? draft.body : draft.short_description;
    const summary = (draft.short_description || body || title).trim().slice(0, 180);
    const words = body.trim().split(/\s+/).filter(Boolean).length;
    setBusy("save");
    try {
      await saveAdminDiscoverContent(
        {
          id: draft.id || null,
          title,
          slug: draft.slug || `post-${Date.now().toString(36)}`,
          content_type: KINDS.find((k) => k.id === kind)!.type,
          status,
          short_description: summary,
          body: kind === "article" ? draft.body : draft.short_description,
          category_id: draft.category_id,
          cover_image_path: draft.cover_image_path,
          author_name: draft.author_name || "Coach Hakim",
          publish_at:
            status === "published"
              ? (draft.publish_at ?? new Date().toISOString())
              : draft.publish_at,
          featured: draft.featured,
          access_level: draft.access_level || "free",
          reading_time_minutes:
            kind === "article" ? Math.max(1, Math.round(words / 200)) : draft.reading_time_minutes,
          video_duration_seconds: draft.video_duration_seconds,
          video_source: kind === "video" ? draft.video_source : null,
          tags: draft.tags,
          sort_priority: draft.sort_priority,
          type_payload: { ...draft.type_payload, audience, goals },
        },
        draft.id ? draft.updated_at : null,
      );
      onSaved();
    } catch (e) {
      setErr(translateLibraryError(e));
    } finally {
      setBusy(null);
    }
  };

  const hide = async () => {
    setBusy("save");
    try {
      await setAdminDiscoverContentStatus(draft.id, "unpublished");
      onSaved();
    } catch (e) {
      setErr(translateLibraryError(e));
    } finally {
      setBusy(null);
    }
  };
  const remove = async () => {
    setBusy("save");
    try {
      await deleteAdminDiscoverContent(draft.id);
      onSaved();
    } catch (e) {
      setErr(translateLibraryError(e));
    } finally {
      setBusy(null);
    }
  };

  const footer = canEdit ? (
    <div className="cc-xl-foot-row">
      <button
        type="button"
        className="cc-btn cc-btn--ghost"
        disabled={busy !== null}
        onClick={() => void save("draft")}
      >
        حفظ كمسودة
      </button>
      <button
        type="button"
        className="cc-btn cc-btn--primary"
        disabled={busy !== null}
        onClick={() => void save("published")}
      >
        {busy === "save"
          ? "جارٍ النشر…"
          : isNew || draft.status !== "published"
            ? "نشر الآن"
            : "حفظ التعديلات"}
      </button>
    </div>
  ) : undefined;

  return (
    <LibrarySheet
      label="منشور"
      title={isNew ? "منشور جديد" : "تعديل المنشور"}
      subtitle={isNew ? undefined : STATUS_LABEL[draft.status]}
      onClose={onClose}
      footer={footer}
    >
      <section>
        <h3 className="cc-xl-label">نوع المنشور</h3>
        <div className="cc-cs-kinds">
          {KINDS.map((k) => (
            <button
              key={k.id}
              type="button"
              className={kind === k.id ? "is-on" : undefined}
              aria-pressed={kind === k.id}
              onClick={() => setKind(k.id)}
            >
              <k.Icon aria-hidden />
              <b>{k.label}</b>
              <small>{k.hint}</small>
            </button>
          ))}
        </div>
      </section>

      <section>
        <h3 className="cc-xl-label">
          {kind === "photos" ? "الصور (الأولى هي الغلاف)" : "صورة الغلاف"}
        </h3>
        <div className="cc-cs-media">
          {images.map((url, i) => (
            <span key={url} className="cc-cs-media__item">
              <img src={url} alt="" />
              {i === 0 ? <em>الغلاف</em> : null}
              <button type="button" aria-label="إزالة الصورة" onClick={() => removeImage(url)}>
                <X aria-hidden />
              </button>
            </span>
          ))}
          {(kind === "photos" ? images.length < 10 : images.length < 1) ? (
            <button
              type="button"
              className="cc-cs-media__add"
              disabled={busy !== null}
              onClick={() => fileRef.current?.click()}
            >
              <ImagePlus aria-hidden />
              <small>{busy === "upload" ? "جارٍ الرفع…" : "إضافة"}</small>
            </button>
          ) : null}
          <input
            ref={fileRef}
            type="file"
            accept="image/jpeg,image/png,image/webp"
            multiple={kind === "photos"}
            hidden
            onChange={(e) => {
              void addImages(e.target.files);
              e.currentTarget.value = "";
            }}
          />
        </div>
        <p className="cc-xl-hint">المقاس الأفضل 4:5 (1080×1350) — مثل منشورات إنستغرام.</p>
      </section>

      {kind === "video" ? (
        <label className="cc-cs-field">
          <span>رابط الفيديو</span>
          <input
            dir="ltr"
            value={draft.video_source ?? ""}
            placeholder="https://youtube.com/... أو https://instagram.com/..."
            onChange={(e) => setDraft((d) => ({ ...d, video_source: e.target.value }))}
          />
        </label>
      ) : null}

      <label className="cc-cs-field">
        <span>العنوان</span>
        <input
          value={draft.title}
          maxLength={120}
          placeholder="عنوان قصير وواضح"
          onChange={(e) => setDraft((d) => ({ ...d, title: e.target.value }))}
        />
      </label>

      <label className="cc-cs-field">
        <span>{kind === "article" ? "نص المقال" : "النص"}</span>
        <textarea
          rows={kind === "article" ? 10 : 4}
          value={text}
          placeholder={
            kind === "article" ? "اكتب المقال هنا…" : "اكتب وصفاً قصيراً كما في إنستغرام…"
          }
          onChange={(e) =>
            setDraft((d) =>
              kind === "article"
                ? { ...d, body: e.target.value }
                : { ...d, short_description: e.target.value },
            )
          }
        />
      </label>

      <section>
        <h3 className="cc-xl-label">من يشاهد هذا المنشور؟</h3>
        <div className="cc-xl-seg">
          {AUDIENCES.map((a) => (
            <button
              key={a.id}
              type="button"
              className={audience === a.id ? "is-on" : undefined}
              onClick={() => setAudience(a.id)}
            >
              {a.label}
            </button>
          ))}
        </div>
      </section>

      <section>
        <h3 className="cc-xl-label">لأي هدف؟</h3>
        <div className="cc-xl-chips">
          <button
            type="button"
            className={`cc-xl-chip${goals.length === 0 ? " is-on" : ""}`}
            onClick={() => patchPayload({ goals: [] })}
          >
            كل الأهداف
          </button>
          {options.map((g) => (
            <button
              key={g.id}
              type="button"
              className={`cc-xl-chip${goals.includes(g.id) ? " is-on" : ""}`}
              onClick={() => toggleGoal(g.id)}
            >
              {g.label}
            </button>
          ))}
        </div>
        <p className="cc-xl-hint">
          {goals.length === 0
            ? "يظهر لكل الأهداف."
            : `يظهر فقط لعملاء: ${goals.map((g) => options.find((o) => o.id === g)?.label ?? g).join("، ")}.`}
        </p>
      </section>

      <label className="cc-cs-toggle">
        <input
          type="checkbox"
          checked={draft.featured}
          onChange={(e) => setDraft((d) => ({ ...d, featured: e.target.checked }))}
        />
        <Sparkles aria-hidden />
        <span>
          <b>تمييز في «مختار لك»</b>
          <small>يظهر في أعلى الصفحة الرئيسية للعملاء المعنيين.</small>
        </span>
      </label>

      {err ? <p className="cc-xl-error">{err}</p> : null}

      {!isNew && canEdit ? (
        <section className="cc-cs-danger">
          {draft.status === "published" ? (
            <button
              type="button"
              className="cc-btn cc-btn--ghost"
              disabled={busy !== null}
              onClick={() => void hide()}
            >
              <EyeOff size={16} aria-hidden /> إخفاء عن العملاء
            </button>
          ) : null}
          {confirmDelete ? (
            <span className="cc-xl-foot-row">
              <button
                type="button"
                className="cc-btn cc-btn--ghost"
                onClick={() => setConfirmDelete(false)}
              >
                إلغاء
              </button>
              <button
                type="button"
                className="cc-btn cc-btn--danger"
                disabled={busy !== null}
                onClick={() => void remove()}
              >
                حذف نهائي
              </button>
            </span>
          ) : (
            <button
              type="button"
              className="cc-btn cc-btn--ghost cc-cs-delete"
              onClick={() => setConfirmDelete(true)}
            >
              <Trash2 size={16} aria-hidden /> حذف المنشور
            </button>
          )}
        </section>
      ) : null}
    </LibrarySheet>
  );
}
