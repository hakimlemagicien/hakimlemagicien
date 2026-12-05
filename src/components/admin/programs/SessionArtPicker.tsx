/**
 * Anatomy image for the client's session card: only the coach's own uploaded character images (a named
 * gallery shared by every session) and a tile to upload a new one. The old built-in illustrations and
 * «تلقائي» were removed on 2026-12-06 (owner request).
 */
import { ImagePlus, Trash2, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { sessionArtSrc } from "@/components/platform/workout/SessionAnatomyVisual";
import {
  fetchSessionArtLibrary,
  removeSessionArt,
  sessionArtImageValue,
  uploadSessionArt,
  type SessionArtImage,
} from "@/lib/admin/admin-templates-review";
import type { SessionAnatomyArtKey } from "@/lib/platform/session-muscle-presentation";

export function SessionArtPicker({
  value,
  gender,
  disabled,
  onChange,
}: {
  /** `img:<path>` for an uploaded image; anything else = no image chosen yet. */
  value: string | null;
  /** Unused since 2026-12-06 (no automatic / built-in images). */
  autoArt?: SessionAnatomyArtKey;
  gender: "male" | "female";
  disabled?: boolean;
  onChange: (art: string | null) => void;
}) {
  const [gallery, setGallery] = useState<SessionArtImage[]>([]);
  const [draft, setDraft] = useState<{ file: File; preview: string; name: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    let cancelled = false;
    fetchSessionArtLibrary()
      .then((list) => !cancelled && setGallery(list))
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, []);

  const previewUrl = draft?.preview;
  useEffect(() => () => (previewUrl ? URL.revokeObjectURL(previewUrl) : undefined), [previewUrl]);

  const pickFile = (file: File | undefined) => {
    if (!file) return;
    setError(null);
    setDraft({ file, preview: URL.createObjectURL(file), name: "" });
  };

  const upload = async () => {
    if (!draft) return;
    setBusy(true);
    setError(null);
    try {
      const img = await uploadSessionArt({ file: draft.file, name: draft.name });
      setGallery((g) => [...g, img]);
      setDraft(null);
      onChange(sessionArtImageValue(img.path));
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const selectedImage = gallery.find((g) => sessionArtImageValue(g.path) === value) ?? null;
  const remove = async (img: SessionArtImage) => {
    if (!window.confirm(`حذف «${img.name}» من معرض الصور؟ الحصص التي تستعملها الآن تبقى كما هي.`)) return;
    setBusy(true);
    setError(null);
    try {
      await removeSessionArt(img.id);
      setGallery((g) => g.filter((x) => x.id !== img.id));
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  // A session may use an image that was later removed from the gallery: keep showing it as selected.
  const orphan =
    value?.startsWith("img:") && !selectedImage ? { id: "orphan", name: "صورة محذوفة", path: value.slice(4) } : null;

  const tile = (key: string, on: boolean, src: string, label: string, onClick: () => void) => (
    <button
      key={key}
      type="button"
      role="radio"
      aria-checked={on}
      className={on ? "is-on" : undefined}
      disabled={disabled}
      onClick={onClick}
    >
      <img src={src} alt="" loading="lazy" decoding="async" />
      <span>{label}</span>
    </button>
  );

  return (
    <>
      <span className="cc-sess-look__label">صورة العضلات في البطاقة</span>
      <div className="cc-sess-look__arts" role="radiogroup" aria-label="صورة العضلات">
        {[...gallery, ...(orphan ? [orphan] : [])].map((img) =>
          tile(img.id, value === sessionArtImageValue(img.path), sessionArtSrc(sessionArtImageValue(img.path), gender), img.name, () =>
            onChange(sessionArtImageValue(img.path)),
          ),
        )}
        <button
          type="button"
          className="cc-sess-look__add"
          disabled={disabled || busy}
          onClick={() => fileRef.current?.click()}
        >
          <ImagePlus aria-hidden />
          <span>رفع صورة</span>
        </button>
      </div>
      <input
        ref={fileRef}
        type="file"
        accept="image/png,image/jpeg,image/webp"
        hidden
        onChange={(e) => {
          pickFile(e.target.files?.[0]);
          e.target.value = "";
        }}
      />

      {draft ? (
        <div className="cc-sess-look__upload">
          <img src={draft.preview} alt="" />
          <label className="cc-sess-look__name">
            <span>اسم الصورة</span>
            <input
              type="text"
              maxLength={40}
              value={draft.name}
              placeholder="مثال: الصدر والأرجل الأمامية"
              autoFocus
              onChange={(e) => setDraft((d) => (d ? { ...d, name: e.target.value } : d))}
            />
          </label>
          <div className="cc-sess-look__upload-actions">
            <button
              type="button"
              className="cc-btn cc-btn--primary"
              disabled={busy || !draft.name.trim()}
              onClick={() => void upload()}
            >
              {busy ? "جارٍ الرفع…" : "رفع واختيار"}
            </button>
            <button type="button" className="cc-btn cc-btn--ghost" disabled={busy} onClick={() => setDraft(null)}>
              <X aria-hidden /> إلغاء
            </button>
          </div>
        </div>
      ) : null}

      {selectedImage && !draft ? (
        <button
          type="button"
          className="cc-sess-look__remove"
          disabled={busy}
          onClick={() => void remove(selectedImage)}
        >
          <Trash2 aria-hidden /> حذف «{selectedImage.name}» من المعرض
        </button>
      ) : null}
      {!value?.startsWith("img:") && !draft ? (
        <small className="cc-sess-look__hint is-missing">لم تُختر صورة لهذه الحصة بعد. اختر صورة من المعرض أو ارفع صورة جديدة.</small>
      ) : null}
      <small className="cc-sess-look__hint">الصور التي ترفعها تبقى في المعرض لكل الحصص والقوالب.</small>
      {error ? (
        <p className="cc-xl-error" role="alert">
          {error}
        </p>
      ) : null}
    </>
  );
}
